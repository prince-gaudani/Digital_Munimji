# PROJECT_DOCS.md — Digital Munimji (ડિજિટલ મુનીમજી)

## 1. Project Overview
- **Goal:** Ultra-simple, offline-first, Gujarati-first Retail Inventory, Billing, Supplier Management & Demand Prediction PWA for Indian shopkeepers (including less-educated merchants).
- **Tech Stack:**
  - **Backend:** Python 3, Django, Django REST Framework (DRF), SQLite (Dev) / PostgreSQL (Prod), `rapidfuzz`, `pandas`, `numpy`.
  - **Frontend:** React (Vite), Tailwind CSS, PWA (`vite-plugin-pwa`), `Dexie.js` (Offline IndexedDB), `html5-qrcode` (Barcode), Web Speech API (`gu-IN` Voice STT & TTS), `Noto Sans Gujarati` font.

## 2. Complete 7-Step Business Cycle
1. **Supplier & Purchase:** Add suppliers, log stock purchases (Cash/Credit), track pending supplier balances.
2. **Simple Inventory:** Auto-assign simple sequential codes (`#1, #2, #3...`) per shop instead of complex SKUs, paired with product images.
3. **Expiry & Low-Stock Alerts:** Batch-wise expiry tracking; highlight items expiring within 5 days in Red.
4. **Quick Sell & Digital Billing:** Tap-to-add (`+1`) or Barcode scan -> Generate Bill (`#101`) -> FIFO stock deduction (oldest expiry sold first) -> Cash/UPI tracking -> WhatsApp formatted Gujarati receipt.
5. **Profit & Loss Tracking:** Auto-calculate `Selling Price - Cost Price` per item/bill for daily/monthly net profit.
6. **Custom N-Days Individual Prediction + Expiry Guardrail:** Predict demand for `1` to `1095` custom days (up to 3 years) per product.
   - *New Shop (<30 days sales):* `base_daily_safe_qty * N_days * season_multiplier`.
   - *Old Shop (>=30 days sales):* Weighted Moving Average (last 7 days 60% weight + prior 23 days 40% weight) * Day-of-week multiplier (`1.25x` weekends).
   - *Expiry Guardrail:* If `N_days > product.shelf_life_days`, warn in Gujarati to only order `shelf_life_days` worth of stock to prevent expiry loss.
7. **Auto Supplier Order:** One-click WhatsApp Gujarati order message pre-filled from prediction deficit (`predicted_qty - current_stock`).

## 3. API-Less Gujarati "Munimji" Assistant
- **Zero External LLM API:** Uses `rapidfuzz` fuzzy keyword matching + regex number extraction + Gujarati response templates.
- **Core Intents:**
  - `INTENT_PROFIT`: Daily/monthly revenue and net profit.
  - `INTENT_EXPIRY`: Items expiring in <= 5 days or out of stock.
  - `INTENT_PREDICT`: Extract product name + days `N` (e.g., "10 divas mate ketlu doodh?") and return order advice.
  - `INTENT_SUPPLIER`: Pending supplier balances (`pending_balance`).
  - `INTENT_GUIDE`: Return UI spotlight target IDs for interactive app tutorial.

## 4. Database Schema (Django `models.py`)
1. **ShopProfile:** `user` (OneToOne), `shop_name`, `shop_type` (Kirana/Medical/General), `is_new_shop` (bool, default=True), `created_at`.
2. **MasterCatalog:** `barcode` (unique, null=True), `gujarati_name`, `english_name`, `category`, `image_url`, `shelf_life_days` (int), `base_daily_safe_qty` (float).
3. **Supplier:** `shop` (FK), `name`, `phone`, `category`, `pending_balance` (Decimal, default=0).
4. **ShopProduct:** `shop` (FK), `simple_code` (int, auto-increment per shop: 1, 2, 3...), `master_item` (FK, null=True), `custom_name` (null=True), `default_supplier` (FK, null=True), `cost_price` (Decimal), `selling_price` (Decimal).
5. **StockBatch:** `shop_product` (FK), `quantity` (int), `expiry_date` (Date), `added_at` (DateTime).
6. **PurchaseEntry:** `shop` (FK), `supplier` (FK), `shop_product` (FK), `quantity` (int), `buy_price` (Decimal), `expiry_date` (Date), `is_paid` (bool), `created_at`.
7. **Bill:** `shop` (FK), `bill_number` (int, auto-increment per shop: 101, 102...), `customer_name` (blank=True), `customer_phone` (blank=True), `total_amount` (Decimal), `total_profit` (Decimal), `payment_mode` (Cash/UPI), `created_at`.
8. **BillItem:** `bill` (FK), `shop_product` (FK), `quantity` (int), `selling_price` (Decimal), `net_profit` (Decimal).

## 5. Folder Structure
- `backend/`: Django project (`core/`, `shop/`, `billing/`, `predictor/`, `assistant/`).
- `frontend/`: React Vite PWA (`src/db/`, `src/hooks/`, `src/components/`, `src/pages/`).
digital-munimji/
├── PROJECT_DOCS.md
├── backend/
│   ├── manage.py
│   ├── requirements.txt
│   ├── core/                  # Main Django settings, urls, wsgi
│   ├── shop/                  # ShopProfile, MasterCatalog, Supplier, ShopProduct, StockBatch
│   │   ├── models.py
│   │   ├── serializers.py
│   │   ├── utils.py
│   │   ├── views.py
│   │   ├── urls.py
│   │   └── management/commands/seed_catalog.py
│   ├── billing/               # PurchaseEntry, Bill, BillItem, FIFO & WhatsApp logic
│   │   ├── models.py
│   │   ├── serializers.py
│   │   ├── whatsapp.py
│   │   ├── views.py
│   │   └── urls.py
│   ├── predictor/             # Custom N-days prediction & Expiry guardrail
│   │   ├── engine.py
│   │   ├── views.py
│   │   └── urls.py
│   └── assistant/             # API-less Gujarati Munimji (rapidfuzz)
│       ├── intents.json
│       ├── engine.py
│       ├── views.py
│       └── urls.py
└── frontend/
    ├── package.json
    ├── index.html
    └── src/
        ├── api/               # Axios API calls
        ├── db/                # Dexie.js offline storage
        ├── hooks/             # useGujaratiVoice.js
        ├── components/        # Navbar, BarcodeScanner, MunimjiChat, TutorialOverlay
        └── pages/             # Home, QuickSell, AddPurchase, Predict, Suppliers

