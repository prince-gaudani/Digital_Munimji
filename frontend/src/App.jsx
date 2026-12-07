import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { CheckCircle2, RefreshCw, WifiOff } from 'lucide-react';
import {
  createBill,
  fetchProducts,
  fetchShopProfiles,
  fetchSuppliers,
} from './api/munimjiApi';
import { extractApiError } from './api/client';
import {
  cacheShopProducts,
  cacheShopProfiles,
  cacheShopSuppliers,
  getCachedShopProducts,
  getCachedShopProfiles,
  getCachedShopSuppliers,
  getPendingBillCount,
  syncPendingBills,
} from './db/offlineDb';
import MunimjiChat from './components/MunimjiChat';
import Navbar from './components/Navbar';
import TutorialOverlay from './components/TutorialOverlay';
import AddPurchase from './pages/AddPurchase';
import Home from './pages/Home';
import Predict from './pages/Predict';
import QuickSell from './pages/QuickSell';
import Suppliers from './pages/Suppliers';

const STORAGE_SHOP_KEY = 'munimji_active_shop_id';
const TUTORIAL_SEEN_PREFIX = 'munimji_tutorial_seen_shop_';

function AppContent() {
  const navigate = useNavigate();
  const location = useLocation();

  const [shops, setShops] = useState([]);
  const [activeShopId, setActiveShopId] = useState(() => {
    const saved = localStorage.getItem(STORAGE_SHOP_KEY);
    return saved ? Number(saved) : null;
  });
  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState('');
  const [munimjiOpen, setMunimjiOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);

  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [pendingBillsCount, setPendingBillsCount] = useState(0);
  const [syncBanner, setSyncBanner] = useState('');
  const syncingRef = useRef(false);

  const activeShop =
    shops.find((s) => s.id === activeShopId) || shops[0] || null;

  const refreshPendingCount = useCallback(async (shopId = null) => {
    try {
      const count = await getPendingBillCount(shopId);
      setPendingBillsCount(count);
    } catch {
      // Ignore IndexedDB count errors
    }
  }, []);

  const loadShops = useCallback(async () => {
    setLoading(true);
    setApiError('');
    try {
      const list = await fetchShopProfiles();
      setShops(list);
      await cacheShopProfiles(list);
      if (list.length > 0) {
        const preferred =
          list.find((s) => s.id === activeShopId) || list[0];
        setActiveShopId(preferred.id);
        localStorage.setItem(STORAGE_SHOP_KEY, String(preferred.id));
      }
    } catch (err) {
      const cachedShops = await getCachedShopProfiles();
      if (cachedShops.length > 0) {
        setShops(cachedShops);
        const preferred =
          cachedShops.find((s) => s.id === activeShopId) || cachedShops[0];
        setActiveShopId(preferred.id);
        localStorage.setItem(STORAGE_SHOP_KEY, String(preferred.id));
        setApiError('');
      } else {
        setApiError(
          extractApiError(
            err,
            'Django બેકએન્ડ (http://127.0.0.1:8000/) સાથે કનેક્ટ થઈ શક્યું નથી.',
          ),
        );
      }
    } finally {
      setLoading(false);
    }
  }, [activeShopId]);

  const loadShopData = useCallback(async () => {
    if (!activeShop?.id) return;
    try {
      const [prodList, supList] = await Promise.all([
        fetchProducts(activeShop.id),
        fetchSuppliers(activeShop.id),
      ]);
      setProducts(prodList);
      setSuppliers(supList);
      setApiError('');
      await Promise.all([
        cacheShopProducts(activeShop.id, prodList),
        cacheShopSuppliers(activeShop.id, supList),
      ]);
    } catch (err) {
      const [cachedProds, cachedSups] = await Promise.all([
        getCachedShopProducts(activeShop.id),
        getCachedShopSuppliers(activeShop.id),
      ]);
      if (cachedProds.length > 0 || cachedSups.length > 0) {
        setProducts(cachedProds);
        setSuppliers(cachedSups);
        setApiError('');
      } else {
        setApiError(extractApiError(err, 'દુકાનનો ડેટા લોડ થઈ શક્યો નથી.'));
      }
    }
  }, [activeShop?.id]);

  const handleSyncPendingBills = useCallback(async () => {
    if (syncingRef.current || !navigator.onLine) return;
    const count = await getPendingBillCount();
    if (count === 0) {
      setPendingBillsCount(0);
      return;
    }

    syncingRef.current = true;
    try {
      const result = await syncPendingBills(createBill);
      await refreshPendingCount(activeShop?.id || null);

      if (result.syncedCount > 0) {
        setSyncBanner(
          `✅ ${result.syncedCount} ઓફલાઇન બિલ સર્વર પર અપલોડ થઈ ગયા!`,
        );
        await loadShopData();
        setTimeout(() => setSyncBanner(''), 5000);
      } else if (result.failedCount > 0) {
        setApiError(
          `કેટલાક ઓફલાઇન બિલ અપલોડ થઈ શક્યા નથી: ${result.errors[0]?.detail || ''}`,
        );
      }
    } finally {
      syncingRef.current = false;
    }
  }, [activeShop?.id, loadShopData, refreshPendingCount]);

  useEffect(() => {
    loadShops();
  }, [loadShops]);

  useEffect(() => {
    if (activeShop?.id) {
      loadShopData();
      refreshPendingCount(activeShop.id);
    }
  }, [activeShop?.id, loadShopData, refreshPendingCount]);

  // Listen for browser online/offline events and auto-sync Dexie pendingBills
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      handleSyncPendingBills();
    };
    const onOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    if (navigator.onLine) {
      handleSyncPendingBills();
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [handleSyncPendingBills]);

  // Automatically trigger spotlight tutorial on a new shop's first visit
  useEffect(() => {
    if (!activeShop?.id || loading) return;
    if (!activeShop.is_new_shop) return;

    const seenKey = `${TUTORIAL_SEEN_PREFIX}${activeShop.id}`;
    const alreadySeen = localStorage.getItem(seenKey) === 'true';
    if (!alreadySeen) {
      if (location.pathname !== '/') {
        navigate('/');
      }
      const timer = setTimeout(() => {
        setTutorialOpen(true);
      }, 350);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [activeShop?.id, activeShop?.is_new_shop, loading, location.pathname, navigate]);

  const handleSelectShop = (id) => {
    setActiveShopId(id);
    localStorage.setItem(STORAGE_SHOP_KEY, String(id));
  };

  const handleOfflineBillSaved = async () => {
    if (activeShop?.id) {
      const cachedProds = await getCachedShopProducts(activeShop.id);
      setProducts(cachedProds);
      await refreshPendingCount(activeShop.id);
    }
  };

  const handleStartTutorial = useCallback(() => {
    if (location.pathname !== '/') {
      navigate('/');
    }
    setTimeout(() => {
      setTutorialOpen(true);
    }, 150);
  }, [location.pathname, navigate]);

  const handleCompleteTutorial = useCallback(() => {
    if (activeShop?.id) {
      localStorage.setItem(`${TUTORIAL_SEEN_PREFIX}${activeShop.id}`, 'true');
    }
  }, [activeShop?.id]);

  return (
    <div className="min-h-screen bg-slate-100 pb-24">
      <Navbar
        shop={activeShop}
        shops={shops}
        onSelectShop={handleSelectShop}
        onOpenMunimji={() => setMunimjiOpen(true)}
      />

      <main className="mx-auto max-w-lg px-4 pt-4">
        {!isOnline && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-extrabold text-amber-950 shadow-xs">
            <span className="flex items-center gap-2">
              <WifiOff className="h-4 w-4 shrink-0 text-amber-700" />
              <span>ઓફલાઇન મોડ — બિલ લોકલ સેવ થશે</span>
            </span>
            {pendingBillsCount > 0 && (
              <span className="rounded-full bg-amber-200 px-2.5 py-0.5 text-[11px]">
                બાકી: {pendingBillsCount}
              </span>
            )}
          </div>
        )}

        {syncBanner && (
          <div
            role="status"
            className="mb-3 flex items-center gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-extrabold text-emerald-950 shadow-xs"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            <span>{syncBanner}</span>
          </div>
        )}

        {apiError && isOnline && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-red-300 bg-red-50 p-3 text-xs font-bold text-red-900">
            <span>{apiError}</span>
            <button
              type="button"
              onClick={() => {
                loadShops();
                loadShopData();
              }}
              className="flex shrink-0 items-center gap-1 rounded-xl bg-red-600 px-3 py-1.5 text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              ફરી પ્રયાસ
            </button>
          </div>
        )}

        {loading && shops.length === 0 ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm font-bold text-slate-600">
            ડિજિટલ મુનીમજી લોડ થઈ રહ્યું છે...
          </div>
        ) : (
          <Routes>
            <Route
              path="/"
              element={
                <Home
                  shop={activeShop}
                  onOpenMunimji={() => setMunimjiOpen(true)}
                  onRefreshShopData={loadShopData}
                />
              }
            />
            <Route
              path="/sell"
              element={
                <QuickSell
                  shop={activeShop}
                  products={products}
                  onRefreshProducts={loadShopData}
                  isOnline={isOnline}
                  pendingBillsCount={pendingBillsCount}
                  onOfflineBillSaved={handleOfflineBillSaved}
                  onSyncNow={handleSyncPendingBills}
                />
              }
            />
            <Route
              path="/purchase"
              element={
                <AddPurchase
                  shop={activeShop}
                  products={products}
                  suppliers={suppliers}
                  onRefreshShopData={loadShopData}
                />
              }
            />
            <Route
              path="/predict"
              element={
                <Predict
                  shop={activeShop}
                  products={products}
                  suppliers={suppliers}
                />
              }
            />
            <Route
              path="/suppliers"
              element={
                <Suppliers
                  shop={activeShop}
                  suppliers={suppliers}
                  products={products}
                  onRefreshShopData={loadShopData}
                />
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
      </main>

      <MunimjiChat
        isOpen={munimjiOpen}
        onClose={() => setMunimjiOpen(false)}
        shop={activeShop}
        onStartTutorial={handleStartTutorial}
      />

      <TutorialOverlay
        isOpen={tutorialOpen}
        onClose={() => setTutorialOpen(false)}
        onComplete={handleCompleteTutorial}
      />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  );
}
