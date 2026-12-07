from datetime import timedelta
from decimal import Decimal
from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from .models import MasterCatalog, ShopProduct, ShopProfile, StockBatch, Supplier

User = get_user_model()


class ShopModelTests(TestCase):
    def setUp(self):
        self.user1 = User.objects.create_user(username='merchant1', password='pw')
        self.user2 = User.objects.create_user(username='merchant2', password='pw')
        self.shop1 = ShopProfile.objects.create(user=self.user1, shop_name='Patel Kirana')
        self.shop2 = ShopProfile.objects.create(user=self.user2, shop_name='Shah General')

    def test_shop_product_simple_code_auto_increments_per_shop(self):
        p1 = ShopProduct.objects.create(
            shop=self.shop1,
            custom_name='Item A',
            cost_price=Decimal('10.00'),
            selling_price=Decimal('12.00'),
        )
        p2 = ShopProduct.objects.create(
            shop=self.shop1,
            custom_name='Item B',
            cost_price=Decimal('20.00'),
            selling_price=Decimal('25.00'),
        )
        p3_shop2 = ShopProduct.objects.create(
            shop=self.shop2,
            custom_name='Item C',
            cost_price=Decimal('15.00'),
            selling_price=Decimal('18.00'),
        )
        self.assertEqual(p1.simple_code, 1)
        self.assertEqual(p2.simple_code, 2)
        self.assertEqual(p3_shop2.simple_code, 1)

    def test_seed_catalog_is_idempotent_with_30_items(self):
        call_command('seed_catalog')
        self.assertEqual(MasterCatalog.objects.count(), 30)
        call_command('seed_catalog')
        self.assertEqual(MasterCatalog.objects.count(), 30)

    def test_shop_models_registered_in_admin(self):
        for model in (ShopProfile, MasterCatalog, Supplier, ShopProduct, StockBatch):
            self.assertIn(model, admin.site._registry)


class ShopAPITests(APITestCase):
    def setUp(self):
        self.user1 = User.objects.create_user(username='api_merchant1', password='pw')
        self.user2 = User.objects.create_user(username='api_merchant2', password='pw')
        self.shop1 = ShopProfile.objects.create(user=self.user1, shop_name='પટેલ કિરાણા')
        self.shop2 = ShopProfile.objects.create(user=self.user2, shop_name='શાહ જનરલ')
        self.catalog_item = MasterCatalog.objects.create(
            barcode='8901262010016',
            gujarati_name='અમૂલ ગોલ્ડ દૂધ (500 ml)',
            english_name='Amul Gold Milk 500ml',
            category='Dairy',
            shelf_life_days=2,
            base_daily_safe_qty=25.0,
        )

    def test_supplier_crud_and_payment(self):
        # Create
        res = self.client.post(
            '/api/shop/suppliers/',
            {
                'shop': self.shop1.id,
                'name': 'અમૂલ ડેરી',
                'phone': '9876543210',
                'category': 'Dairy',
                'pending_balance': '500.00',
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        supplier_id = res.data['id']

        # List with shop filter & has_pending filter
        list_res = self.client.get(f'/api/shop/suppliers/?shop={self.shop1.id}&has_pending=true')
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_res.data), 1)

        # Update
        patch_res = self.client.patch(
            f'/api/shop/suppliers/{supplier_id}/',
            {'category': 'Dairy & Milk'},
            format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['category'], 'Dairy & Milk')

        # Overpayment rejected
        bad_pay = self.client.post(
            f'/api/shop/suppliers/{supplier_id}/pay/',
            {'amount': '600.00'},
            format='json',
        )
        self.assertEqual(bad_pay.status_code, status.HTTP_400_BAD_REQUEST)

        # Partial payment reduces pending_balance
        pay_res = self.client.post(
            f'/api/shop/suppliers/{supplier_id}/pay/',
            {'amount': '200.00'},
            format='json',
        )
        self.assertEqual(pay_res.status_code, status.HTTP_200_OK)
        self.assertEqual(Decimal(pay_res.data['pending_balance']), Decimal('300.00'))

        # Delete
        del_res = self.client.delete(f'/api/shop/suppliers/{supplier_id}/')
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Supplier.objects.filter(id=supplier_id).exists())

    def test_shop_product_inventory_simple_code_and_expiry_alerts(self):
        supplier = Supplier.objects.create(shop=self.shop1, name='Amul Distributor', phone='9876501234')
        other_supplier = Supplier.objects.create(shop=self.shop2, name='Other Supplier')

        # Reject cross-shop default_supplier
        bad_res = self.client.post(
            '/api/shop/products/',
            {
                'shop': self.shop1.id,
                'master_item': self.catalog_item.id,
                'default_supplier': other_supplier.id,
                'cost_price': '30.00',
                'selling_price': '33.00',
            },
            format='json',
        )
        self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Create products -> simple_code #1, #2
        p1_res = self.client.post(
            '/api/shop/products/',
            {
                'shop': self.shop1.id,
                'master_item': self.catalog_item.id,
                'default_supplier': supplier.id,
                'cost_price': '30.00',
                'selling_price': '33.00',
            },
            format='json',
        )
        self.assertEqual(p1_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(p1_res.data['simple_code'], 1)
        self.assertEqual(p1_res.data['barcode'], '8901262010016')

        p2_res = self.client.post(
            '/api/shop/products/',
            {
                'shop': self.shop1.id,
                'custom_name': 'દેશી ગોળ (1 kg)',
                'cost_price': '50.00',
                'selling_price': '60.00',
            },
            format='json',
        )
        self.assertEqual(p2_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(p2_res.data['simple_code'], 2)

        today = timezone.localdate()
        StockBatch.objects.create(
            shop_product_id=p1_res.data['id'],
            quantity=12,
            expiry_date=today + timedelta(days=2),
        )

        # Filter by barcode and expiring_soon
        by_barcode = self.client.get(f'/api/shop/products/?shop={self.shop1.id}&barcode=8901262010016')
        self.assertEqual(len(by_barcode.data), 1)
        self.assertEqual(by_barcode.data[0]['total_stock'], 12)
        self.assertTrue(by_barcode.data[0]['is_expiring_soon'])

        # Alerts endpoint
        alerts = self.client.get(f'/api/shop/inventory/alerts/?shop={self.shop1.id}')
        self.assertEqual(alerts.status_code, status.HTTP_200_OK)
        self.assertEqual(alerts.data['expiring_soon_count'], 1)
        self.assertEqual(alerts.data['out_of_stock_count'], 1)  # p2 has 0 stock

    def test_supplier_whatsapp_order_action(self):
        supplier = Supplier.objects.create(
            shop=self.shop1,
            name='મહેશ ટ્રેડર્સ',
            phone='9898989898',
        )
        product = ShopProduct.objects.create(
            shop=self.shop1,
            master_item=self.catalog_item,
            cost_price=Decimal('30.00'),
            selling_price=Decimal('33.00'),
        )
        res = self.client.post(
            f'/api/shop/suppliers/{supplier.id}/whatsapp-order/',
            {
                'items': [{'shop_product': product.id, 'quantity': 20}],
                'notes': 'સવારે વહેલા મોકલજો',
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn('પટેલ કિરાણા', res.data['message'])
        self.assertIn('મહેશ ટ્રેડર્સ', res.data['message'])
        self.assertIn('અમૂલ ગોલ્ડ દૂધ (500 ml) — 20 નંગ', res.data['message'])
        self.assertTrue(res.data['whatsapp_url'].startswith('https://wa.me/919898989898?text='))