## 6. Build Phases Status
- [x] Phase 1: Django Setup, Models, Admin & Seed Data (`seed_catalog` command with 30+ Gujarati kirana items).
- [x] Phase 2: Supplier, Purchase, Inventory (`#1, #2`), FIFO Billing & WhatsApp Receipt APIs.
- [x] Phase 3: Custom N-Days Prediction Engine (with Expiry Guardrail) & `rapidfuzz` Gujarati Munimji API.
- [x] Phase 4: React + Tailwind PWA UI (4-Card Home, Quick Sell, Barcode Scan, Custom Days Slider, WhatsApp Share).
- [x] Phase 5: Gujarati Web Speech API (Voice STT/TTS), Offline Dexie Sync & Interactive Spotlight Tutorial.

## 7. Implemented Phase 2 APIs
- **Shop & Inventory (`/api/shop/`):**
  - `GET/POST/PUT/PATCH/DELETE /api/shop/profiles/` — Shop profile management.
  - `GET /api/shop/catalog/` — Master catalog lookup (filterable by `?barcode=`, `?category=`, `?search=`).
  - `GET/POST/PUT/PATCH/DELETE /api/shop/suppliers/` — Supplier CRUD (filterable by `?shop=`, `?has_pending=true`, `?search=`).
  - `POST /api/shop/suppliers/<id>/pay/` — Record payment against `pending_balance`.
  - `POST /api/shop/suppliers/<id>/whatsapp-order/` — Generate Gujarati WhatsApp order text & `wa.me` URL for the supplier.
  - `GET/POST/PUT/PATCH/DELETE /api/shop/products/` — Shop inventory with auto-incremented `#simple_code`, `total_stock`, `nearest_expiry`, `is_expiring_soon` (`<= 5` days), and FIFO-ordered `batches` (filterable by `?shop=`, `?simple_code=`, `?barcode=`, `?search=`, `?expiring_soon=true`, `?out_of_stock=true`).
  - `GET/POST/PUT/PATCH/DELETE /api/shop/batches/` — Direct `StockBatch` view/filter (`?shop=`, `?shop_product=`, `?in_stock=true`, `?expiring_within_days=5`).
  - `GET /api/shop/inventory/alerts/` — Summary of expiring-soon (`<= 5` days), expired, and out-of-stock items.
- **Billing, Purchases & WhatsApp (`/api/billing/`):**
  - `GET/POST /api/billing/purchases/` — Log stock purchase (`PurchaseEntry`), atomically creating a `StockBatch` and adding `quantity * buy_price` to `Supplier.pending_balance` when `is_paid=False`.
  - `POST /api/billing/purchases/<id>/mark-paid/` — Mark a credit purchase paid and deduct from `Supplier.pending_balance`.
  - `GET/POST /api/billing/bills/` — Atomic FIFO `Bill` creation deducting oldest `expiry_date` `StockBatch` first, auto-assigning `#101+` `bill_number`, computing `total_amount` & `total_profit`, and returning Gujarati `whatsapp_receipt`.
  - `GET /api/billing/bills/<id>/whatsapp/` — Gujarati WhatsApp receipt text & `wa.me` link.
  - `POST /api/billing/whatsapp/order/` — Gujarati WhatsApp supplier order text & `wa.me` link.
  - `GET /api/billing/summary/` — Today & monthly revenue, net profit, bill count, and Cash/UPI totals.

## 8. Implemented Phase 3 APIs
- **Demand Prediction (`/api/predict/`):**
  - `GET /api/predict/<product_id>/?days=N` — Multi-tenant N-day (`1` to `1095`) demand prediction for a `ShopProduct` (`New Shop` baseline `ceil(base_daily_safe_qty * N * season_multiplier)` or `Old Shop` 60/40 Weighted Moving Average with `1.25x` Sunday multiplier), Expiry Guardrail warning when `N > shelf_life_days`, `recommended_order`, and Gujarati summary.
- **Custom Days Expiry (`1` to `1095` days):**
  - `POST /api/billing/purchases/` & `POST /api/shop/batches/` accept `custom_days` (`1` to `1095`) to automatically compute `expiry_date = today + timedelta(days=custom_days)`.
  - Reusable `frontend/src/components/CustomDaysPicker.jsx` UI component with `inputMode="numeric"` and `-10`, `-1`, `+1`, `+10` quick-stepper buttons + preset chips.
- **Gujarati Munimji Assistant (`/api/munimji/`):**
  - `POST /api/munimji/` — Zero-LLM `rapidfuzz` + regex assistant supporting Gujarati and Hinglish/Roman-Gujarati queries across 5 intents (`INTENT_PROFIT`, `INTENT_EXPIRY`, `INTENT_PREDICT`, `INTENT_SUPPLIER`, `INTENT_GUIDE` with UI spotlight step IDs), strictly filtered by the user's `shop`.