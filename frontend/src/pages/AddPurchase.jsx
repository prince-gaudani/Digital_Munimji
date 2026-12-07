import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  PackagePlus,
  Plus,
  X,
} from 'lucide-react';
import {
  createPurchase,
  createShopProduct,
  fetchMasterCatalog,
} from '../api/munimjiApi';
import { extractApiError } from '../api/client';
import CustomDaysPicker from '../components/CustomDaysPicker';
import {
  DEFAULT_EXPIRY_PRESETS,
  computeExpiryDateISO,
} from '../utils/customDays';
import { formatINR, formatShortDate } from '../utils/productVisuals';

export default function AddPurchase({
  shop,
  products = [],
  suppliers = [],
  onRefreshShopData,
}) {
  const [supplierId, setSupplierId] = useState('');
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState('10');
  const [buyPrice, setBuyPrice] = useState('');
  const [customDays, setCustomDays] = useState(15);
  const [isPaid, setIsPaid] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successData, setSuccessData] = useState(null);

  // Quick Add Product from MasterCatalog or Custom modal
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [catalog, setCatalog] = useState([]);
  const [selectedCatalogId, setSelectedCatalogId] = useState('');
  const [customName, setCustomName] = useState('');
  const [newCost, setNewCost] = useState('');
  const [newSell, setNewSell] = useState('');
  const [addingProduct, setAddingProduct] = useState(false);

  useEffect(() => {
    if (!supplierId && suppliers.length > 0) {
      setSupplierId(String(suppliers[0].id));
    }
  }, [suppliers, supplierId]);

  useEffect(() => {
    if (!productId && products.length > 0) {
      setProductId(String(products[0].id));
    }
  }, [products, productId]);

  const selectedProduct = useMemo(
    () => products.find((p) => String(p.id) === String(productId)) || null,
    [products, productId],
  );

  useEffect(() => {
    if (selectedProduct) {
      setBuyPrice(String(selectedProduct.cost_price ?? ''));
      if (selectedProduct.default_supplier) {
        setSupplierId(String(selectedProduct.default_supplier));
      }
      if (selectedProduct.shelf_life_days) {
        const clamped = Math.min(1095, Math.max(1, selectedProduct.shelf_life_days));
        setCustomDays(clamped);
      }
    }
  }, [selectedProduct]);

  const openAddProductModal = async () => {
    setShowAddProduct(true);
    if (catalog.length === 0) {
      try {
        const items = await fetchMasterCatalog();
        setCatalog(items);
      } catch {
        // Ignore
      }
    }
  };

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    if (!shop?.id || addingProduct) return;
    setAddingProduct(true);
    setErrorMsg('');
    try {
      const payload = {
        shop: shop.id,
        default_supplier: supplierId ? Number(supplierId) : null,
        cost_price: newCost || '0',
        selling_price: newSell || '0',
      };
      if (selectedCatalogId) {
        payload.master_item = Number(selectedCatalogId);
      } else {
        payload.custom_name = customName.trim();
      }
      const created = await createShopProduct(payload);
      await onRefreshShopData?.();
      setProductId(String(created.id));
      setShowAddProduct(false);
      setSelectedCatalogId('');
      setCustomName('');
      setNewCost('');
      setNewSell('');
    } catch (err) {
      setErrorMsg(extractApiError(err, 'નવી વસ્તુ ઉમેરી શકાઈ નહીં.'));
    } finally {
      setAddingProduct(false);
    }
  };

  const liveShelfLifeWarning =
    selectedProduct?.shelf_life_days &&
    customDays > selectedProduct.shelf_life_days;

  const computedExpiryISO = computeExpiryDateISO(customDays);
  const totalCostPreview =
    (Number(quantity) || 0) * (Number(buyPrice) || 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!shop?.id || submitting) return;
    setErrorMsg('');
    setSuccessData(null);

    const parsedQty = Number.parseInt(quantity, 10);
    if (!supplierId || !productId || Number.isNaN(parsedQty) || parsedQty <= 0) {
      setErrorMsg('કૃપા કરીને વેપારી, વસ્તુ અને માન્ય જથ્થો પસંદ કરો.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await createPurchase({
        shop: shop.id,
        supplier: Number(supplierId),
        shop_product: Number(productId),
        quantity: parsedQty,
        buy_price: buyPrice || '0.00',
        custom_days: customDays,
        is_paid: isPaid,
      });
      setSuccessData(created);
      await onRefreshShopData?.();
    } catch (err) {
      setErrorMsg(extractApiError(err, 'ખરીદી એન્ટ્રી સેવ થઈ શકી નહીં.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900">
            🔵 માલ નાખો (Purchase Entry)
          </h2>
          <p className="text-xs font-bold text-slate-500">
            નવો સ્ટોક, વેપારી હિસાબ અને એક્સપાયરી તારીખ ઉમેરો
          </p>
        </div>
        <button
          type="button"
          onClick={openAddProductModal}
          className="flex min-h-[44px] items-center gap-1 rounded-2xl border-2 border-blue-600 bg-blue-50 px-3 py-2 text-xs font-extrabold text-blue-800 active:scale-95"
        >
          <Plus className="h-4 w-4" />
          <span>નવી વસ્તુ</span>
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-red-300 bg-red-50 p-3.5 text-sm font-bold text-red-800">
          {errorMsg}
        </div>
      )}

      {successData && (
        <div className="space-y-2 rounded-3xl border-2 border-emerald-400 bg-emerald-50 p-4 text-emerald-950 shadow-sm">
          <div className="flex items-center gap-2 text-base font-extrabold text-emerald-800">
            <CheckCircle2 className="h-5 w-5" />
            <span>સ્ટોક સફળતાપૂર્વક ઉમેરાઈ ગયો!</span>
          </div>
          <p className="text-sm font-bold">
            #{successData.simple_code} {successData.product_name} — {successData.quantity} નંગ • એક્સપાયરી:{' '}
            {formatShortDate(successData.expiry_date)}
          </p>
          {successData.expiry_warning && successData.warning_message && (
            <div className="rounded-2xl border border-red-300 bg-red-100 p-3 text-xs font-extrabold text-red-900">
              {successData.warning_message}
            </div>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Supplier & Product Selection */}
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
          <div>
            <label
              htmlFor="purchase-supplier"
              className="mb-1.5 block text-sm font-extrabold text-slate-800"
            >
              ૧. વેપારી (Supplier) પસંદ કરો
            </label>
            <select
              id="purchase-supplier"
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="min-h-[50px] w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-base font-bold text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {suppliers.length === 0 && <option value="">વેપારી ઉપલબ્ધ નથી</option>}
              {suppliers.map((sup) => (
                <option key={sup.id} value={sup.id}>
                  {sup.name} {Number(sup.pending_balance) > 0 ? `(બાકી ${formatINR(sup.pending_balance)})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="purchase-product"
              className="mb-1.5 block text-sm font-extrabold text-slate-800"
            >
              ૨. વસ્તુ (#કોડ) પસંદ કરો
            </label>
            <select
              id="purchase-product"
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="min-h-[50px] w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-base font-bold text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {products.length === 0 && <option value="">વસ્તુ ઉપલબ્ધ નથી</option>}
              {products.map((prod) => (
                <option key={prod.id} value={prod.id}>
                  #{prod.simple_code} — {prod.display_name} (સ્ટોક: {prod.total_stock})
                </option>
              ))}
            </select>
          </div>

          {/* Quantity & Buy Price */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <label
                htmlFor="purchase-qty"
                className="mb-1.5 block text-sm font-extrabold text-slate-800"
              >
                જથ્થો (નંગ)
              </label>
              <input
                id="purchase-qty"
                type="number"
                inputMode="numeric"
                min="1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="min-h-[50px] w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-center text-xl font-extrabold text-slate-900 focus:border-blue-600 focus:outline-none"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[5, 10, 20, 50].map((qChip) => (
                  <button
                    key={qChip}
                    type="button"
                    onClick={() => setQuantity(String(qChip))}
                    className="rounded-full border border-slate-300 bg-slate-100 px-2.5 py-1 text-xs font-extrabold text-slate-800 active:scale-95"
                  >
                    {qChip}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="purchase-price"
                className="mb-1.5 block text-sm font-extrabold text-slate-800"
              >
                ખરીદ ભાવ (₹ / નંગ)
              </label>
              <input
                id="purchase-price"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={buyPrice}
                onChange={(e) => setBuyPrice(e.target.value)}
                className="min-h-[50px] w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3 text-center text-xl font-extrabold text-slate-900 focus:border-blue-600 focus:outline-none"
              />
              <div className="mt-2 text-right text-xs font-extrabold text-slate-600">
                કુલ રકમ: {formatINR(totalCostPreview)}
              </div>
            </div>
          </div>

          {/* Paid / Credit Toggle */}
          <div className="pt-1">
            <span className="mb-1.5 block text-sm font-extrabold text-slate-800">
              ચુકવણી સ્થિતિ
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsPaid(true)}
                className={`min-h-[48px] rounded-2xl border-2 text-sm font-extrabold transition ${
                  isPaid
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                    : 'border-slate-200 bg-slate-50 text-slate-600'
                }`}
              >
                💵 રોકડ ચૂકવેલ (Paid)
              </button>
              <button
                type="button"
                onClick={() => setIsPaid(false)}
                className={`min-h-[48px] rounded-2xl border-2 text-sm font-extrabold transition ${
                  !isPaid
                    ? 'border-red-500 bg-red-50 text-red-900'
                    : 'border-slate-200 bg-slate-50 text-slate-600'
                }`}
              >
                📒 બાકી / ઉધાર (Credit)
              </button>
            </div>
          </div>
        </div>

        {/* Custom Days Expiry Picker (3 Days .. 3 Years / 1..1095) */}
        <CustomDaysPicker
          id="purchase-expiry-days"
          label="૩. એક્સપાયરી દિવસો (1 થી 1095)"
          value={customDays}
          onChange={setCustomDays}
          presets={DEFAULT_EXPIRY_PRESETS}
          showExpiryPreview={true}
        />

        {/* Expiry Guardrail Live Warning */}
        {liveShelfLifeWarning && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-3xl border-2 border-red-400 bg-red-50 p-4 text-red-900"
          >
            <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-red-600" />
            <div className="text-sm font-bold leading-snug">
              <div className="font-extrabold">એક્સપાયરી ગાર્ડરેલ ચેતવણી!</div>
              <p className="mt-0.5">
                {selectedProduct.display_name} ની સામાન્ય શેલ્ફ લાઇફ માત્ર{' '}
                {selectedProduct.shelf_life_days} દિવસ છે, પરંતુ તમે {customDays} દિવસ (
                {formatShortDate(computedExpiryISO)}) પસંદ કર્યા છે.
              </p>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || !supplierId || !productId}
          className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-3xl bg-blue-600 px-5 text-lg font-extrabold text-white shadow-lg transition hover:bg-blue-700 active:scale-[0.99] disabled:opacity-50"
        >
          <PackagePlus className="h-6 w-6" />
          <span>{submitting ? 'સેવ થઈ રહ્યું છે...' : 'સ્ટોક ઉમેરો (Save Purchase)'}</span>
        </button>
      </form>

      {/* Add New Product Modal */}
      {showAddProduct && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">
                દુકાનમાં નવી વસ્તુ ઉમેરો
              </h3>
              <button
                type="button"
                onClick={() => setShowAddProduct(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateProduct} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-extrabold text-slate-600">
                  માસ્ટર કેટલોગમાંથી પસંદ કરો (વૈકલ્પિક)
                </label>
                <select
                  value={selectedCatalogId}
                  onChange={(e) => setSelectedCatalogId(e.target.value)}
                  className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-bold"
                >
                  <option value="">-- કસ્ટમ વસ્તુ લખો --</option>
                  {catalog.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.gujarati_name} ({item.shelf_life_days} દિવસ)
                    </option>
                  ))}
                </select>
              </div>

              {!selectedCatalogId && (
                <div>
                  <label className="mb-1 block text-xs font-extrabold text-slate-600">
                    અથવા વસ્તુનું નામ લખો
                  </label>
                  <input
                    type="text"
                    required={!selectedCatalogId}
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="દા.ત. ગોળ 1 kg"
                    className="min-h-[46px] w-full rounded-xl border border-slate-300 px-3 text-sm font-bold"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-extrabold text-slate-600">
                    ખરીદ ભાવ (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={newCost}
                    onChange={(e) => setNewCost(e.target.value)}
                    className="min-h-[46px] w-full rounded-xl border border-slate-300 px-3 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-extrabold text-slate-600">
                    વેચાણ ભાવ (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={newSell}
                    onChange={(e) => setNewSell(e.target.value)}
                    className="min-h-[46px] w-full rounded-xl border border-slate-300 px-3 text-sm font-bold"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={addingProduct}
                className="min-h-[50px] w-full rounded-2xl bg-blue-600 text-base font-extrabold text-white"
              >
                {addingProduct ? 'ઉમેરાય છે...' : 'વસ્તુ સેવ કરો'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
