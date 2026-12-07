import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  PackagePlus,
  ShoppingBag,
  TrendingUp,
  Users,
  ArrowRight,
  IndianRupee,
  RefreshCw,
} from 'lucide-react';
import { fetchBillingSummary, fetchInventoryAlerts } from '../api/munimjiApi';
import { formatINR } from '../utils/productVisuals';

export default function Home({ shop, onOpenMunimji, onRefreshShopData }) {
  const navigate = useNavigate();
  const [alerts, setAlerts] = useState(null);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!shop?.id) return;
    setLoading(true);
    try {
      const [alertData, summaryData] = await Promise.all([
        fetchInventoryAlerts(shop.id, 5),
        fetchBillingSummary(shop.id),
      ]);
      setAlerts(alertData);
      setSummary(summaryData);
    } catch {
      // Keep graceful UI even if offline or backend is starting up
    } finally {
      setLoading(false);
    }
  }, [shop?.id]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const expiringCount = (alerts?.expiring_soon_count || 0) + (alerts?.expired_count || 0);
  const outOfStockCount = alerts?.out_of_stock_count || 0;
  const hasAlerts = expiringCount > 0 || outOfStockCount > 0;

  const previewItems = [
    ...(alerts?.expired_batches || []).map((b) => ({
      key: `exp-${b.id}`,
      label: `#${b.simple_code} ${b.product_name} (એક્સપાયર થઈ ગયેલ)`,
    })),
    ...(alerts?.expiring_soon_batches || []).map((b) => ({
      key: `soon-${b.id}`,
      label: `#${b.simple_code} ${b.product_name} (${b.days_until_expiry} દિવસ બાકી)`,
    })),
    ...(alerts?.out_of_stock_products || []).map((p) => ({
      key: `oos-${p.id}`,
      label: `#${p.simple_code} ${p.display_name} (સ્ટોક ખાલી)`,
    })),
  ].slice(0, 3);

  return (
    <div className="space-y-4">
      {/* Top Red Alert Banner for expiring / low-stock items */}
      {hasAlerts && (
        <div
          role="alert"
          className="rounded-3xl border-2 border-red-400 bg-red-600 p-4 text-white shadow-lg"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/20">
                <AlertTriangle className="h-6 w-6 text-white" />
              </div>
              <div>
                <h2 className="text-base font-extrabold leading-snug">
                  તાત્કાલિક ધ્યાન આપો!
                </h2>
                <p className="mt-0.5 text-sm font-bold text-red-100">
                  {expiringCount > 0 ? `${expiringCount} બેચ એક્સપાયર નજીક` : ''}
                  {expiringCount > 0 && outOfStockCount > 0 ? ' • ' : ''}
                  {outOfStockCount > 0 ? `${outOfStockCount} વસ્તુ સ્ટોક ખાલી` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('/purchase')}
              className="shrink-0 rounded-xl bg-white px-3 py-2 text-xs font-extrabold text-red-700 shadow active:scale-95"
            >
              માલ જુઓ
            </button>
          </div>

          {previewItems.length > 0 && (
            <ul className="mt-3 space-y-1 rounded-2xl bg-red-700/70 px-3 py-2 text-xs font-bold text-white">
              {previewItems.map((item) => (
                <li key={item.key} className="truncate">
                  • {item.label}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Today's Quick Snapshot */}
      <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-500">
            <IndianRupee className="h-3.5 w-3.5 text-emerald-600" />
            આજનો હિસાબ
          </span>
          <button
            type="button"
            onClick={() => {
              loadDashboard();
              onRefreshShopData?.();
            }}
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-slate-500 hover:bg-slate-100"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            તાજું કરો
          </button>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-slate-50 p-2.5">
            <div className="text-xs font-bold text-slate-500">આજનું વેચાણ</div>
            <div className="mt-0.5 text-lg font-extrabold text-slate-900">
              {formatINR(summary?.today?.revenue || 0)}
            </div>
          </div>
          <div className="rounded-2xl bg-emerald-50 p-2.5">
            <div className="text-xs font-bold text-emerald-700">આજનો નફો</div>
            <div className="mt-0.5 text-lg font-extrabold text-emerald-800">
              {formatINR(summary?.today?.profit || 0)}
            </div>
          </div>
          <div className="rounded-2xl bg-amber-50 p-2.5">
            <div className="text-xs font-bold text-amber-800">આજના બિલ</div>
            <div className="mt-0.5 text-lg font-extrabold text-amber-900">
              {summary?.today?.bill_count || 0}
            </div>
          </div>
        </div>
      </div>

      {/* 4 Large Color-Coded Home Cards */}
      <div className="grid grid-cols-2 gap-3.5">
        {/* 1. Green: Quick Sell */}
        <button
          id="home-card-sell"
          type="button"
          onClick={() => navigate('/sell')}
          className="flex min-h-[154px] flex-col justify-between rounded-3xl border-2 border-emerald-700 bg-emerald-600 p-4 text-left text-white shadow-lg transition hover:bg-emerald-700 active:scale-[0.98]"
        >
          <div className="flex items-center justify-between">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20 text-2xl">
              <ShoppingBag className="h-7 w-7 text-white" />
            </span>
            <span className="rounded-full bg-emerald-950/30 px-2.5 py-1 text-xs font-extrabold">
              🟢 બિલિંગ
            </span>
          </div>
          <div className="mt-3">
            <div className="text-xl font-extrabold leading-tight">વેચો</div>
            <div className="mt-0.5 text-xs font-bold text-emerald-100">
              Quick Sell • બિલ બનાવો
            </div>
          </div>
        </button>

        {/* 2. Blue: Add Stock / Purchase */}
        <button
          id="home-card-purchase"
          type="button"
          onClick={() => navigate('/purchase')}
          className="flex min-h-[154px] flex-col justify-between rounded-3xl border-2 border-blue-700 bg-blue-600 p-4 text-left text-white shadow-lg transition hover:bg-blue-700 active:scale-[0.98]"
        >
          <div className="flex items-center justify-between">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20 text-2xl">
              <PackagePlus className="h-7 w-7 text-white" />
            </span>
            <span className="rounded-full bg-blue-950/30 px-2.5 py-1 text-xs font-extrabold">
              🔵 ખરીદી
            </span>
          </div>
          <div className="mt-3">
            <div className="text-xl font-extrabold leading-tight">માલ નાખો</div>
            <div className="mt-0.5 text-xs font-bold text-blue-100">
              નવો સ્ટોક અને એક્સપાયરી
            </div>
          </div>
        </button>

        {/* 3. Purple: N-Days Prediction */}
        <button
          id="home-card-predict"
          type="button"
          onClick={() => navigate('/predict')}
          className="flex min-h-[154px] flex-col justify-between rounded-3xl border-2 border-purple-700 bg-purple-600 p-4 text-left text-white shadow-lg transition hover:bg-purple-700 active:scale-[0.98]"
        >
          <div className="flex items-center justify-between">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20 text-2xl">
              <TrendingUp className="h-7 w-7 text-white" />
            </span>
            <span className="rounded-full bg-purple-950/30 px-2.5 py-1 text-xs font-extrabold">
              🟣 AI અંદાજ
            </span>
          </div>
          <div className="mt-3">
            <div className="text-xl font-extrabold leading-tight">આગળનો અંદાજ</div>
            <div className="mt-0.5 text-xs font-bold text-purple-100">
              1–1095 દિવસની માંગ
            </div>
          </div>
        </button>

        {/* 4. Yellow: Munimji Assistant */}
        <button
          id="home-card-munimji"
          type="button"
          onClick={onOpenMunimji}
          className="flex min-h-[154px] flex-col justify-between rounded-3xl border-2 border-amber-500 bg-amber-400 p-4 text-left text-slate-950 shadow-lg transition hover:bg-amber-300 active:scale-[0.98]"
        >
          <div className="flex items-center justify-between">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-950 text-amber-400">
              <Bot className="h-7 w-7" />
            </span>
            <span className="rounded-full bg-slate-950/15 px-2.5 py-1 text-xs font-extrabold text-slate-950">
              🟡 સહાયક
            </span>
          </div>
          <div className="mt-3">
            <div className="text-xl font-extrabold leading-tight">મુનીમજી</div>
            <div className="mt-0.5 text-xs font-bold text-slate-800">
              નફો, એક્સપાયરી, ઓર્ડર પૂછો
            </div>
          </div>
        </button>
      </div>

      {/* Suppliers Khata Shortcut */}
      <button
        type="button"
        onClick={() => navigate('/suppliers')}
        className="flex min-h-[68px] w-full items-center justify-between rounded-3xl border-2 border-slate-300 bg-white px-5 py-4 text-left shadow-sm transition hover:border-slate-400 active:scale-[0.99]"
      >
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-900 text-amber-400">
            <Users className="h-6 w-6" />
          </div>
          <div>
            <div className="text-base font-extrabold text-slate-900">
              વેપારી ખાતા અને બાકી હિસાબ
            </div>
            <div className="text-xs font-semibold text-slate-500">
              Supplier Khata • ઉધાર ચૂકવણી અને WhatsApp ઓર્ડર
            </div>
          </div>
        </div>
        <ArrowRight className="h-5 w-5 text-slate-500" />
      </button>
    </div>
  );
}
