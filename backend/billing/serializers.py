from decimal import Decimal
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from shop.models import ShopProduct, ShopProfile, StockBatch, Supplier
from shop.utils import MAX_CUSTOM_DAYS, MIN_CUSTOM_DAYS, resolve_expiry_date_from_days
from .models import Bill, BillItem, PurchaseEntry
from .whatsapp import generate_whatsapp_receipt


def _resolve_shop(attrs, request):
    if 'shop' in attrs and attrs['shop'] is not None:
        return attrs['shop']
    if request and request.user and request.user.is_authenticated and hasattr(request.user, 'shop_profile'):
        attrs['shop'] = request.user.shop_profile
        return attrs['shop']
    raise serializers.ValidationError({'shop': 'This field is required.'})


class PurchaseEntrySerializer(serializers.ModelSerializer):
    shop = serializers.PrimaryKeyRelatedField(
        queryset=ShopProfile.objects.all(),
        required=False,
    )
    supplier_name = serializers.CharField(source='supplier.name', read_only=True)
    product_name = serializers.CharField(source='shop_product.display_name', read_only=True)
    simple_code = serializers.IntegerField(source='shop_product.simple_code', read_only=True)
    total_cost = serializers.SerializerMethodField()
    shelf_life_days = serializers.SerializerMethodField()
    expiry_warning = serializers.SerializerMethodField()
    warning_message = serializers.SerializerMethodField()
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

    class Meta:
        model = PurchaseEntry
        fields = [
            'id',
            'shop',
            'supplier',
            'supplier_name',
            'shop_product',
            'product_name',
            'simple_code',
            'quantity',
            'buy_price',
            'total_cost',
            'expiry_date',
            'custom_days',
            'days',
            'shelf_life_days',
            'expiry_warning',
            'warning_message',
            'is_paid',
            'created_at',
        ]
        read_only_fields = ['id', 'created_at']

    def get_total_cost(self, obj):
        return (Decimal(obj.quantity) * obj.buy_price).quantize(Decimal('0.01'))

    def _expiry_days_ahead(self, obj):
        base_date = timezone.localtime(obj.created_at).date() if obj.created_at else timezone.localdate()
        return (obj.expiry_date - base_date).days

    def get_shelf_life_days(self, obj):
        master = obj.shop_product.master_item
        return master.shelf_life_days if master else None

    def get_expiry_warning(self, obj):
        shelf_life = self.get_shelf_life_days(obj)
        if shelf_life is None:
            return False
        return self._expiry_days_ahead(obj) > shelf_life

    def get_warning_message(self, obj):
        shelf_life = self.get_shelf_life_days(obj)
        if shelf_life is None:
            return ''
        days_ahead = self._expiry_days_ahead(obj)
        if days_ahead > shelf_life:
            return (
                f"⚠️ સાવધાન! {obj.shop_product.display_name} ની સામાન્ય શેલ્ફ લાઇફ માત્ર "
                f"{shelf_life} દિવસ છે, પરંતુ તમે {days_ahead} દિવસ ({obj.expiry_date.isoformat()}) "
                f"ની એક્સપાયરી દાખલ કરી છે."
            )
        return ''

    def validate_quantity(self, value):
        if value <= 0:
            raise serializers.ValidationError('Quantity must be greater than 0.')
        return value

    def validate_buy_price(self, value):
        if value < Decimal('0.00'):
            raise serializers.ValidationError('Buy price cannot be negative.')
        return value

    def validate(self, attrs):
        request = self.context.get('request')
        shop = _resolve_shop(attrs, request)
        supplier = attrs['supplier']
        shop_product = attrs['shop_product']

        resolve_expiry_date_from_days(attrs)

        if supplier.shop_id != shop.id:
            raise serializers.ValidationError(
                {'supplier': 'Supplier must belong to the selected shop.'}
            )
        if shop_product.shop_id != shop.id:
            raise serializers.ValidationError(
                {'shop_product': 'Product must belong to the selected shop.'}
            )
        return attrs

    def create(self, validated_data):
        with transaction.atomic():
            purchase = PurchaseEntry.objects.create(**validated_data)

            StockBatch.objects.create(
                shop_product=purchase.shop_product,
                quantity=purchase.quantity,
                expiry_date=purchase.expiry_date,
            )

            if not purchase.is_paid:
                supplier = Supplier.objects.select_for_update().get(pk=purchase.supplier_id)
                purchase_total = Decimal(purchase.quantity) * purchase.buy_price
                supplier.pending_balance = supplier.pending_balance + purchase_total
                supplier.save(update_fields=['pending_balance'])

            return purchase


class BillItemReadSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source='shop_product.display_name', read_only=True)
    simple_code = serializers.IntegerField(source='shop_product.simple_code', read_only=True)
    line_total = serializers.SerializerMethodField()

    class Meta:
        model = BillItem
        fields = [
            'id',
            'shop_product',
            'product_name',
            'simple_code',
            'quantity',
            'selling_price',
            'line_total',
            'net_profit',
        ]

    def get_line_total(self, obj):
        return (Decimal(obj.selling_price) * obj.quantity).quantize(Decimal('0.01'))


class BillSerializer(serializers.ModelSerializer):
    items = BillItemReadSerializer(many=True, read_only=True)
    shop_name = serializers.CharField(source='shop.shop_name', read_only=True)
    whatsapp_receipt = serializers.SerializerMethodField()

    class Meta:
        model = Bill
        fields = [
            'id',
            'shop',
            'shop_name',
            'bill_number',
            'customer_name',
            'customer_phone',
            'total_amount',
            'total_profit',
            'payment_mode',
            'created_at',
            'items',
            'whatsapp_receipt',
        ]
        read_only_fields = fields

    def get_whatsapp_receipt(self, obj):
        return generate_whatsapp_receipt(obj)


class BillItemInputSerializer(serializers.Serializer):
    shop_product = serializers.PrimaryKeyRelatedField(queryset=ShopProduct.objects.all())
    quantity = serializers.IntegerField(min_value=1)
    selling_price = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        required=False,
    )

    def validate_selling_price(self, value):
        if value < Decimal('0.00'):
            raise serializers.ValidationError('Selling price cannot be negative.')
        return value


class BillCreateSerializer(serializers.Serializer):
    shop = serializers.PrimaryKeyRelatedField(
        queryset=ShopProfile.objects.all(),
        required=False,
    )
    customer_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default='')
    customer_phone = serializers.CharField(max_length=20, required=False, allow_blank=True, default='')
    payment_mode = serializers.ChoiceField(
        choices=Bill.PAYMENT_MODE_CHOICES,
        required=False,
        default=Bill.PAYMENT_CASH,
    )
    items = BillItemInputSerializer(many=True, allow_empty=False)

    def validate(self, attrs):
        request = self.context.get('request')
        shop = _resolve_shop(attrs, request)
        for item in attrs['items']:
            if item['shop_product'].shop_id != shop.id:
                raise serializers.ValidationError(
                    {'items': f"Product '{item['shop_product'].display_name}' does not belong to this shop."}
                )
        return attrs

    def create(self, validated_data):
        shop = validated_data['shop']
        items_data = validated_data['items']

        with transaction.atomic():
            requested_by_product = {}
            for item in items_data:
                pid = item['shop_product'].id
                requested_by_product[pid] = requested_by_product.get(pid, 0) + item['quantity']

            batches_by_product = {}
            for pid in sorted(requested_by_product.keys()):
                batches = list(
                    StockBatch.objects.select_for_update()
                    .filter(shop_product_id=pid, quantity__gt=0)
                    .order_by('expiry_date', 'added_at', 'id')
                )
                available = sum(b.quantity for b in batches)
                needed = requested_by_product[pid]
                if available < needed:
                    product = ShopProduct.objects.get(pk=pid)
                    raise serializers.ValidationError({
                        'items': (
                            f'Insufficient stock for {product.display_name} '
                            f'(#{product.simple_code}): available {available}, requested {needed}.'
                        )
                    })
                batches_by_product[pid] = batches

            bill = Bill.objects.create(
                shop=shop,
                customer_name=validated_data.get('customer_name', ''),
                customer_phone=validated_data.get('customer_phone', ''),
                payment_mode=validated_data.get('payment_mode', Bill.PAYMENT_CASH),
                total_amount=Decimal('0.00'),
                total_profit=Decimal('0.00'),
            )

            total_amount = Decimal('0.00')
            total_profit = Decimal('0.00')

            for item in items_data:
                product = item['shop_product']
                qty = item['quantity']
                unit_selling_price = item.get('selling_price')
                if unit_selling_price is None:
                    unit_selling_price = product.selling_price

                remaining = qty
                for batch in batches_by_product[product.id]:
                    if remaining == 0:
                        break
                    if batch.quantity == 0:
                        continue
                    deduct = min(batch.quantity, remaining)
                    batch.quantity -= deduct
                    batch.save(update_fields=['quantity'])
                    remaining -= deduct

                line_total = unit_selling_price * qty
                line_profit = (unit_selling_price - product.cost_price) * qty

                BillItem.objects.create(
                    bill=bill,
                    shop_product=product,
                    quantity=qty,
                    selling_price=unit_selling_price,
                    net_profit=line_profit,
                )

                total_amount += line_total
                total_profit += line_profit

            bill.total_amount = total_amount
            bill.total_profit = total_profit
            bill.save(update_fields=['total_amount', 'total_profit'])
            return bill


