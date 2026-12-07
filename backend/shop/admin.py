from django.contrib import admin
from .models import MasterCatalog, ShopProduct, ShopProfile, StockBatch, Supplier


@admin.register(ShopProfile)
class ShopProfileAdmin(admin.ModelAdmin):
    list_display = ('id', 'shop_name', 'user', 'shop_type', 'is_new_shop', 'created_at')
    list_filter = ('shop_type', 'is_new_shop')
    search_fields = ('shop_name', 'user__username')


@admin.register(MasterCatalog)
class MasterCatalogAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'gujarati_name',
        'english_name',
        'category',
        'barcode',
        'shelf_life_days',
        'base_daily_safe_qty',
    )
    list_filter = ('category',)
    search_fields = ('gujarati_name', 'english_name', 'barcode', 'category')


@admin.register(Supplier)
class SupplierAdmin(admin.ModelAdmin):
    list_display = ('id', 'name', 'shop', 'phone', 'category', 'pending_balance')
    list_filter = ('shop', 'category')
    search_fields = ('name', 'phone', 'category')


@admin.register(ShopProduct)
class ShopProductAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'simple_code',
        'display_name',
        'shop',
        'default_supplier',
        'cost_price',
        'selling_price',
    )
    list_filter = ('shop',)
    search_fields = ('custom_name', 'master_item__gujarati_name', 'master_item__english_name')
    readonly_fields = ('simple_code',)


@admin.register(StockBatch)
class StockBatchAdmin(admin.ModelAdmin):
    list_display = ('id', 'shop_product', 'quantity', 'expiry_date', 'added_at')
    list_filter = ('expiry_date',)
    search_fields = ('shop_product__custom_name', 'shop_product__master_item__english_name')
