# 🏪 ડિજિટલ મુનીમજી (Digital Munimji)
**Smart Gujarati Retail Inventory, FIFO Billing, Supplier Khata & Demand Prediction PWA**

Digital Munimji is an ultra-simple, offline-first, Gujarati-first retail management and supply chain prediction Progressive Web App (PWA) designed specifically for local Indian shopkeepers (including less-educated merchants). It replaces complex SKUs and English dashboards with photo-first product cards, `#1, #2` token numbers, one-tap WhatsApp billing, and an API-less Gujarati voice assistant.

---

## ✨ Key Features

- **🔄 Complete 7-Step Retail Cycle:** Supplier purchase entry $\rightarrow$ Batch-wise inventory (`#1, #2` simple codes) $\rightarrow$ Dynamic expiry alerts $\rightarrow$ Quick Sell & FIFO billing $\rightarrow$ Live net profit tracking $\rightarrow$ Custom `N`-days demand forecast $\rightarrow$ One-click WhatsApp supplier re-order.
- **🔮 Hybrid Custom `N`-Days Demand Prediction (`1` to `1095` Days):**
  - **New Shops (`<30` days data):** Safe-start demand estimation based on category baselines and seasonal multipliers.
  - **Established Shops (`>=30` days data):** Weighted Moving Average (recent 7-day trend + 30-day baseline + weekend demand boost).
  - **Expiry Guardrail:** Automatically warns shopkeepers if the requested forecast horizon exceeds a product's shelf life to prevent expiry losses.
- **🎙️ API-Less Gujarati "Munimji" Voice Assistant:** Zero external LLM API costs. Uses `rapidfuzz` fuzzy intent matching + regex extraction + Browser Web Speech API (`gu-IN` STT & TTS) to answer profit, expiry, supplier khata, and stock questions in spoken Gujarati.
- **🧾 Fast Billing & WhatsApp Integration:** Camera barcode scanning (`html5-qrcode`), Cash/UPI tracking, FIFO (First-Expiring-First-Out) stock deduction, and formatted Gujarati WhatsApp receipts & supplier orders.
- **📴 Offline-First PWA:** Built with `Dexie.js` (IndexedDB) to queue bills offline and auto-sync when internet connectivity returns, installable directly on Android/iOS home screens.
- **🏢 Multi-Tenant Ready:** Strict shop-level data isolation (`shop_id` filtering and indexing) built to scale across hundreds of retail stores.

---

## 🛠️ Tech Stack

- **Backend:** Python 3, Django, Django REST Framework (DRF), `rapidfuzz`, Pandas, NumPy
- **Frontend:** React (Vite), Tailwind CSS, `vite-plugin-pwa`, `Dexie.js`, `html5-qrcode`, Web Speech API (`gu-IN`), `Noto Sans Gujarati`
- **Database:** SQLite (Development) / PostgreSQL (Production)

---

## 🚀 Local Setup Guide

### 1. Backend (Django)
```bash
cd backend
python -m venv venv
source venv/bin/activate        # On Windows: venv\Scripts\activate
pip install -r requirements.txt
python manage.py migrate
python manage.py seed_catalog   # Loads pre-configured Gujarati grocery items
python manage.py createsuperuser
python manage.py runserver