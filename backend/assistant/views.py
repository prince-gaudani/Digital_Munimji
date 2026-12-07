"""DRF views for Gujarati Munimji assistant endpoints."""

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from shop.utils import resolve_request_shop
from .engine import process_munimji_query


class MunimjiAssistantView(APIView):
    """POST /api/munimji/ — API-less Gujarati/Hinglish rapidfuzz assistant."""

    def post(self, request):
        data = request.data if isinstance(request.data, dict) else {}
        shop = resolve_request_shop(request, data=data)

        query = (data.get('query') or data.get('message') or data.get('text') or '').strip()
        if not query:
            return Response(
                {'query': 'કૃપા કરીને તમારો પ્રશ્ન લખો અથવા બોલો.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        result = process_munimji_query(shop=shop, query=query)
        return Response(result, status=status.HTTP_200_OK)