class WhatsAppOrderItemSerializer(serializers.Serializer):
    shop_product = serializers.PrimaryKeyRelatedField(
        queryset=ShopProduct.objects.all(),
        required=False,
    )
    name = serializers.CharField(max_length=200, required=False, allow_blank=True)
    quantity = serializers.IntegerField(min_value=1)
    unit = serializers.CharField(max_length=30, required=False, allow_blank=True, default='નંગ')

    def validate(self, attrs):
        product = attrs.get('shop_product')
        name = (attrs.get('name') or '').strip()
        if not product and not name:
            raise serializers.ValidationError('Each order item must specify shop_product or name.')
        if product and not name:
            attrs['name'] = product.display_name
        else:
            attrs['name'] = name
        return attrs


class WhatsAppOrderSerializer(serializers.Serializer):
    shop = serializers.PrimaryKeyRelatedField(
        queryset=ShopProfile.objects.all(),
        required=False,
    )
    shop_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    supplier = serializers.PrimaryKeyRelatedField(
        queryset=Supplier.objects.all(),
        required=False,
    )
    supplier_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    supplier_phone = serializers.CharField(max_length=20, required=False, allow_blank=True, default='')
    notes = serializers.CharField(max_length=500, required=False, allow_blank=True, default='')
    items = WhatsAppOrderItemSerializer(many=True, allow_empty=False)

    def validate(self, attrs):
        request = self.context.get('request')
        supplier = attrs.get('supplier')
        shop = attrs.get('shop')

        if supplier and not shop:
            shop = supplier.shop
        elif not shop and request and request.user and request.user.is_authenticated and hasattr(request.user, 'shop_profile'):
            shop = request.user.shop_profile

        shop_name = (attrs.get('shop_name') or '').strip()
        if shop and not shop_name:
            shop_name = shop.shop_name
        if not shop_name:
            shop_name = 'અમારી દુકાન'

        supplier_name = (attrs.get('supplier_name') or '').strip()
        supplier_phone = (attrs.get('supplier_phone') or '').strip()
        if supplier:
            if not supplier_name:
                supplier_name = supplier.name
            if not supplier_phone:
                supplier_phone = supplier.phone
        if not supplier_name:
            supplier_name = 'વેપારી'

        if shop:
            if supplier and supplier.shop_id != shop.id:
                raise serializers.ValidationError(
                    {'supplier': 'Supplier must belong to the selected shop.'}
                )
            for item in attrs['items']:
                product = item.get('shop_product')
                if product and product.shop_id != shop.id:
                    raise serializers.ValidationError(
                        {'items': f"Product '{product.display_name}' does not belong to this shop."}
                    )

        attrs['resolved_shop_name'] = shop_name
        attrs['resolved_supplier_name'] = supplier_name
        attrs['resolved_supplier_phone'] = supplier_phone
        return attrs
