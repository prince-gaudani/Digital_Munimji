from decimal import Decimal
from django.db import models, transaction
from django.db.models import Max
from shop.models import ShopProduct, ShopProfile, Supplier


class PurchaseEntry(models.Model):
    shop = models.ForeignKey(
        ShopProfile,
        on_delete=models.CASCADE,
        related_name='purchases',
    )
    supplier = models.ForeignKey(
        Supplier,
        on_delete=models.CASCADE,
        related_name='purchases',
    )
    shop_product = models.ForeignKey(
        ShopProduct,
        on_delete=models.CASCADE,
        related_name='purchases',
    )
    quantity = models.PositiveIntegerField()
    buy_price = models.DecimalField(max_digits=10, decimal_places=2)
    expiry_date = models.DateField()
    is_paid = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        verbose_name_plural = 'Purchase Entries'

    def __str__(self):
        return f"Purchase: {self.shop_product.display_name} x{self.quantity} from {self.supplier.name}"


class Bill(models.Model):
    PAYMENT_CASH = 'Cash'
    PAYMENT_UPI = 'UPI'
    PAYMENT_MODE_CHOICES = [
        (PAYMENT_CASH, 'Cash'),
        (PAYMENT_UPI, 'UPI'),
    ]

    shop = models.ForeignKey(
        ShopProfile,
        on_delete=models.CASCADE,
        related_name='bills',
    )
    bill_number = models.PositiveIntegerField(blank=True)
    customer_name = models.CharField(max_length=150, blank=True, default='')
    customer_phone = models.CharField(max_length=20, blank=True, default='')
    total_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    total_profit = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=Decimal('0.00'),
    )
    payment_mode = models.CharField(
        max_length=10,
        choices=PAYMENT_MODE_CHOICES,
        default=PAYMENT_CASH,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['shop', 'bill_number'],
                name='unique_shop_bill_number',
            ),
        ]

    def save(self, *args, **kwargs):
        if self._state.adding and not self.bill_number:
            with transaction.atomic():
                ShopProfile.objects.select_for_update().get(pk=self.shop_id)
                last_number = (
                    Bill.objects.filter(shop_id=self.shop_id)
                    .aggregate(max_number=Max('bill_number'))['max_number']
                )
                self.bill_number = (last_number + 1) if last_number is not None else 101
                super().save(*args, **kwargs)
                return
        super().save(*args, **kwargs)

    def __str__(self):
        return f"Bill #{self.bill_number} - {self.shop.shop_name} (₹{self.total_amount})"


class BillItem(models.Model):
    bill = models.ForeignKey(
        Bill,
        on_delete=models.CASCADE,
        related_name='items',
    )
    shop_product = models.ForeignKey(
        ShopProduct,
        on_delete=models.CASCADE,
        related_name='bill_items',
    )
    quantity = models.PositiveIntegerField()
    selling_price = models.DecimalField(max_digits=10, decimal_places=2)
    net_profit = models.DecimalField(max_digits=10, decimal_places=2)

    def __str__(self):
        return f"Bill #{self.bill.bill_number} - {self.shop_product.display_name} x{self.quantity}"
