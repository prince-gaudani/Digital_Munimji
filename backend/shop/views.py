from datetime import timedelta
from django.db import transaction
from django.db.models import Q, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from billing.serializers import WhatsAppOrderSerializer
from billing.whatsapp import generate_whatsapp_order
from .models import MasterCatalog, ShopProduct, ShopProfile, StockBatch, Supplier
from .serializers import (
    MasterCatalogSerializer,
    ShopProductSerializer,
    ShopProfileSerializer,
    StockBatchSerializer,
    SupplierPaymentSerializer,
    SupplierSerializer,
)
from .utils import get_shop_id_from_request as _get_shop_id_filter


class ShopProfileViewSet(viewsets.ModelViewSet):
    queryset = ShopProfile.objects.select_related('user').all().order_by('id')
    serializer_class = ShopProfileSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        user_id = self.request.query_params.get('user')
        if user_id:
            qs = qs.filter(user_id=user_id)
        return qs


class MasterCatalogViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = MasterCatalog.objects.all()
    serializer_class = MasterCatalogSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        barcode = self.request.query_params.get('barcode')
        category = self.request.query_params.get('category')
        search = self.request.query_params.get('search')

        if barcode:
            qs = qs.filter(barcode=barcode.strip())
        if category:
            qs = qs.filter(category__iexact=category.strip())
        if search:
            q = search.strip()
            qs = qs.filter(
                Q(gujarati_name__icontains=q)
                | Q(english_name__icontains=q)
                | Q(barcode__icontains=q)
                | Q(category__icontains=q)
            )
        return qs


