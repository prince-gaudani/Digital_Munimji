from datetime import date, timedelta
from decimal import Decimal
from django.contrib import admin
from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from shop.models import MasterCatalog, ShopProduct, ShopProfile, StockBatch, Supplier
from .models import Bill, BillItem, PurchaseEntry

User = get_user_model()


class BillingModelTests(TestCase):
    def setUp(self):
        self.user1 = User.objects.create_user(username='bmerchant1', password='pw')
        self.user2 = User.objects.create_user(username='bmerchant2', password='pw')
        self.shop1 = ShopProfile.objects.create(user=self.user1, shop_name='Mehta Kirana')
        self.shop2 = ShopProfile.objects.create(user=self.user2, shop_name='Desai Kirana')
        self.supplier = Supplier.objects.create(shop=self.shop1, name='Amul Distributor')
        self.product = ShopProduct.objects.create(
            shop=self.shop1,
            custom_name='Amul Gold Milk',
            default_supplier=self.supplier,
            cost_price=Decimal('30.00'),
            selling_price=Decimal('33.00'),
        )

    def test_bill_number_auto_increments_from_101_per_shop(self):
        b1 = Bill.objects.create(
            shop=self.shop1,
            total_amount=Decimal('66.00'),
            total_profit=Decimal('6.00'),
            payment_mode=Bill.PAYMENT_CASH,
        )
        b2 = Bill.objects.create(
            shop=self.shop1,
            total_amount=Decimal('33.00'),
            total_profit=Decimal('3.00'),
            payment_mode=Bill.PAYMENT_UPI,
        )
        b1_shop2 = Bill.objects.create(
            shop=self.shop2,
            total_amount=Decimal('50.00'),
            total_profit=Decimal('5.00'),
        )
        self.assertEqual(b1.bill_number, 101)
        self.assertEqual(b2.bill_number, 102)
        self.assertEqual(b1_shop2.bill_number, 101)

    def test_purchase_and_bill_item_creation(self):
        purchase = PurchaseEntry.objects.create(
            shop=self.shop1,
            supplier=self.supplier,
            shop_product=self.product,
            quantity=10,
            buy_price=Decimal('30.00'),
            expiry_date=date.today() + timedelta(days=2),
            is_paid=False,
        )
        bill = Bill.objects.create(
            shop=self.shop1,
            total_amount=Decimal('66.00'),
            total_profit=Decimal('6.00'),
        )
        item = BillItem.objects.create(
            bill=bill,
            shop_product=self.product,
            quantity=2,
            selling_price=Decimal('33.00'),
            net_profit=Decimal('6.00'),
        )
        self.assertEqual(purchase.quantity, 10)
        self.assertEqual(item.bill.bill_number, 101)

    def test_billing_models_registered_in_admin(self):
        for model in (PurchaseEntry, Bill, BillItem):
            self.assertIn(model, admin.site._registry)


