from decimal import Decimal
from django.contrib.auth import get_user_model
from rest_framework import serializers

from .models import MasterCatalog, ShopProduct, ShopProfile, StockBatch, Supplier
from .utils import MAX_CUSTOM_DAYS, MIN_CUSTOM_DAYS, resolve_expiry_date_from_days

User = get_user_model()


class ShopProfileSerializer(serializers.ModelSerializer):
    user = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.all(),
        required=False,
    )

    class Meta:
        model = ShopProfile
        fields = ['id', 'user', 'shop_name', 'shop_type', 'is_new_shop', 'created_at']
        read_only_fields = ['id', 'created_at']

    def validate(self, attrs):
        request = self.context.get('request')
        if self.instance is None and 'user' not in attrs:
            if request and request.user and request.user.is_authenticated:
                attrs['user'] = request.user
            else:
                raise serializers.ValidationError({'user': 'This field is required.'})
        return attrs


class MasterCatalogSerializer(serializers.ModelSerializer):
    class Meta:
        model = MasterCatalog
        fields = [
            'id',
            'barcode',
            'gujarati_name',
            'english_name',
            'category',
            'image_url',
            'shelf_life_days',
            'base_daily_safe_qty',
        ]


class SupplierSerializer(serializers.ModelSerializer):
    shop = serializers.PrimaryKeyRelatedField(
        queryset=ShopProfile.objects.all(),
        required=False,
    )

    class Meta:
        model = Supplier
        fields = ['id', 'shop', 'name', 'phone', 'category', 'pending_balance']
        read_only_fields = ['id']

    def validate_pending_balance(self, value):
        if value < Decimal('0.00'):
            raise serializers.ValidationError('Pending balance cannot be negative.')
        return value

    def validate(self, attrs):
        request = self.context.get('request')
        if self.instance is None and 'shop' not in attrs:
            if request and request.user and request.user.is_authenticated and hasattr(request.user, 'shop_profile'):
                attrs['shop'] = request.user.shop_profile
            else:
                raise serializers.ValidationError({'shop': 'This field is required.'})
        return attrs


class SupplierPaymentSerializer(serializers.Serializer):
    amount = serializers.DecimalField(max_digits=12, decimal_places=2)

    def validate_amount(self, value):
        if value <= Decimal('0.00'):
            raise serializers.ValidationError('Payment amount must be greater than 0.')
        return value


class StockBatchSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source='shop_product.display_name', read_only=True)
    simple_code = serializers.IntegerField(source='shop_product.simple_code', read_only=True)
    expiry_date = serializers.DateField(required=False)
    custom_days = serializers.IntegerField(
        required=False,
        write_only=True,
        min_value=MIN_CUSTOM_DAYS,
        max_value=MAX_CUSTOM_DAYS,
    )
    days = serializers.IntegerField(
        required=False,
        write_only=True,
        min_value=MIN_CUSTOM_DAYS,
        max_value=MAX_CUSTOM_DAYS,
    )
    days_until_expiry = serializers.SerializerMethodField()
    is_expiring_soon = serializers.SerializerMethodField()
    is_expired = serializers.SerializerMethodField()

    class Meta:
        model = StockBatch
        fields = [
            'id',
            'shop_product',
            'product_name',
            'simple_code',
            'quantity',
            'expiry_date',
            'custom_days',
            'days',
            'added_at',
            'days_until_expiry',
            'is_expiring_soon',
            'is_expired',
        ]
        read_only_fields = ['id', 'added_at']

    def validate(self, attrs):
        if self.instance is None or attrs.get('custom_days') is not None or attrs.get('days') is not None:
            resolve_expiry_date_from_days(attrs)
        return attrs

    def _get_today(self):
        from django.utils import timezone

        return timezone.localdate()

    def get_days_until_expiry(self, obj):
        return (obj.expiry_date - self._get_today()).days

    def get_is_expiring_soon(self, obj):
        if obj.quantity <= 0:
            return False
        days = (obj.expiry_date - self._get_today()).days
        return days <= 5

    def get_is_expired(self, obj):
        if obj.quantity <= 0:
            return False
        return obj.expiry_date < self._get_today()