class SupplierViewSet(viewsets.ModelViewSet):
    queryset = Supplier.objects.select_related('shop').all()
    serializer_class = SupplierSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        shop_id = _get_shop_id_filter(self.request)
        if shop_id:
            qs = qs.filter(shop_id=shop_id)

        has_pending = self.request.query_params.get('has_pending')
        if has_pending and has_pending.lower() in ('true', '1', 'yes'):
            qs = qs.filter(pending_balance__gt=0)

        search = self.request.query_params.get('search')
        if search:
            q = search.strip()
            qs = qs.filter(
                Q(name__icontains=q)
                | Q(phone__icontains=q)
                | Q(category__icontains=q)
            )
        return qs

    @action(detail=True, methods=['post'], url_path='pay')
    def pay(self, request, pk=None):
        payment_serializer = SupplierPaymentSerializer(data=request.data)
        payment_serializer.is_valid(raise_exception=True)
        amount = payment_serializer.validated_data['amount']

        with transaction.atomic():
            supplier = Supplier.objects.select_for_update().get(pk=self.get_object().pk)
            if amount > supplier.pending_balance:
                return Response(
                    {
                        'amount': (
                            f'Payment amount (₹{amount}) exceeds pending balance '
                            f'(₹{supplier.pending_balance}).'
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            supplier.pending_balance = supplier.pending_balance - amount
            supplier.save(update_fields=['pending_balance'])

        return Response(SupplierSerializer(supplier).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='whatsapp-order')
    def whatsapp_order(self, request, pk=None):
        supplier = self.get_object()
        payload = {
            **request.data,
            'supplier': supplier.id,
            'shop': supplier.shop_id,
        }
        serializer = WhatsAppOrderSerializer(data=payload, context={'request': request})
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        result = generate_whatsapp_order(
            shop_name=data['resolved_shop_name'],
            supplier_name=data['resolved_supplier_name'],
            items=data['items'],
            supplier_phone=data['resolved_supplier_phone'],
            notes=data.get('notes', ''),
        )
        return Response(result, status=status.HTTP_200_OK)


class ShopProductViewSet(viewsets.ModelViewSet):
    queryset = (
        ShopProduct.objects.select_related('shop', 'master_item', 'default_supplier')
        .prefetch_related('batches')
        .all()
    )
    serializer_class = ShopProductSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        shop_id = _get_shop_id_filter(self.request)
        if shop_id:
            qs = qs.filter(shop_id=shop_id)

        simple_code = self.request.query_params.get('simple_code')
        if simple_code and simple_code.isdigit():
            qs = qs.filter(simple_code=int(simple_code))

        barcode = self.request.query_params.get('barcode')
        if barcode:
            qs = qs.filter(master_item__barcode=barcode.strip())

        search = self.request.query_params.get('search')
        if search:
            q = search.strip()
            query_filter = (
                Q(custom_name__icontains=q)
                | Q(master_item__gujarati_name__icontains=q)
                | Q(master_item__english_name__icontains=q)
                | Q(master_item__barcode__icontains=q)
            )
            if q.isdigit():
                query_filter |= Q(simple_code=int(q))
            qs = qs.filter(query_filter)

        expiring_soon = self.request.query_params.get('expiring_soon')
        if expiring_soon and expiring_soon.lower() in ('true', '1', 'yes'):
            cutoff = timezone.localdate() + timedelta(days=5)
            qs = qs.filter(
                batches__quantity__gt=0,
                batches__expiry_date__lte=cutoff,
            ).distinct()

        out_of_stock = self.request.query_params.get('out_of_stock')
        if out_of_stock and out_of_stock.lower() in ('true', '1', 'yes'):
            qs = qs.annotate(
                _stock=Coalesce(Sum('batches__quantity'), 0)
            ).filter(_stock__lte=0)

        return qs


class StockBatchViewSet(viewsets.ModelViewSet):
    queryset = StockBatch.objects.select_related(
        'shop_product',
        'shop_product__master_item',
        'shop_product__shop',
    ).all()
    serializer_class = StockBatchSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        shop_id = _get_shop_id_filter(self.request)
        if shop_id:
            qs = qs.filter(shop_product__shop_id=shop_id)

        shop_product_id = self.request.query_params.get('shop_product')
        if shop_product_id:
            qs = qs.filter(shop_product_id=shop_product_id)

        in_stock = self.request.query_params.get('in_stock')
        if in_stock and in_stock.lower() in ('true', '1', 'yes'):
            qs = qs.filter(quantity__gt=0)

        expiring_within_days = self.request.query_params.get('expiring_within_days')
        if expiring_within_days and expiring_within_days.lstrip('-').isdigit():
            cutoff = timezone.localdate() + timedelta(days=int(expiring_within_days))
            qs = qs.filter(quantity__gt=0, expiry_date__lte=cutoff)

        return qs


class InventoryAlertsView(APIView):
    def get(self, request):
        shop_id = _get_shop_id_filter(request)
        days_param = request.query_params.get('days', '5')
        days = int(days_param) if days_param.isdigit() else 5
        today = timezone.localdate()
        cutoff = today + timedelta(days=days)

        batches_qs = StockBatch.objects.select_related(
            'shop_product',
            'shop_product__master_item',
        ).filter(quantity__gt=0)

        products_qs = ShopProduct.objects.select_related(
            'shop',
            'master_item',
            'default_supplier',
        ).prefetch_related('batches')

        if shop_id:
            batches_qs = batches_qs.filter(shop_product__shop_id=shop_id)
            products_qs = products_qs.filter(shop_id=shop_id)

        expiring_batches = batches_qs.filter(expiry_date__gte=today, expiry_date__lte=cutoff)
        expired_batches = batches_qs.filter(expiry_date__lt=today)
        out_of_stock_products = products_qs.annotate(
            _stock=Coalesce(Sum('batches__quantity'), 0)
        ).filter(_stock__lte=0)

        return Response(
            {
                'days_threshold': days,
                'expiring_soon_count': expiring_batches.count(),
                'expired_count': expired_batches.count(),
                'out_of_stock_count': out_of_stock_products.count(),
                'expiring_soon_batches': StockBatchSerializer(expiring_batches, many=True).data,
                'expired_batches': StockBatchSerializer(expired_batches, many=True).data,
                'out_of_stock_products': ShopProductSerializer(out_of_stock_products, many=True).data,
            }
        )
