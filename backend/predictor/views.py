"""DRF views for demand prediction endpoints."""

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from shop.models import ShopProduct
from shop.utils import resolve_request_shop
from .engine import MAX_PREDICTION_DAYS, MIN_PREDICTION_DAYS, predict_product_demand


class ProductDemandPredictView(APIView):
    """GET /api/predict/<product_id>/?days=N — multi-tenant N-day demand prediction."""

    def get(self, request, product_id):
        shop = resolve_request_shop(request)

        days_raw = request.query_params.get('days', '7')
        try:
            days = int(str(days_raw).strip())
        except (TypeError, ValueError):
            return Response(
                {'days': f'કૃપા કરીને {MIN_PREDICTION_DAYS} થી {MAX_PREDICTION_DAYS} વચ્ચે માન્ય દિવસની સંખ્યા આપો.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if days < MIN_PREDICTION_DAYS or days > MAX_PREDICTION_DAYS:
            return Response(
                {'days': f'અંદાજિત દિવસો {MIN_PREDICTION_DAYS} થી {MAX_PREDICTION_DAYS} ની વચ્ચે હોવા જોઈએ.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        product = (
            ShopProduct.objects.select_related('shop', 'master_item', 'default_supplier')
            .filter(shop=shop, pk=product_id)
            .first()
        )
        if product is None:
            return Response(
                {'detail': 'આ દુકાનમાં આ વસ્તુ મળી નથી.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        result = predict_product_demand(product, days)
        return Response(result, status=status.HTTP_200_OK)
