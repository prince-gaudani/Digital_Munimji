from django.urls import path

from .views import ProductDemandPredictView

urlpatterns = [
    path('<int:product_id>/', ProductDemandPredictView.as_view(), name='product-demand-predict'),
]