class BillingAPITests(APITestCase):
    def setUp(self):
        self.user1 = User.objects.create_user(username='bapi_merchant1', password='pw')
        self.user2 = User.objects.create_user(username='bapi_merchant2', password='pw')
        self.shop1 = ShopProfile.objects.create(user=self.user1, shop_name='મહેતા કિરાણા સ્ટોર')
        self.shop2 = ShopProfile.objects.create(user=self.user2, shop_name='દેસાઈ સ્ટોર')
        self.supplier = Supplier.objects.create(
            shop=self.shop1,
            name='અમૂલ ડિસ્ટ્રિબ્યુટર',
            phone='9876543210',
        )
        self.other_supplier = Supplier.objects.create(shop=self.shop2, name='Other Dist')
        self.catalog = MasterCatalog.objects.create(
            barcode='8901262010016',
            gujarati_name='અમૂલ ગોલ્ડ દૂધ (500 ml)',
            english_name='Amul Gold Milk 500ml',
            category='Dairy',
            shelf_life_days=2,
            base_daily_safe_qty=25.0,
        )
        self.milk = ShopProduct.objects.create(
            shop=self.shop1,
            master_item=self.catalog,
            default_supplier=self.supplier,
            cost_price=Decimal('30.00'),
            selling_price=Decimal('33.00'),
        )
        self.sugar = ShopProduct.objects.create(
            shop=self.shop1,
            custom_name='ખાંડ (1 kg)',
            default_supplier=self.supplier,
            cost_price=Decimal('40.00'),
            selling_price=Decimal('45.00'),
        )

    def test_purchase_entry_auto_updates_stock_batch_and_supplier_balance(self):
        today = timezone.localdate()

        # Paid purchase -> creates StockBatch, does NOT increase pending_balance
        paid_res = self.client.post(
            '/api/billing/purchases/',
            {
                'shop': self.shop1.id,
                'supplier': self.supplier.id,
                'shop_product': self.milk.id,
                'quantity': 10,
                'buy_price': '30.00',
                'expiry_date': (today + timedelta(days=5)).isoformat(),
                'is_paid': True,
            },
            format='json',
        )
        self.assertEqual(paid_res.status_code, status.HTTP_201_CREATED)
        self.supplier.refresh_from_db()
        self.assertEqual(self.supplier.pending_balance, Decimal('0.00'))
        self.assertEqual(StockBatch.objects.filter(shop_product=self.milk).count(), 1)
        self.assertEqual(StockBatch.objects.get(shop_product=self.milk).quantity, 10)

        # Unpaid (credit) purchase -> creates StockBatch AND adds quantity * buy_price to pending_balance
        credit_res = self.client.post(
            '/api/billing/purchases/',
            {
                'shop': self.shop1.id,
                'supplier': self.supplier.id,
                'shop_product': self.milk.id,
                'quantity': 20,
                'buy_price': '29.50',
                'expiry_date': (today + timedelta(days=10)).isoformat(),
                'is_paid': False,
            },
            format='json',
        )
        self.assertEqual(credit_res.status_code, status.HTTP_201_CREATED)
        self.supplier.refresh_from_db()
        self.assertEqual(self.supplier.pending_balance, Decimal('590.00'))
        self.assertEqual(StockBatch.objects.filter(shop_product=self.milk).count(), 2)

        # Mark unpaid purchase as paid -> reduces pending_balance back to 0
        mark_paid_res = self.client.post(
            f"/api/billing/purchases/{credit_res.data['id']}/mark-paid/",
            format='json',
        )
        self.assertEqual(mark_paid_res.status_code, status.HTTP_200_OK)
        self.assertTrue(mark_paid_res.data['is_paid'])
        self.supplier.refresh_from_db()
        self.assertEqual(self.supplier.pending_balance, Decimal('0.00'))

        # Cross-shop supplier rejected
        bad_res = self.client.post(
            '/api/billing/purchases/',
            {
                'shop': self.shop1.id,
                'supplier': self.other_supplier.id,
                'shop_product': self.milk.id,
                'quantity': 5,
                'buy_price': '30.00',
                'expiry_date': (today + timedelta(days=5)).isoformat(),
            },
            format='json',
        )
        self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_purchase_entry_custom_days_expiry_calculation(self):
        today = timezone.localdate()

        # 365 days -> today + 365 days
        res = self.client.post(
            '/api/billing/purchases/',
            {
                'shop': self.shop1.id,
                'supplier': self.supplier.id,
                'shop_product': self.sugar.id,
                'quantity': 10,
                'buy_price': '40.00',
                'custom_days': 365,
                'is_paid': True,
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['expiry_date'], (today + timedelta(days=365)).isoformat())
        batch = StockBatch.objects.get(shop_product=self.sugar)
        self.assertEqual(batch.expiry_date, today + timedelta(days=365))

        # 1095 days (3 years max) via days alias
        max_res = self.client.post(
            '/api/billing/purchases/',
            {
                'shop': self.shop1.id,
                'supplier': self.supplier.id,
                'shop_product': self.sugar.id,
                'quantity': 5,
                'buy_price': '40.00',
                'days': 1095,
                'is_paid': True,
            },
            format='json',
        )
        self.assertEqual(max_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(max_res.data['expiry_date'], (today + timedelta(days=1095)).isoformat())

        # Out of bounds (0 or 1096) rejected
        for bad_days in (0, 1096):
            bad = self.client.post(
                '/api/billing/purchases/',
                {
                    'shop': self.shop1.id,
                    'supplier': self.supplier.id,
                    'shop_product': self.sugar.id,
                    'quantity': 2,
                    'buy_price': '40.00',
                    'custom_days': bad_days,
                },
                format='json',
            )
            self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)

        # Milk has shelf_life_days=2: custom_days=30 triggers expiry_warning, custom_days=2 does not
        warn_res = self.client.post(
            '/api/billing/purchases/',
            {
                'shop': self.shop1.id,
                'supplier': self.supplier.id,
                'shop_product': self.milk.id,
                'quantity': 4,
                'buy_price': '30.00',
                'custom_days': 30,
                'is_paid': True,
            },
            format='json',
        )
        self.assertEqual(warn_res.status_code, status.HTTP_201_CREATED)
        self.assertTrue(warn_res.data['expiry_warning'])
        self.assertEqual(warn_res.data['shelf_life_days'], 2)
        self.assertIn('શેલ્ફ લાઇફ માત્ર 2 દિવસ', warn_res.data['warning_message'])

        safe_res = self.client.post(
            '/api/billing/purchases/',
            {
                'shop': self.shop1.id,
                'supplier': self.supplier.id,
                'shop_product': self.milk.id,
                'quantity': 4,
                'buy_price': '30.00',
                'custom_days': 2,
                'is_paid': True,
            },
            format='json',
        )
        self.assertEqual(safe_res.status_code, status.HTTP_201_CREATED)
        self.assertFalse(safe_res.data['expiry_warning'])
        self.assertEqual(safe_res.data['warning_message'], '')

    def test_fifo_bill_creation_deducts_oldest_expiry_first(self):
        today = timezone.localdate()
        # Create batches out of chronological expiry order to ensure expiry_date ordering is used
        batch_far = StockBatch.objects.create(
            shop_product=self.milk,
            quantity=10,
            expiry_date=today + timedelta(days=30),
        )
        batch_oldest = StockBatch.objects.create(
            shop_product=self.milk,
            quantity=4,
            expiry_date=today + timedelta(days=2),
        )
        batch_mid = StockBatch.objects.create(
            shop_product=self.milk,
            quantity=6,
            expiry_date=today + timedelta(days=10),
        )
        sugar_batch = StockBatch.objects.create(
            shop_product=self.sugar,
            quantity=5,
            expiry_date=today + timedelta(days=60),
        )

        # Sell 7 milk + 2 sugar -> should deduct 4 from batch_oldest (0 left), 3 from batch_mid (3 left), batch_far untouched (10)
        res = self.client.post(
            '/api/billing/bills/',
            {
                'shop': self.shop1.id,
                'customer_name': 'રમેશભાઈ',
                'customer_phone': '9123456789',
                'payment_mode': 'UPI',
                'items': [
                    {'shop_product': self.milk.id, 'quantity': 7},
                    {'shop_product': self.sugar.id, 'quantity': 2},
                ],
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['bill_number'], 101)
        # Total = 7 * 33 + 2 * 45 = 231 + 90 = 321
        self.assertEqual(Decimal(res.data['total_amount']), Decimal('321.00'))
        # Profit = 7 * (33 - 30) + 2 * (45 - 40) = 21 + 10 = 31
        self.assertEqual(Decimal(res.data['total_profit']), Decimal('31.00'))

        batch_oldest.refresh_from_db()
        batch_mid.refresh_from_db()
        batch_far.refresh_from_db()
        sugar_batch.refresh_from_db()
        self.assertEqual(batch_oldest.quantity, 0)
        self.assertEqual(batch_mid.quantity, 3)
        self.assertEqual(batch_far.quantity, 10)
        self.assertEqual(sugar_batch.quantity, 3)

        # Verify WhatsApp receipt content on both create response and dedicated endpoint
        wa_res = self.client.get(f"/api/billing/bills/{res.data['id']}/whatsapp/")
        self.assertEqual(wa_res.status_code, status.HTTP_200_OK)
        msg = wa_res.data['message']
        self.assertIn('મહેતા કિરાણા સ્ટોર', msg)
        self.assertIn('#101', msg)
        self.assertIn('રમેશભાઈ', msg)
        self.assertIn('અમૂલ ગોલ્ડ દૂધ (500 ml) x 7 = ₹231', msg)
        self.assertIn('ખાંડ (1 kg) x 2 = ₹90', msg)
        self.assertIn('₹321', msg)
        self.assertIn('UPI', msg)
        self.assertTrue(wa_res.data['whatsapp_url'].startswith('https://wa.me/919123456789?text='))

        # Summary endpoint reflects today's revenue and profit
        summary_res = self.client.get(f'/api/billing/summary/?shop={self.shop1.id}')
        self.assertEqual(summary_res.status_code, status.HTTP_200_OK)
        self.assertEqual(Decimal(summary_res.data['today']['revenue']), Decimal('321.00'))
        self.assertEqual(Decimal(summary_res.data['today']['profit']), Decimal('31.00'))
        self.assertEqual(Decimal(summary_res.data['today']['upi_total']), Decimal('321.00'))
        self.assertEqual(summary_res.data['today']['bill_count'], 1)

    def test_fifo_bill_rolls_back_on_insufficient_stock(self):
        today = timezone.localdate()
        milk_batch = StockBatch.objects.create(
            shop_product=self.milk,
            quantity=5,
            expiry_date=today + timedelta(days=2),
        )
        sugar_batch = StockBatch.objects.create(
            shop_product=self.sugar,
            quantity=2,
            expiry_date=today + timedelta(days=10),
        )

        # Milk has enough (3 <= 5), but Sugar does not (4 > 2) -> entire transaction must roll back
        res = self.client.post(
            '/api/billing/bills/',
            {
                'shop': self.shop1.id,
                'items': [
                    {'shop_product': self.milk.id, 'quantity': 3},
                    {'shop_product': self.sugar.id, 'quantity': 4},
                ],
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        milk_batch.refresh_from_db()
        sugar_batch.refresh_from_db()
        self.assertEqual(milk_batch.quantity, 5)
        self.assertEqual(sugar_batch.quantity, 2)
        self.assertEqual(Bill.objects.filter(shop=self.shop1).count(), 0)

    def test_whatsapp_order_generator_endpoint(self):
        res = self.client.post(
            '/api/billing/whatsapp/order/',
            {
                'supplier': self.supplier.id,
                'items': [
                    {'shop_product': self.milk.id, 'quantity': 25},
                    {'name': 'બાલાજી વેફર્સ', 'quantity': 15, 'unit': 'પેકેટ'},
                ],
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        msg = res.data['message']
        self.assertIn('મહેતા કિરાણા સ્ટોર', msg)
        self.assertIn('અમૂલ ડિસ્ટ્રિબ્યુટર જી', msg)
        self.assertIn('1. અમૂલ ગોલ્ડ દૂધ (500 ml) — 25 નંગ', msg)
        self.assertIn('2. બાલાજી વેફર્સ — 15 પેકેટ', msg)
        self.assertTrue(res.data['whatsapp_url'].startswith('https://wa.me/919876543210?text='))
