from django.contrib import admin
from .models import Bill, BillItem, PurchaseEntry


class BillItemInline(admin.TabularInline):
    model = BillItem
    extra = 0


@admin.register(PurchaseEntry)
class PurchaseEntryAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'shop',
        'supplier',
        'shop_product',
        'quantity',
        'buy_price',
        'expiry_date',
        'is_paid',
        'created_at',
    )
    list_filter = ('shop', 'is_paid', 'expiry_date')
    search_fields = ('supplier__name', 'shop_product__custom_name', 'shop_product__master_item__english_name')


@admin.register(Bill)
class BillAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'bill_number',
        'shop',
        'customer_name',
        'total_amount',
        'total_profit',
        'payment_mode',
        'created_at',
    )
    list_filter = ('shop', 'payment_mode', 'created_at')
    search_fields = ('bill_number', 'customer_name', 'customer_phone')
    readonly_fields = ('bill_number',)
    inlines = [BillItemInline]


@admin.register(BillItem)
class BillItemAdmin(admin.ModelAdmin):
    list_display = ('id', 'bill', 'shop_product', 'quantity', 'selling_price', 'net_profit')
    search_fields = ('bill__bill_number', 'shop_product__custom_name', 'shop_product__master_item__english_name')
