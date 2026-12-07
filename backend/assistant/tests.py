from datetime import timedelta
from decimal import Decimal
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from billing.models import Bill, BillItem
from shop.models import MasterCatalog, ShopProduct, ShopProfile, StockBatch, Supplier

User = get_user_model()


class AssistantAPITests(APITestCase):
    def setUp(self):
        self.user1 = User.objects.create_user(username='ast_user1', password='pw')
        self.user2 = User.objects.create_user(username='ast_user2', password='pw')
        self.shop1 = ShopProfile.objects.create(
            user=self.user1,
            shop_name='પટેલ કિરાણા',
            is_new_shop=True,
        )
        self.shop2 = ShopProfile.objects.create(
            user=self.user2,
            shop_name='શાહ સ્ટોર',
            is_new_shop=True,
        )

        self.supplier1 = Supplier.objects.create(
            shop=self.shop1,
            name='અમૂલ ડિસ્ટ્રિબ્યુટર',
            phone='9876543210',
            pending_balance=Decimal('1500.00'),
        )
        self.supplier2 = Supplier.objects.create(
            shop=self.shop2,
            name='અન્ય સપ્લાયર',
            pending_balance=Decimal('9999.00'),
        )

        self.milk_catalog = MasterCatalog.objects.create(
            barcode='8901262010016',
            gujarati_name='અમૂલ ગોલ્ડ દૂધ (500 ml)',
            english_name='Amul Gold Milk 500ml',
            category='Dairy',
            shelf_life_days=2,
            base_daily_safe_qty=25.0,
        )
        self.sugar_catalog = MasterCatalog.objects.create(
            barcode=None,
            gujarati_name='છૂટક ખાંડ (1 kg)',
            english_name='Loose Sugar (Khand) 1kg',
            category='Grains & Staples',
            shelf_life_days=730,
            base_daily_safe_qty=8.0,
        )

        self.milk = ShopProduct.objects.create(
            shop=self.shop1,
            master_item=self.milk_catalog,
            default_supplier=self.supplier1,
            cost_price=Decimal('30.00'),
            selling_price=Decimal('33.00'),
        )
        self.sugar = ShopProduct.objects.create(
            shop=self.shop1,
            master_item=self.sugar_catalog,
            default_supplier=self.supplier1,
            cost_price=Decimal('40.00'),
            selling_price=Decimal('45.00'),
        )
        self.shop2_sugar = ShopProduct.objects.create(
            shop=self.shop2,
            master_item=self.sugar_catalog,
            cost_price=Decimal('40.00'),
            selling_price=Decimal('45.00'),
        )

        today = timezone.localdate()
        StockBatch.objects.create(
            shop_product=self.milk,
            quantity=12,
            expiry_date=today + timedelta(days=2),
        )
        # Shop2 expiring batch should never appear in Shop1's results
        StockBatch.objects.create(
            shop_product=self.shop2_sugar,
            quantity=50,
            expiry_date=today + timedelta(days=1),
        )

        # Shop1 bill today: revenue 330, profit 30
        b1 = Bill.objects.create(
            shop=self.shop1,
            total_amount=Decimal('330.00'),
            total_profit=Decimal('30.00'),
            payment_mode=Bill.PAYMENT_UPI,
        )
        BillItem.objects.create(
            bill=b1,
            shop_product=self.milk,
            quantity=10,
            selling_price=Decimal('33.00'),
            net_profit=Decimal('30.00'),
        )

        # Shop2 bill today should never leak into Shop1
        Bill.objects.create(
            shop=self.shop2,
            total_amount=Decimal('5000.00'),
            total_profit=Decimal('900.00'),
            payment_mode=Bill.PAYMENT_CASH,
        )

    def test_intent_profit_hinglish_and_gujarati(self):
        self.client.force_authenticate(user=self.user1)

        for query in ('aajno nafo ketlo thayo?', 'આજનો હિસાબ અને નફો બતાવો'):
            res = self.client.post('/api/munimji/', {'query': query}, format='json')
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            self.assertEqual(res.data['intent'], 'INTENT_PROFIT')
            self.assertEqual(Decimal(res.data['data']['today']['revenue']), Decimal('330.00'))
            self.assertEqual(Decimal(res.data['data']['today']['profit']), Decimal('30.00'))
            self.assertIn('₹30', res.data['reply'])
            self.assertNotIn('5000', res.data['reply'])

    def test_intent_expiry_strictly_filtered_by_shop(self):
        self.client.force_authenticate(user=self.user1)

        for query in ('kayo maal expire thavano che?', 'કઈ વસ્તુ ખરાબ થવાની છે?'):
            res = self.client.post('/api/munimji/', {'query': query}, format='json')
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            self.assertEqual(res.data['intent'], 'INTENT_EXPIRY')
            self.assertEqual(res.data['data']['expiring_soon_count'], 1)
            self.assertEqual(res.data['data']['out_of_stock_count'], 1)  # sugar has 0 stock
            self.assertIn('અમૂલ ગોલ્ડ દૂધ', res.data['reply'])

    def test_intent_predict_extracts_days_and_product_with_guardrail(self):
        self.client.force_authenticate(user=self.user1)

        res = self.client.post(
            '/api/munimji/',
            {'query': '10 divas mate ketlu doodh mangavu?'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['intent'], 'INTENT_PREDICT')
        self.assertTrue(res.data['data']['product_found'])
        self.assertEqual(res.data['data']['product_id'], self.milk.id)
        self.assertEqual(res.data['data']['days'], 10)
        self.assertTrue(res.data['data']['expiry_warning'])
        self.assertIn('સાવધાન', res.data['reply'])

        # Gujarati digits & product name
        res_gu = self.client.post(
            '/api/munimji/',
            {'query': '૫ દિવસ માટે ખાંડ કેટલું મંગાવું?'},
            format='json',
        )
        self.assertEqual(res_gu.status_code, status.HTTP_200_OK)
        self.assertEqual(res_gu.data['intent'], 'INTENT_PREDICT')
        self.assertEqual(res_gu.data['data']['product_id'], self.sugar.id)
        self.assertEqual(res_gu.data['data']['days'], 5)
        self.assertFalse(res_gu.data['data']['expiry_warning'])

    def test_intent_supplier_pending_balance(self):
        self.client.force_authenticate(user=self.user1)

        res = self.client.post(
            '/api/munimji/',
            {'query': 'supplier na ketla paisa baki che?'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['intent'], 'INTENT_SUPPLIER')
        self.assertEqual(res.data['data']['pending_supplier_count'], 1)
        self.assertEqual(Decimal(res.data['data']['total_pending_balance']), Decimal('1500.00'))
        self.assertIn('અમૂલ ડિસ્ટ્રિબ્યુટર', res.data['reply'])
        self.assertNotIn('9999', res.data['reply'])

    def test_intent_guide_returns_spotlight_ids(self):
        self.client.force_authenticate(user=self.user1)

        res = self.client.post(
            '/api/munimji/',
            {'query': 'bill entry kevi rite karvi sikho?'},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['intent'], 'INTENT_GUIDE')
        self.assertIn('nav-quick-sell', res.data['spotlight_ids'])
        self.assertGreaterEqual(len(res.data['spotlight_steps']), 1)

        res_all = self.client.post(
            '/api/munimji/',
            {'query': 'madad karo sikho'},
            format='json',
        )
        self.assertEqual(res_all.status_code, status.HTTP_200_OK)
        self.assertEqual(res_all.data['intent'], 'INTENT_GUIDE')
        self.assertEqual(len(res_all.data['spotlight_ids']), 5)

    def test_multi_tenancy_and_validation(self):
        self.client.force_authenticate(user=self.user1)

        # Empty query rejected
        empty_res = self.client.post('/api/munimji/', {'query': '   '}, format='json')
        self.assertEqual(empty_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Spoofing another shop rejected
        spoof_res = self.client.post(
            '/api/munimji/',
            {'query': 'nafo', 'shop': self.shop2.id},
            format='json',
        )
        self.assertEqual(spoof_res.status_code, status.HTTP_403_FORBIDDEN)

        # Unauthenticated without shop rejected
        self.client.force_authenticate(user=None)
        anon_res = self.client.post('/api/munimji/', {'query': 'nafo'}, format='json')
        self.assertEqual(anon_res.status_code, status.HTTP_400_BAD_REQUEST)
