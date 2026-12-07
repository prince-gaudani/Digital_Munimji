from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    InventoryAlertsView,
    MasterCatalogViewSet,
    ShopProductViewSet,
    ShopProfileViewSet,
    StockBatchViewSet,
    SupplierViewSet,
)

router = DefaultRouter()
router.register('profiles', ShopProfileViewSet, basename='shop-profile')
router.register('catalog', MasterCatalogViewSet, basename='master-catalog')
router.register('suppliers', SupplierViewSet, basename='supplier')
router.register('products', ShopProductViewSet, basename='shop-product')
router.register('batches', StockBatchViewSet, basename='stock-batch')

urlpatterns = [
    path('inventory/alerts/', InventoryAlertsView.as_view(), name='inventory-alerts'),
    path('', include(router.urls)),
]
