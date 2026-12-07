from datetime import timedelta
from decimal import Decimal
import math
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from billing.models import Bill, BillItem
from shop.models import MasterCatalog, ShopProduct, ShopProfile, StockBatch, Supplier

User = get_user_model()


class PredictorAPITests(APITestCase):
    def setUp(self):
        self.user1 = User.objects.create_user(username='pred_user1', password='pw')
        self.user2 = User.objects.create_user(username='pred_user2', password='pw')
        self.shop1 = ShopProfile.objects.create(
            user=self.user1,
            shop_name='પટેલ કિરાણા',
            is_new_shop=True,
        )
        self.shop2 = ShopProfile.objects.create(
            user=self.user2,
            shop_name='શાહ જનરલ',
            is_new_shop=False,
        )
        self.supplier1 = Supplier.objects.create(
            shop=self.shop1,
            name='અમૂલ ડેરી',
            phone='9876543210',
        )
        self.milk_catalog = MasterCatalog.objects.create(
            barcode='8901262010016',
            gujarati_name='અમૂલ ગોલ્ડ દૂધ (500 ml)',
            english_name='Amul Gold Milk 500ml',
            category='Dairy',
            shelf_life_days=2,
            base_daily_safe_qty=25.0,
        )
        self.oil_catalog = MasterCatalog.objects.create(
            barcode='8906009870011',
            gujarati_name='તિરુપતિ કપાસિયા તેલ (1 L)',
            english_name='Tirupati Cottonseed Oil 1L',
            category='Oils & Ghee',
            shelf_life_days=270,
            base_daily_safe_qty=4.0,
        )
        self.milk_shop1 = ShopProduct.objects.create(
            shop=self.shop1,
            master_item=self.milk_catalog,
            default_supplier=self.supplier1,
            cost_price=Decimal('30.00'),
            selling_price=Decimal('33.00'),
        )
        self.oil_shop1 = ShopProduct.objects.create(
            shop=self.shop1,
            master_item=self.oil_catalog,
            cost_price=Decimal('130.00'),
            selling_price=Decimal('145.00'),
        )
        self.milk_shop2 = ShopProduct.objects.create(
            shop=self.shop2,
            master_item=self.milk_catalog,
            cost_price=Decimal('30.00'),
            selling_price=Decimal('33.00'),
        )

    def test_new_shop_prediction_and_expiry_guardrail(self):
        today = timezone.localdate()
        StockBatch.objects.create(
            shop_product=self.milk_shop1,
            quantity=10,
            expiry_date=today + timedelta(days=2),
        )

        self.client.force_authenticate(user=self.user1)
        res = self.client.get(f'/api/predict/{self.milk_shop1.id}/?days=7')
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        expected_sale = math.ceil(25.0 * 7 * res.data['season_multiplier'])
        self.assertEqual(res.data['model_used'], 'new_shop_baseline')
        self.assertTrue(res.data['is_new_shop_fallback'])
        self.assertEqual(res.data['predicted_sale'], expected_sale)
        self.assertEqual(res.data['current_stock'], 10)
        self.assertEqual(res.data['recommended_order'], max(0, expected_sale - 10))
        self.assertTrue(res.data['expiry_warning'])
        self.assertEqual(res.data['safe_order_days'], 2)
        self.assertIn('શેલ્ફ લાઇફ માત્ર 2 દિવસ', res.data['warning_message'])
        self.assertIn('2 દિવસ', res.data['summary'])

        # Within shelf life -> no expiry warning
        safe_res = self.client.get(f'/api/predict/{self.milk_shop1.id}/?days=2')
        self.assertEqual(safe_res.status_code, status.HTTP_200_OK)
        self.assertFalse(safe_res.data['expiry_warning'])
        self.assertEqual(safe_res.data['warning_message'], '')

    def test_old_shop_falls_back_when_less_than_30_days_sales(self):
        self.shop1.is_new_shop = False
        self.shop1.save(update_fields=['is_new_shop'])

        # Only 10 days of sales history -> still falls back to new shop formula
        today = timezone.localdate()
        for offset in range(10):
            bill = Bill.objects.create(
                shop=self.shop1,
                total_amount=Decimal('145.00'),
                total_profit=Decimal('15.00'),
            )
            Bill.objects.filter(pk=bill.pk).update(
                created_at=timezone.now() - timedelta(days=offset)
            )
            BillItem.objects.create(
                bill=bill,
                shop_product=self.oil_shop1,
                quantity=1,
                selling_price=Decimal('145.00'),
                net_profit=Decimal('15.00'),
            )

        self.client.force_authenticate(user=self.user1)
        res = self.client.get(f'/api/predict/{self.oil_shop1.id}/?days=10')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['model_used'], 'new_shop_baseline')
        self.assertTrue(res.data['is_new_shop_fallback'])
        self.assertLess(res.data['sales_history_days'], 30)

    def test_old_shop_wma_and_sunday_multiplier(self):
        self.shop1.is_new_shop = False
        self.shop1.save(update_fields=['is_new_shop'])

        # Last 7 days (offset 0..6): 20 units/day; prior 23 days (offset 7..29): 10 units/day.
        # Weighted daily avg = 0.60 * 20 + 0.40 * 10 = 16.0 units/day.
        now = timezone.now()
        for offset in range(30):
            qty = 20 if offset < 7 else 10
            bill = Bill.objects.create(
                shop=self.shop1,
                total_amount=Decimal('145.00') * qty,
                total_profit=Decimal('15.00') * qty,
            )
            Bill.objects.filter(pk=bill.pk).update(created_at=now - timedelta(days=offset))
            BillItem.objects.create(
                bill=bill,
                shop_product=self.oil_shop1,
                quantity=qty,
                selling_price=Decimal('145.00'),
                net_profit=Decimal('15.00'),
            )

        StockBatch.objects.create(
            shop_product=self.oil_shop1,
            quantity=200,
            expiry_date=timezone.localdate() + timedelta(days=120),
        )

        self.client.force_authenticate(user=self.user1)
        res = self.client.get(f'/api/predict/{self.oil_shop1.id}/?days=7')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['model_used'], 'weighted_moving_average')
        self.assertFalse(res.data['is_new_shop_fallback'])
        self.assertAlmostEqual(res.data['weighted_daily_avg'], 16.0, places=3)
        self.assertEqual(res.data['sundays_in_period'], 1)
        # 6 regular days * 16 + 1 Sunday * (16 * 1.25) = 96 + 20 = 116
        self.assertEqual(res.data['predicted_sale'], 116)
        # Stock is 200 >= 116 -> recommended_order must be 0
        self.assertEqual(res.data['recommended_order'], 0)
        self.assertFalse(res.data['expiry_warning'])

    def test_days_validation_and_multi_tenant_isolation(self):
        self.client.force_authenticate(user=self.user1)

        # Up to 1095 days (3 years) is valid and triggers expiry guardrail when > shelf_life_days
        max_days_res = self.client.get(f'/api/predict/{self.oil_shop1.id}/?days=1095')
        self.assertEqual(max_days_res.status_code, status.HTTP_200_OK)
        self.assertEqual(max_days_res.data['days'], 1095)
        self.assertTrue(max_days_res.data['expiry_warning'])
        self.assertEqual(max_days_res.data['safe_order_days'], 270)

        # Invalid days
        self.assertEqual(
            self.client.get(f'/api/predict/{self.milk_shop1.id}/?days=0').status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.get(f'/api/predict/{self.milk_shop1.id}/?days=1096').status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.get(f'/api/predict/{self.milk_shop1.id}/?days=abc').status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Cannot access another shop's product ID
        cross_product_res = self.client.get(f'/api/predict/{self.milk_shop2.id}/?days=5')
        self.assertEqual(cross_product_res.status_code, status.HTTP_404_NOT_FOUND)

        # Cannot spoof another shop via ?shop=
        spoof_res = self.client.get(
            f'/api/predict/{self.milk_shop2.id}/?days=5&shop={self.shop2.id}'
        )
        self.assertEqual(spoof_res.status_code, status.HTTP_403_FORBIDDEN)

        # Unauthenticated without ?shop= is rejected
        self.client.force_authenticate(user=None)
        anon_no_shop = self.client.get(f'/api/predict/{self.milk_shop1.id}/?days=5')
        self.assertEqual(anon_no_shop.status_code, status.HTTP_400_BAD_REQUEST)