class ShopProductSerializer(serializers.ModelSerializer):
    shop = serializers.PrimaryKeyRelatedField(
        queryset=ShopProfile.objects.all(),
        required=False,
    )
    display_name = serializers.CharField(read_only=True)
    gujarati_name = serializers.SerializerMethodField()
    english_name = serializers.SerializerMethodField()
    barcode = serializers.SerializerMethodField()
    category = serializers.SerializerMethodField()
    image_url = serializers.SerializerMethodField()
    shelf_life_days = serializers.SerializerMethodField()
    total_stock = serializers.SerializerMethodField()
    nearest_expiry = serializers.SerializerMethodField()
    is_expiring_soon = serializers.SerializerMethodField()
    is_expired = serializers.SerializerMethodField()
    batches = serializers.SerializerMethodField()

    class Meta:
        model = ShopProduct
        fields = [
            'id',
            'shop',
            'simple_code',
            'master_item',
            'custom_name',
            'display_name',
            'gujarati_name',
            'english_name',
            'barcode',
            'category',
            'image_url',
            'shelf_life_days',
            'default_supplier',
            'cost_price',
            'selling_price',
            'total_stock',
            'nearest_expiry',
            'is_expiring_soon',
            'is_expired',
            'batches',
        ]
        read_only_fields = ['id', 'simple_code']

    def validate_cost_price(self, value):
        if value < Decimal('0.00'):
            raise serializers.ValidationError('Cost price cannot be negative.')
        return value

    def validate_selling_price(self, value):
        if value < Decimal('0.00'):
            raise serializers.ValidationError('Selling price cannot be negative.')
        return value

    def validate(self, attrs):
        request = self.context.get('request')
        if self.instance is None and 'shop' not in attrs:
            if request and request.user and request.user.is_authenticated and hasattr(request.user, 'shop_profile'):
                attrs['shop'] = request.user.shop_profile
            else:
                raise serializers.ValidationError({'shop': 'This field is required.'})

        shop = attrs.get('shop') or (self.instance.shop if self.instance else None)
        master_item = attrs.get('master_item', self.instance.master_item if self.instance else None)
        custom_name = attrs.get('custom_name', self.instance.custom_name if self.instance else None)
        default_supplier = attrs.get(
            'default_supplier',
            self.instance.default_supplier if self.instance else None,
        )

        if not master_item and not (custom_name and custom_name.strip()):
            raise serializers.ValidationError(
                'Either master_item or custom_name must be provided.'
            )

        if default_supplier and shop and default_supplier.shop_id != shop.id:
            raise serializers.ValidationError(
                {'default_supplier': 'Default supplier must belong to the same shop.'}
            )
        return attrs

    def _active_batches(self, obj):
        # Use prefetched batches when available to avoid N+1 queries.
        batches = list(obj.batches.all())
        return [b for b in batches if b.quantity > 0]

    def get_gujarati_name(self, obj):
        if obj.master_item:
            return obj.master_item.gujarati_name
        return obj.display_name

    def get_english_name(self, obj):
        if obj.master_item:
            return obj.master_item.english_name
        return obj.custom_name or obj.display_name

    def get_barcode(self, obj):
        return obj.master_item.barcode if obj.master_item else None

    def get_category(self, obj):
        return obj.master_item.category if obj.master_item else 'Custom'

    def get_image_url(self, obj):
        return obj.master_item.image_url if obj.master_item else ''

    def get_shelf_life_days(self, obj):
        return obj.master_item.shelf_life_days if obj.master_item else None

    def get_total_stock(self, obj):
        return sum(b.quantity for b in self._active_batches(obj))

    def get_nearest_expiry(self, obj):
        active = self._active_batches(obj)
        if not active:
            return None
        return min(b.expiry_date for b in active).isoformat()

    def get_is_expiring_soon(self, obj):
        from django.utils import timezone

        active = self._active_batches(obj)
        if not active:
            return False
        today = timezone.localdate()
        return any((b.expiry_date - today).days <= 5 for b in active)

    def get_is_expired(self, obj):
        from django.utils import timezone

        active = self._active_batches(obj)
        if not active:
            return False
        today = timezone.localdate()
        return any(b.expiry_date < today for b in active)

    def get_batches(self, obj):
        active = sorted(
            self._active_batches(obj),
            key=lambda b: (b.expiry_date, b.added_at, b.id),
        )
        return StockBatchSerializer(active, many=True).data
