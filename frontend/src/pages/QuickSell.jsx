import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  CloudOff,
  MessageCircle,
  Minus,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { createBill } from '../api/munimjiApi';
import { extractApiError } from '../api/client';
import BarcodeScanner from '../components/BarcodeScanner';
import { queueOfflineBill } from '../db/offlineDb';
import { formatINR, getCategoryVisual } from '../utils/productVisuals';

export default function QuickSell({
  shop,
  products = [],
  onRefreshProducts,
  isOnline = true,
  pendingBillsCount = 0,
  onOfflineBillSaved,
  onSyncNow,
}) {
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState({}); // { [productId]: quantity }
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [customerPhone, setCustomerPhone] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanToast, setScanToast] = useState('');
  const [offlineBanner, setOfflineBanner] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [receiptBill, setReceiptBill] = useState(null);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => {
      const codeMatch = String(p.simple_code) === q || `#${p.simple_code}` === q;
      const nameMatch =
        (p.display_name || '').toLowerCase().includes(q) ||
        (p.english_name || '').toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q);
      return codeMatch || nameMatch;
    });
  }, [products, search]);

  const productMap = useMemo(() => {
    const map = {};
    for (const p of products) map[p.id] = p;
    return map;
  }, [products]);

  const cartItems = useMemo(() => {
    return Object.entries(cart)
      .map(([id, qty]) => ({
        product: productMap[Number(id)],
        quantity: qty,
      }))
      .filter((entry) => entry.product && entry.quantity > 0);
  }, [cart, productMap]);

  const cartSummary = useMemo(() => {
    let totalCount = 0;
    let totalAmount = 0;
    for (const item of cartItems) {
      totalCount += item.quantity;
      totalAmount += Number(item.product.selling_price) * item.quantity;
    }
    return { totalCount, totalAmount };
  }, [cartItems]);

  const addToCart = (product, delta = 1) => {
    setErrorMsg('');
    setCart((prev) => {
      const current = prev[product.id] || 0;
      const next = current + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[product.id];
        return copy;
      }
      if (next > product.total_stock) {
        setErrorMsg(
          `#${product.simple_code} ${product.display_name} નો સ્ટોક માત્ર ${product.total_stock} નંગ ઉપલબ્ધ છે.`,
        );
        return prev;
      }
      return { ...prev, [product.id]: next };
    });
  };

  const handleBarcodeDetected = (code) => {
    const match = products.find(
      (p) =>
        String(p.barcode || '').trim() === code ||
        String(p.simple_code) === code,
    );
    if (!match) {
      setErrorMsg(`બારકોડ "${code}" માટે દુકાનમાં કોઈ વસ્તુ મળી નથી.`);
      return;
    }
    if (match.total_stock <= 0) {
      setErrorMsg(`#${match.simple_code} ${match.display_name} નો સ્ટોક ખાલી છે.`);
      return;
    }
    addToCart(match, 1);
    setScanToast(`✅ #${match.simple_code} ${match.display_name} (+1) ઉમેરાયું`);
    setTimeout(() => setScanToast(''), 2500);
  };

  const handleCreateBill = async () => {
    if (!shop?.id || cartItems.length === 0 || submitting) return;
    setErrorMsg('');
    setOfflineBanner('');
    setSubmitting(true);

    const payload = {
      shop: shop.id,
      payment_mode: paymentMode,
      customer_phone: customerPhone.trim(),
      items: cartItems.map((entry) => ({
        shop_product: entry.product.id,
        quantity: entry.quantity,
      })),
    };

    const saveBillOffline = async () => {
      const itemsSnapshot = cartItems.map((entry) => ({
        id: `off-item-${entry.product.id}`,
        simple_code: entry.product.simple_code,
        product_name: entry.product.display_name,
        quantity: entry.quantity,
        line_total: Number(entry.product.selling_price) * entry.quantity,
      }));
      const totalAmount = itemsSnapshot.reduce((sum, i) => sum + i.line_total, 0);
      const totalProfit = cartItems.reduce(
        (sum, entry) =>
          sum +
          (Number(entry.product.selling_price) - Number(entry.product.cost_price || 0)) *
            entry.quantity,
        0,
      );

      const offlineBill = await queueOfflineBill({
        payload,
        itemsSnapshot,
        totalAmount,
        totalProfit,
        shopName: shop.shop_name,
      });

      setOfflineBanner('ઓફલાઇન બિલ સેવ થયું (ઇન્ટરનેટ આવતા અપલોડ થશે)');
      setReceiptBill(offlineBill);
      setCart({});
      setCustomerPhone('');
      await onOfflineBillSaved?.();
    };

    try {
      if (!navigator.onLine || !isOnline) {
        await saveBillOffline();
        return;
      }

      const bill = await createBill(payload);
      setReceiptBill(bill);
      setCart({});
      setCustomerPhone('');
      await onRefreshProducts?.();
    } catch (err) {
      if (!err?.response || !navigator.onLine) {
        await saveBillOffline();
      } else {
        setErrorMsg(extractApiError(err, 'બિલ બનાવવામાં ભૂલ થઈ.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const buildWhatsappHref = (bill) => {
    if (bill?.whatsapp_receipt?.whatsapp_url) {
      return bill.whatsapp_receipt.whatsapp_url;
    }
    const text = bill?.whatsapp_receipt?.message || `બિલ #${bill?.bill_number} - ${formatINR(bill?.total_amount)}`;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  };

  return (
    <div className="space-y-4 pb-36">
      {/* Header + Scan Barcode Button */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900">🟢 ઝડપી બિલ (Quick Sell)</h2>
          <p className="text-xs font-bold text-slate-500">
            વસ્તુ પર +1 દબાવો અથવા બારકોડ સ્કેન કરો
          </p>
        </div>
        <button
          type="button"
          onClick={() => setScannerOpen(true)}
          className="flex min-h-[48px] items-center gap-2 rounded-2xl bg-slate-900 px-4 py-2.5 text-sm font-extrabold text-amber-400 shadow active:scale-95"
        >
          <Camera className="h-5 w-5" />
          <span>બારકોડ સ્કેન</span>
        </button>
      </div>

      {/* Search by #code or name */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="#1, #2 અથવા વસ્તુનું નામ લખો..."
          className="min-h-[48px] w-full rounded-2xl border-2 border-slate-200 bg-white pl-11 pr-10 text-base font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            aria-label="સાફ કરો"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {(!isOnline || pendingBillsCount > 0 || offlineBanner) && (
        <div className="space-y-2">
          {!isOnline && (
            <div className="flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-extrabold text-amber-950">
              <WifiOff className="h-4 w-4 shrink-0 text-amber-700" />
              <span>
                ઓફલાઇન મોડ ચાલુ છે — સેવ કરેલા સ્ટોકમાંથી બિલ બનાવી શકાય છે.
              </span>
            </div>
          )}

          {offlineBanner && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-2xl border border-blue-300 bg-blue-50 px-4 py-3 text-sm font-extrabold text-blue-950 shadow-xs"
            >
              <CloudOff className="h-5 w-5 shrink-0 text-blue-700" />
              <span>{offlineBanner}</span>
            </div>
          )}

          {pendingBillsCount > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-extrabold text-slate-800">
              <span>
                ⏳ {pendingBillsCount} ઓફલાઇન બિલ અપલોડ માટે બાકી છે
              </span>
              {isOnline && onSyncNow && (
                <button
                  type="button"
                  onClick={onSyncNow}
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-extrabold text-amber-400"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>અપલોડ કરો</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {scanToast && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-extrabold text-emerald-900">
          {scanToast}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-bold text-red-800">
          {errorMsg}
        </div>
      )}

      {/* Visual Product Grid */}
      {filteredProducts.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm font-bold text-slate-500">
          કોઈ વસ્તુ મળી નથી.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {filteredProducts.map((product) => {
            const qtyInCart = cart[product.id] || 0;
            const outOfStock = product.total_stock <= 0;
            const visual = getCategoryVisual(product.category);

            return (
              <div
                key={product.id}
                className={`relative flex flex-col justify-between overflow-hidden rounded-3xl border-2 bg-white p-3 shadow-xs transition ${
                  qtyInCart > 0
                    ? 'border-emerald-600 ring-2 ring-emerald-200'
                    : outOfStock
                      ? 'border-slate-200 opacity-65'
                      : 'border-slate-200'
                }`}
              >
                {/* Top row: #simple_code token badge + stock */}
                <div className="mb-2 flex items-center justify-between gap-1">
                  <span className="rounded-xl bg-slate-900 px-2.5 py-1 text-xs font-extrabold text-amber-400">
                    #{product.simple_code}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
                      outOfStock
                        ? 'bg-red-100 text-red-800'
                        : product.is_expiring_soon
                          ? 'bg-red-100 text-red-700'
                          : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {outOfStock ? 'ખાલી' : `સ્ટોક: ${product.total_stock}`}
                  </span>
                </div>

                {/* Product Photo or Visual Emoji */}
                <div
                  className={`mb-2 flex h-20 items-center justify-center overflow-hidden rounded-2xl border bg-gradient-to-br ${visual.bg} ${visual.border}`}
                >
                  {product.image_url ? (
                    <img
                      src={product.image_url}
                      alt={product.display_name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="text-4xl" aria-hidden="true">
                      {visual.emoji}
                    </span>
                  )}
                </div>

                {/* Product Name + Price */}
                <div className="mb-2.5">
                  <h3 className="line-clamp-2 min-h-[2.5rem] text-sm font-extrabold leading-snug text-slate-900">
                    {product.display_name}
                  </h3>
                  <div className="mt-1 text-lg font-extrabold text-emerald-700">
                    {formatINR(product.selling_price)}
                  </div>
                </div>

                {/* +1 Tap-to-Cart or +/- Stepper */}
                {qtyInCart === 0 ? (
                  <button
                    type="button"
                    disabled={outOfStock}
                    onClick={() => addToCart(product, 1)}
                    className="flex min-h-[46px] w-full items-center justify-center gap-1 rounded-2xl bg-emerald-600 text-base font-extrabold text-white shadow-sm active:scale-95 disabled:bg-slate-300 disabled:text-slate-600"
                  >
                    <Plus className="h-5 w-5 stroke-[2.75]" />
                    <span>+1 ઉમેરો</span>
                  </button>
                ) : (
                  <div className="flex items-center justify-between gap-1 rounded-2xl bg-emerald-50 p-1 ring-1 ring-emerald-300">
                    <button
                      type="button"
                      onClick={() => addToCart(product, -1)}
                      aria-label="ઘટાડો"
                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-slate-900 shadow-xs active:scale-95"
                    >
                      <Minus className="h-4 w-4 stroke-[2.5]" />
                    </button>
                    <span className="text-base font-extrabold text-emerald-900">
                      {qtyInCart}
                    </span>
                    <button
                      type="button"
                      onClick={() => addToCart(product, 1)}
                      disabled={qtyInCart >= product.total_stock}
                      aria-label="વધારો"
                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs active:scale-95 disabled:opacity-40"
                    >
                      <Plus className="h-4 w-4 stroke-[2.5]" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Sticky Bottom Cart & Checkout Bar */}
      {cartItems.length > 0 && (
        <div className="fixed bottom-[64px] left-0 right-0 z-20 px-3 pb-2">
          <div className="mx-auto max-w-lg rounded-3xl border-2 border-slate-900 bg-white p-3.5 shadow-2xl">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
                  <ShoppingCart className="h-5 w-5" />
                </span>
                <div>
                  <div className="text-xs font-bold text-slate-500">
                    {cartSummary.totalCount} નંગ ({cartItems.length} વસ્તુ)
                  </div>
                  <div className="text-xl font-extrabold text-slate-900">
                    કુલ: {formatINR(cartSummary.totalAmount)}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setCart({})}
                aria-label="કાર્ટ ખાલી કરો"
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600 hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>

            {/* Cash / UPI Toggle + Optional Phone */}
            <div className="mb-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaymentMode('Cash')}
                className={`min-h-[44px] rounded-2xl border-2 text-sm font-extrabold transition ${
                  paymentMode === 'Cash'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                    : 'border-slate-200 bg-slate-50 text-slate-600'
                }`}
              >
                💵 રોકડ (Cash)
              </button>
              <button
                type="button"
                onClick={() => setPaymentMode('UPI')}
                className={`min-h-[44px] rounded-2xl border-2 text-sm font-extrabold transition ${
                  paymentMode === 'UPI'
                    ? 'border-blue-600 bg-blue-50 text-blue-900'
                    : 'border-slate-200 bg-slate-50 text-slate-600'
                }`}
              >
                📱 UPI ઓનલાઇન
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="tel"
                inputMode="numeric"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="ગ્રાહક ફોન (વૈકલ્પિક)"
                className="min-h-[50px] w-[42%] rounded-2xl border border-slate-300 bg-slate-50 px-3 text-sm font-bold text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
              <button
                type="button"
                disabled={submitting}
                onClick={handleCreateBill}
                className="flex min-h-[50px] flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-base font-extrabold text-white shadow-lg active:scale-95 disabled:opacity-50"
              >
                <Receipt className="h-5 w-5" />
                <span>{submitting ? 'બિલ બની રહ્યું છે...' : 'બિલ બનાવો'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Camera Barcode Scanner Modal */}
      <BarcodeScanner
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleBarcodeDetected}
      />

      {/* Digital Receipt + One-Click WhatsApp Share Modal */}
      {receiptBill && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ડિજિટલ બિલ"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-emerald-600 px-5 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-7 w-7" />
                <div>
                  <h3 className="text-lg font-extrabold">
                    બિલ #{receiptBill.bill_number} તૈયાર છે!
                  </h3>
                  <p className="text-xs font-bold text-emerald-100">
                    ચુકવણી: {receiptBill.payment_mode}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReceiptBill(null)}
                aria-label="બંધ કરો"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div className="max-h-52 space-y-2 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-3">
                {(receiptBill.items || []).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between text-sm font-bold text-slate-800"
                  >
                    <span>
                      #{item.simple_code} {item.product_name} × {item.quantity}
                    </span>
                    <span>{formatINR(item.line_total)}</span>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-slate-900 px-4 py-3 text-white">
                <div>
                  <div className="text-xs font-bold text-slate-300">કુલ રકમ</div>
                  <div className="text-2xl font-extrabold">
                    {formatINR(receiptBill.total_amount)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-bold text-emerald-300">નફો</div>
                  <div className="text-lg font-extrabold text-emerald-400">
                    +{formatINR(receiptBill.total_profit)}
                  </div>
                </div>
              </div>

              <a
                href={buildWhatsappHref(receiptBill)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-2xl bg-[#25D366] px-4 text-base font-extrabold text-slate-950 shadow-md active:scale-95"
              >
                <MessageCircle className="h-6 w-6" />
                <span>WhatsApp પર બિલ મોકલો</span>
              </a>

              <button
                type="button"
                onClick={() => setReceiptBill(null)}
                className="min-h-[48px] w-full rounded-2xl border border-slate-300 bg-white text-sm font-extrabold text-slate-800 hover:bg-slate-50"
              >
                નવું બિલ બનાવો
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
