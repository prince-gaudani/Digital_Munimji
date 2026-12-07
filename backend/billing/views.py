from decimal import Decimal
from django.db import transaction
from django.db.models import Count, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from shop.models import Supplier
from shop.utils import get_shop_id_from_request as _get_shop_id_filter
from .models import Bill, PurchaseEntry
from .serializers import (
    BillCreateSerializer,
    BillSerializer,
    PurchaseEntrySerializer,
    WhatsAppOrderSerializer,
)
from .whatsapp import generate_whatsapp_order, generate_whatsapp_receipt


class PurchaseEntryViewSet(
    mixins.CreateModelMixin,
    mixins.RetrieveModelMixin,
    mixins.ListModelMixin,
    viewsets.GenericViewSet,
):
    queryset = PurchaseEntry.objects.select_related(
        'shop',
        'supplier',
        'shop_product',
        'shop_product__master_item',
    ).all()
    serializer_class = PurchaseEntrySerializer

    def get_queryset(self):
        qs = super().get_queryset()
        shop_id = _get_shop_id_filter(self.request)
        if shop_id:
            qs = qs.filter(shop_id=shop_id)

        supplier_id = self.request.query_params.get('supplier')
        if supplier_id:
            qs = qs.filter(supplier_id=supplier_id)

        shop_product_id = self.request.query_params.get('shop_product')
        if shop_product_id:
            qs = qs.filter(shop_product_id=shop_product_id)

        is_paid = self.request.query_params.get('is_paid')
        if is_paid is not None and is_paid != '':
            if is_paid.lower() in ('true', '1', 'yes'):
                qs = qs.filter(is_paid=True)
            elif is_paid.lower() in ('false', '0', 'no'):
                qs = qs.filter(is_paid=False)

        return qs

    @action(detail=True, methods=['post'], url_path='mark-paid')
    def mark_paid(self, request, pk=None):
        with transaction.atomic():
            purchase = PurchaseEntry.objects.select_for_update().get(pk=self.get_object().pk)
            if purchase.is_paid:
                return Response(
                    {'detail': 'Purchase entry is already marked as paid.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            supplier = Supplier.objects.select_for_update().get(pk=purchase.supplier_id)
            purchase_total = Decimal(purchase.quantity) * purchase.buy_price
            new_balance = supplier.pending_balance - purchase_total
            supplier.pending_balance = max(Decimal('0.00'), new_balance)
            supplier.save(update_fields=['pending_balance'])

            purchase.is_paid = True
            purchase.save(update_fields=['is_paid'])

        return Response(PurchaseEntrySerializer(purchase).data, status=status.HTTP_200_OK)


class BillViewSet(
    mixins.CreateModelMixin,
    mixins.RetrieveModelMixin,
    mixins.ListModelMixin,
    viewsets.GenericViewSet,
):
    queryset = (
        Bill.objects.select_related('shop')
        .prefetch_related('items', 'items__shop_product', 'items__shop_product__master_item')
        .all()
    )

    def get_serializer_class(self):
        if self.action == 'create':
            return BillCreateSerializer
        return BillSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        shop_id = _get_shop_id_filter(self.request)
        if shop_id:
            qs = qs.filter(shop_id=shop_id)

        payment_mode = self.request.query_params.get('payment_mode')
        if payment_mode:
            qs = qs.filter(payment_mode__iexact=payment_mode.strip())

        bill_number = self.request.query_params.get('bill_number')
        if bill_number and bill_number.isdigit():
            qs = qs.filter(bill_number=int(bill_number))

        date_param = self.request.query_params.get('date')
        if date_param:
            qs = qs.filter(created_at__date=date_param)

        return qs

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        bill = serializer.save()
        output_serializer = BillSerializer(bill, context={'request': request})
        return Response(output_serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'], url_path='whatsapp')
    def whatsapp(self, request, pk=None):
        bill = self.get_object()
        return Response(generate_whatsapp_receipt(bill), status=status.HTTP_200_OK)


class WhatsAppOrderView(APIView):
    def post(self, request):
        serializer = WhatsAppOrderSerializer(data=request.data, context={'request': request})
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


class BillingSummaryView(APIView):
    def get(self, request):
        shop_id = _get_shop_id_filter(request)
        today = timezone.localdate()
        month_start = today.replace(day=1)

        qs = Bill.objects.all()
        if shop_id:
            qs = qs.filter(shop_id=shop_id)

        today_qs = qs.filter(created_at__date=today)
        month_qs = qs.filter(created_at__date__gte=month_start, created_at__date__lte=today)

        today_agg = today_qs.aggregate(
            revenue=Coalesce(Sum('total_amount'), Decimal('0.00')),
            profit=Coalesce(Sum('total_profit'), Decimal('0.00')),
            bill_count=Count('id'),
        )
        month_agg = month_qs.aggregate(
            revenue=Coalesce(Sum('total_amount'), Decimal('0.00')),
            profit=Coalesce(Sum('total_profit'), Decimal('0.00')),
            bill_count=Count('id'),
        )
        cash_total = today_qs.filter(payment_mode=Bill.PAYMENT_CASH).aggregate(
            total=Coalesce(Sum('total_amount'), Decimal('0.00'))
        )['total']
        upi_total = today_qs.filter(payment_mode=Bill.PAYMENT_UPI).aggregate(
            total=Coalesce(Sum('total_amount'), Decimal('0.00'))
        )['total']

        return Response(
            {
                'date': today.isoformat(),
                'today': {
                    'revenue': today_agg['revenue'],
                    'profit': today_agg['profit'],
                    'bill_count': today_agg['bill_count'],
                    'cash_total': cash_total,
                    'upi_total': upi_total,
                },
                'month': {
                    'revenue': month_agg['revenue'],
                    'profit': month_agg['profit'],
                    'bill_count': month_agg['bill_count'],
                },
            }
        )
