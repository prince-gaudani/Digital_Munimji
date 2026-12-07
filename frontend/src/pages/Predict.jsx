import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  MessageCircle,
  Mic,
  MicOff,
  Package,
  TrendingUp,
} from 'lucide-react';
import { createWhatsappOrder, predictProductDemand } from '../api/munimjiApi';
import { extractApiError } from '../api/client';
import CustomDaysPicker from '../components/CustomDaysPicker';
import useGujaratiVoice from '../hooks/useGujaratiVoice';
import { DEFAULT_PREDICT_PRESETS } from '../utils/customDays';
import { parseSpokenDays } from '../utils/voiceParser';

export default function Predict({ shop, products = [], suppliers = [] }) {
  const [selectedProductId, setSelectedProductId] = useState('');
  const [days, setDays] = useState(7);
  const [prediction, setPrediction] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [sendingOrder, setSendingOrder] = useState(false);
  const [orderPreview, setOrderPreview] = useState(null);
  const [voiceFeedback, setVoiceFeedback] = useState('');

  const {
    sttSupported,
    isListening,
    interimTranscript,
    voiceError,
    setVoiceError,
    toggleListening,
    speak,
  } = useGujaratiVoice({ lang: 'gu-IN' });

  const handleVoiceDaysToggle = () => {
    setVoiceFeedback('');
    setVoiceError('');
    toggleListening((spokenText) => {
      const parsedDays = parseSpokenDays(spokenText);
      if (parsedDays !== null) {
        setDays(parsedDays);
        setVoiceFeedback(`🎙️ "${spokenText}" → ${parsedDays} દિવસ સેટ થયા`);
        speak(`${parsedDays} દિવસ માટે અંદાજ બતાવું છું.`);
      } else {
        setVoiceError(
          `"${spokenText}" માં દિવસો સમજાયા નહીં. દા.ત. "45 દિવસ" કે "45 divas" બોલો.`,
        );
      }
    });
  };

  useEffect(() => {
    if (!selectedProductId && products.length > 0) {
      setSelectedProductId(String(products[0].id));
    }
  }, [products, selectedProductId]);

  const selectedProduct = useMemo(
    () => products.find((p) => String(p.id) === String(selectedProductId)) || null,
    [products, selectedProductId],
  );

  useEffect(() => {
    if (selectedProduct?.default_supplier) {
      setSelectedSupplierId(String(selectedProduct.default_supplier));
    } else if (suppliers.length > 0 && !selectedSupplierId) {
      setSelectedSupplierId(String(suppliers[0].id));
    }
  }, [selectedProduct, suppliers, selectedSupplierId]);

  useEffect(() => {
    if (!shop?.id || !selectedProductId) return undefined;
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      setErrorMsg('');
      setOrderPreview(null);
      try {
        const res = await predictProductDemand(selectedProductId, days, shop.id);
        if (active) setPrediction(res);
      } catch (err) {
        if (active) setErrorMsg(extractApiError(err, 'અંદાજ લાવી શકાયો નથી.'));
      } finally {
        if (active) setLoading(false);
      }
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [shop?.id, selectedProductId, days]);

  const orderQty = prediction
    ? prediction.expiry_warning
      ? prediction.safe_recommended_order
      : prediction.recommended_order
    : 0;

  const handleWhatsappOrder = async () => {
    if (!prediction || sendingOrder) return;
    const qtyToOrder = orderQty > 0 ? orderQty : Math.max(1, prediction.predicted_sale);
    setSendingOrder(true);
    setErrorMsg('');
    try {
      const payload = {
        shop: shop.id,
        items: [{ shop_product: prediction.product_id, quantity: qtyToOrder }],
        notes: prediction.expiry_warning
          ? `શેલ્ફ લાઇફ ${prediction.shelf_life_days} દિવસ હોવાથી સુરક્ષિત ઓર્ડર`
          : `${prediction.days} દિવસના અંદાજ મુજબ ઓર્ડર`,
      };
      if (selectedSupplierId) {
        payload.supplier = Number(selectedSupplierId);
      }
      const res = await createWhatsappOrder(payload);
      setOrderPreview(res);
      if (res?.whatsapp_url) {
        window.open(res.whatsapp_url, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      setErrorMsg(extractApiError(err, 'WhatsApp ઓર્ડર તૈયાર કરવામાં ભૂલ થઈ.'));
    } finally {
      setSendingOrder(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-extrabold text-slate-900">
          🟣 આગળનો અંદાજ (N-Days Prediction)
        </h2>
        <p className="text-xs font-bold text-slate-500">
          કોઈપણ વસ્તુ માટે 1 થી 1095 દિવસ (3 વર્ષ) સુધીનો અંદાજ જુઓ
        </p>
      </div>

      {/* Product Selector Chips (#1, #2...) */}
      <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
        <label
          htmlFor="predict-product-select"
          className="mb-2 block text-sm font-extrabold text-slate-800"
        >
          ૧. વસ્તુ પસંદ કરો
        </label>
        <select
          id="predict-product-select"
          value={selectedProductId}
          onChange={(e) => setSelectedProductId(e.target.value)}
          className="mb-3 min-h-[50px] w-full rounded-2xl border-2 border-purple-200 bg-purple-50/40 px-3 text-base font-extrabold text-slate-900 focus:border-purple-600 focus:outline-none"
        >
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              #{p.simple_code} — {p.display_name} (સ્ટોક: {p.total_stock})
            </option>
          ))}
        </select>

        {/* Quick horizontal token chips */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {products.map((p) => {
            const active = String(p.id) === String(selectedProductId);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedProductId(String(p.id))}
                className={`shrink-0 rounded-2xl border px-3 py-2 text-xs font-extrabold transition ${
                  active
                    ? 'border-purple-700 bg-purple-600 text-white shadow-sm'
                    : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                }`}
              >
                #{p.simple_code} {p.display_name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom Days Picker (1..1095) with preset chips 1, 3, 7, 15, 30, 90, 365 + Voice */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-purple-200 bg-purple-50 px-3.5 py-2.5">
          <div className="text-xs font-extrabold text-purple-950">
            🎙️ બોલીને દિવસો સેટ કરો (દા.ત. &quot;45 divas&quot;)
          </div>
          <button
            type="button"
            onClick={handleVoiceDaysToggle}
            aria-label={isListening ? 'માઇક બંધ કરો' : 'દિવસો બોલો'}
            title={
              sttSupported
                ? 'દિવસો બોલીને સેટ કરો'
                : 'વૉઇસ સપોર્ટ ઉપલબ્ધ નથી'
            }
            className={`flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold shadow-xs transition active:scale-95 ${
              isListening
                ? 'animate-pulse bg-red-600 text-white ring-4 ring-red-200'
                : 'bg-purple-700 text-white hover:bg-purple-800'
            }`}
          >
            {isListening ? (
              <>
                <MicOff className="h-4 w-4" />
                <span>સાંભળી રહ્યો છું...</span>
              </>
            ) : (
              <>
                <Mic className="h-4 w-4" />
                <span>બોલીને દિવસો કહો</span>
              </>
            )}
          </button>
        </div>

        {(isListening && interimTranscript) && (
          <div className="rounded-2xl border border-purple-200 bg-white px-3.5 py-2 text-xs font-bold text-purple-800">
            સાંભળ્યું: &quot;{interimTranscript}&quot;
          </div>
        )}

        {voiceFeedback && (
          <div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-extrabold text-emerald-900">
            {voiceFeedback}
          </div>
        )}

        {voiceError && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900">
            ⚠️ {voiceError}
          </div>
        )}

        <CustomDaysPicker
          id="predict-days-input"
          label="૨. કેટલા દિવસનો અંદાજ જોઈએ છે?"
          value={days}
          onChange={setDays}
          presets={DEFAULT_PREDICT_PRESETS}
        />
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-red-300 bg-red-50 p-3.5 text-sm font-bold text-red-800">
          {errorMsg}
        </div>
      )}

      {loading && (
        <div className="rounded-3xl border border-purple-200 bg-white p-6 text-center text-sm font-bold text-purple-700">
          અંદાજ ગણતરી થઈ રહી છે...
        </div>
      )}

      {!loading && prediction && (
        <div className="space-y-4">
          {/* Red Expiry Guardrail Warning */}
          {prediction.expiry_warning && (
            <div
              role="alert"
              className="rounded-3xl border-2 border-red-500 bg-red-600 p-4 text-white shadow-lg"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-7 w-7 shrink-0 text-amber-300" />
                <div>
                  <h3 className="text-base font-extrabold">
                    એક્સપાયરી ગાર્ડરેલ ચેતવણી!
                  </h3>
                  <p className="mt-1 text-sm font-bold leading-relaxed text-red-50">
                    {prediction.warning_message}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Metrics Cards */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-3xl border border-purple-200 bg-purple-50 p-3.5 text-center">
              <div className="text-xs font-extrabold text-purple-800">
                અંદાજિત વેચાણ
              </div>
              <div className="mt-1 text-2xl font-extrabold text-purple-950">
                {prediction.predicted_sale}
              </div>
              <div className="text-[11px] font-bold text-purple-700">
                {prediction.days} દિવસમાં
              </div>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-3.5 text-center">
              <div className="text-xs font-extrabold text-slate-500">
                હાલનો સ્ટોક
              </div>
              <div className="mt-1 text-2xl font-extrabold text-slate-900">
                {prediction.current_stock}
              </div>
              <div className="text-[11px] font-bold text-slate-500">નંગ ઉપલબ્ધ</div>
            </div>

            <div
              className={`rounded-3xl border p-3.5 text-center ${
                orderQty > 0
                  ? 'border-emerald-300 bg-emerald-50'
                  : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="text-xs font-extrabold text-emerald-800">
                મંગાવવાનો ઓર્ડર
              </div>
              <div className="mt-1 text-2xl font-extrabold text-emerald-950">
                {orderQty}
              </div>
              <div className="text-[11px] font-bold text-emerald-700">
                {prediction.expiry_warning
                  ? `સુરક્ષિત (${prediction.safe_order_days} દિવસ)`
                  : 'નંગ ઓર્ડર'}
              </div>
            </div>
          </div>

          {/* Gujarati Summary Card */}
          <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-1.5 flex items-center justify-between text-xs font-extrabold text-slate-500">
              <span className="flex items-center gap-1">
                <TrendingUp className="h-4 w-4 text-purple-600" />
                મુનીમજીની સલાહ
              </span>
              {prediction.shelf_life_days && (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-700">
                  શેલ્ફ લાઇફ: {prediction.shelf_life_days} દિવસ
                </span>
              )}
            </div>
            <p className="text-sm font-bold leading-relaxed text-slate-800">
              {prediction.summary}
            </p>
          </div>

          {/* Supplier Selector + One-Click WhatsApp Order */}
          <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <label
                htmlFor="predict-supplier-select"
                className="flex items-center gap-1.5 text-sm font-extrabold text-slate-800"
              >
                <Package className="h-4 w-4 text-emerald-600" />
                <span>વેપારી પસંદ કરો</span>
              </label>
              {prediction.default_supplier && (
                <span className="text-xs font-bold text-emerald-700">
                  મુખ્ય: {prediction.default_supplier.name}
                </span>
              )}
            </div>

            <select
              id="predict-supplier-select"
              value={selectedSupplierId}
              onChange={(e) => setSelectedSupplierId(e.target.value)}
              className="min-h-[48px] w-full rounded-2xl border border-slate-300 bg-slate-50 px-3 text-sm font-bold text-slate-900"
            >
              <option value="">વેપારી વગર સામાન્ય ઓર્ડર</option>
              {suppliers.map((sup) => (
                <option key={sup.id} value={sup.id}>
                  {sup.name} ({sup.phone || 'ફોન નથી'})
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={sendingOrder}
              onClick={handleWhatsappOrder}
              className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-[#25D366] px-4 text-base font-extrabold text-slate-950 shadow-md transition active:scale-95 disabled:opacity-50"
            >
              <MessageCircle className="h-6 w-6" />
              <span>
                {sendingOrder
                  ? 'ઓર્ડર બની રહ્યો છે...'
                  : 'Supplier ને WhatsApp ઓર્ડર મોકલો'}
              </span>
            </button>

            {orderPreview && (
              <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-950">
                <div className="flex items-center gap-1.5 text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>WhatsApp ઓર્ડર મેસેજ તૈયાર છે:</span>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-xs font-semibold text-slate-800">
                  {orderPreview.message}
                </pre>
                <a
                  href={orderPreview.whatsapp_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-extrabold text-white"
                >
                  WhatsApp માં ખોલો
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
