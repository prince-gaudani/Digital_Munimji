from datetime import timedelta
from decimal import Decimal
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import BaseCommand
from django.utils import timezone

from shop.models import MasterCatalog, ShopProduct, ShopProfile, StockBatch, Supplier

User = get_user_model()


class Command(BaseCommand):
    help = 'Seed a demo Gujarati Kirana shop with suppliers, products (#1-#12), and stock batches.'

    def handle(self, *args, **options):
        if MasterCatalog.objects.count() == 0:
            call_command('seed_catalog')

        user, _ = User.objects.get_or_create(
            username='patel_kirana',
            defaults={'first_name': 'રમેશભાઈ', 'last_name': 'પટેલ'},
        )
        if not user.has_usable_password():
            user.set_password('munimji123')
            user.save(update_fields=['password'])

        shop, _ = ShopProfile.objects.get_or_create(
            user=user,
            defaults={
                'shop_name': 'પટેલ કિરાણા સ્ટોર',
                'shop_type': ShopProfile.SHOP_TYPE_KIRANA,
                'is_new_shop': True,
            },
        )

        suppliers_spec = [
            ('અમૂલ ડેરી ડિસ્ટ્રિબ્યુટર', '9876543210', 'Dairy', Decimal('1250.00')),
            ('બાલાજી સ્નેક્સ એજન્સી', '9825011223', 'Snacks', Decimal('840.00')),
            ('મહાલક્ષ્મી હોલસેલ ટ્રેડર્સ', '9898098980', 'Groceries', Decimal('0.00')),
        ]
        suppliers = {}
        for name, phone, cat, pending in suppliers_spec:
            sup, _ = Supplier.objects.get_or_create(
                shop=shop,
                name=name,
                defaults={'phone': phone, 'category': cat, 'pending_balance': pending},
            )
            suppliers[name] = sup

        products_spec = [
            ('Amul Gold Milk 500ml', 'અમૂલ ડેરી ડિસ્ટ્રિબ્યુટર', '30.00', '33.00', 18, 2),
            ('Amul Taaza Milk 500ml', 'અમૂલ ડેરી ડિસ્ટ્રિબ્યુટર', '24.00', '27.00', 12, 2),
            ('Amul Masti Dahi 400g', 'અમૂલ ડેરી ડિસ્ટ્રિબ્યુટર', '32.00', '36.00', 8, 4),
            ('Balaji Simply Salted Wafers', 'બાલાજી સ્નેક્સ એજન્સી', '16.00', '20.00', 30, 90),
            ('Balaji Masala Masti Wafers', 'બાલાજી સ્નેક્સ એજન્સી', '16.00', '20.00', 25, 90),
            ('Tirupati Cottonseed Oil 1L', 'મહાલક્ષ્મી હોલસેલ ટ્રેડર્સ', '128.00', '145.00', 10, 240),
            ('Tata Salt 1kg', 'મહાલક્ષ્મી હોલસેલ ટ્રેડર્સ', '22.00', '28.00', 20, 600),
            ('Parle-G Gold Biscuits', 'મહાલક્ષ્મી હોલસેલ ટ્રેડર્સ', '8.50', '10.00', 40, 150),
            ('Wagh Bakri Tea 250g', 'મહાલક્ષ્મી હોલસેલ ટ્રેડર્સ', '125.00', '140.00', 14, 300),
            ('Aashirvaad Atta 5kg', 'મહાલક્ષ્મી હોલસેલ ટ્રેડર્સ', '215.00', '240.00', 6, 75),
            ('Maggi 2-Minute Masala Noodles', 'મહાલક્ષ્મી હોલસેલ ટ્રેડર્સ', '12.00', '14.00', 35, 220),
            ('Fresh Pav Packet (6 pcs)', 'અમૂલ ડેરી ડિસ્ટ્રિબ્યુટર', '22.00', '28.00', 0, 3),
        ]

        today = timezone.localdate()
        created_products = 0
        for english_name, sup_name, cost, sell, qty, exp_days in products_spec:
            master = MasterCatalog.objects.filter(english_name=english_name).first()
            if not master:
                continue
            sp, created = ShopProduct.objects.get_or_create(
                shop=shop,
                master_item=master,
                defaults={
                    'default_supplier': suppliers[sup_name],
                    'cost_price': Decimal(cost),
                    'selling_price': Decimal(sell),
                },
            )
            if created:
                created_products += 1
            if qty > 0 and not StockBatch.objects.filter(shop_product=sp).exists():
                StockBatch.objects.create(
                    shop_product=sp,
                    quantity=qty,
                    expiry_date=today + timedelta(days=exp_days),
                )

        self.stdout.write(
            self.style.SUCCESS(
                f"Demo shop (ID={shop.id}) ready: "
                f"{created_products} new products, total products={ShopProduct.objects.filter(shop=shop).count()}."
            )
        )
