from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    BillViewSet,
    BillingSummaryView,
    PurchaseEntryViewSet,
    WhatsAppOrderView,
)

router = DefaultRouter()
router.register('purchases', PurchaseEntryViewSet, basename='purchase-entry')
router.register('bills', BillViewSet, basename='bill')

urlpatterns = [
    path('whatsapp/order/', WhatsAppOrderView.as_view(), name='whatsapp-order'),
    path('summary/', BillingSummaryView.as_view(), name='billing-summary'),
    path('', include(router.urls)),
]
