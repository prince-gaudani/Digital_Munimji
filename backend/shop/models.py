from decimal import Decimal
from django.conf import settings
from django.db import models, transaction
from django.db.models import Max


class ShopProfile(models.Model):
    SHOP_TYPE_KIRANA = 'Kirana'
    SHOP_TYPE_MEDICAL = 'Medical'
    SHOP_TYPE_GENERAL = 'General'
    SHOP_TYPE_CHOICES = [
        (SHOP_TYPE_KIRANA, 'Kirana'),
        (SHOP_TYPE_MEDICAL, 'Medical'),
        (SHOP_TYPE_GENERAL, 'General'),
    ]

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='shop_profile',
    )
    shop_name = models.CharField(max_length=150)
    shop_type = models.CharField(
        max_length=20,
        choices=SHOP_TYPE_CHOICES,
        default=SHOP_TYPE_KIRANA,
    )
    is_new_shop = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.shop_name} ({self.shop_type})"


class MasterCatalog(models.Model):
    barcode = models.CharField(max_length=64, unique=True, null=True, blank=True)
    gujarati_name = models.CharField(max_length=200)
    english_name = models.CharField(max_length=200)
    category = models.CharField(max_length=100)
    image_url = models.URLField(max_length=500, blank=True, default='')
    shelf_life_days = models.PositiveIntegerField()
    base_daily_safe_qty = models.FloatField()

    class Meta:
        ordering = ['category', 'english_name']
        verbose_name_plural = 'Master Catalog Items'

    def save(self, *args, **kwargs):
        # Convert empty barcode strings to None so unique=True allows multiple barcodeless items.
        if self.barcode == '':
            self.barcode = None
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.gujarati_name} / {self.english_name}"


class Supplier(models.Model):
    shop = models.ForeignKey(
        ShopProfile,
        on_delete=models.CASCADE,
        related_name='suppliers',
    )
    name = models.CharField(max_length=150)
    phone = models.CharField(max_length=20, blank=True, default='')
    category = models.CharField(max_length=100, blank=True, default='')
    pending_balance = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=Decimal('0.00'),
    )

    class Meta:
        ordering = ['name']

    def __str__(self):
        return f"{self.name} ({self.shop.shop_name})"


class ShopProduct(models.Model):
    shop = models.ForeignKey(
        ShopProfile,
        on_delete=models.CASCADE,
        related_name='products',
    )
    simple_code = models.PositiveIntegerField(blank=True)
    master_item = models.ForeignKey(
        MasterCatalog,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='shop_products',
    )
    custom_name = models.CharField(max_length=200, null=True, blank=True)
    default_supplier = models.ForeignKey(
        Supplier,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='default_products',
    )
    cost_price = models.DecimalField(max_digits=10, decimal_places=2)
    selling_price = models.DecimalField(max_digits=10, decimal_places=2)

    class Meta:
        ordering = ['simple_code']
        constraints = [
            models.UniqueConstraint(
                fields=['shop', 'simple_code'],
                name='unique_shop_simple_code',
            ),
        ]

    @property
    def display_name(self):
        if self.custom_name:
            return self.custom_name
        if self.master_item:
            return self.master_item.gujarati_name
        return f"Item #{self.simple_code}"

    def save(self, *args, **kwargs):
        if self._state.adding and not self.simple_code:
            with transaction.atomic():
                ShopProfile.objects.select_for_update().get(pk=self.shop_id)
                last_code = (
                    ShopProduct.objects.filter(shop_id=self.shop_id)
                    .aggregate(max_code=Max('simple_code'))['max_code']
                )
                self.simple_code = (last_code or 0) + 1
                super().save(*args, **kwargs)
                return
        super().save(*args, **kwargs)

    def __str__(self):
        return f"#{self.simple_code} - {self.display_name} ({self.shop.shop_name})"


class StockBatch(models.Model):
    shop_product = models.ForeignKey(
        ShopProduct,
        on_delete=models.CASCADE,
        related_name='batches',
    )
    quantity = models.PositiveIntegerField(default=0)
    expiry_date = models.DateField()
    added_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['expiry_date', 'added_at']
        verbose_name_plural = 'Stock Batches'

    def __str__(self):
        return f"{self.shop_product.display_name} | Qty: {self.quantity} | Exp: {self.expiry_date}"
