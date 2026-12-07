import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  IndianRupee,
  MessageCircle,
  Phone,
  Plus,
  Users,
  X,
} from 'lucide-react';
import {
  createSupplier,
  generateSupplierWhatsappOrder,
  paySupplier,
} from '../api/munimjiApi';
import { extractApiError } from '../api/client';
import { formatINR } from '../utils/productVisuals';

export default function Suppliers({ shop, suppliers = [], products = [], onRefreshShopData }) {
  const [filterPendingOnly, setFilterPendingOnly] = useState(false);
  const [payingSupplier, setPayingSupplier] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [paying, setPaying] = useState(false);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [creating, setCreating] = useState(false);

  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const totalPending = useMemo(() => {
    return suppliers.reduce((sum, s) => sum + Number(s.pending_balance || 0), 0);
  }, [suppliers]);

  const displayedSuppliers = useMemo(() => {
    if (!filterPendingOnly) return suppliers;
    return suppliers.filter((s) => Number(s.pending_balance || 0) > 0);
  }, [suppliers, filterPendingOnly]);

  const openPayModal = (supplier) => {
    setErrorMsg('');
    setPayingSupplier(supplier);
    setPayAmount(String(supplier.pending_balance || ''));
  };

  const handlePaySubmit = async (e) => {
    e.preventDefault();
    if (!payingSupplier || paying) return;
    setErrorMsg('');
    setPaying(true);
    try {
      await paySupplier(payingSupplier.id, payAmount);
      setSuccessMsg(`${payingSupplier.name} ને ${formatINR(payAmount)} ચૂકવણી નોંધાઈ ગઈ!`);
      setPayingSupplier(null);
      setPayAmount('');
      await onRefreshShopData?.();
    } catch (err) {
      setErrorMsg(extractApiError(err, 'ચુકવણી નોંધાવી શકાઈ નહીં.'));
    } finally {
      setPaying(false);
    }
  };

  const handleAddSupplier = async (e) => {
    e.preventDefault();
    if (!shop?.id || creating) return;
    setErrorMsg('');
    setCreating(true);
    try {
      await createSupplier({
        shop: shop.id,
        name: newName.trim(),
        phone: newPhone.trim(),
        category: newCategory.trim(),
      });
      setSuccessMsg(`નવા વેપારી "${newName.trim()}" ઉમેરાઈ ગયા!`);
      setNewName('');
      setNewPhone('');
      setNewCategory('');
      setShowAddForm(false);
      await onRefreshShopData?.();
    } catch (err) {
      setErrorMsg(extractApiError(err, 'વેપારી ઉમેરી શકાયા નહીં.'));
    } finally {
      setCreating(false);
    }
  };

  const handleQuickWhatsappOrder = async (supplier) => {
    setErrorMsg('');
    const supplierProducts = products.filter(
      (p) => Number(p.default_supplier) === Number(supplier.id),
    );
    const items =
      supplierProducts.length > 0
        ? supplierProducts.slice(0, 5).map((p) => ({
            shop_product: p.id,
            quantity: p.total_stock <= 0 ? 10 : 5,
          }))
        : [{ name: 'નવો સ્ટોક ઓર્ડર', quantity: 10, unit: 'નંગ' }];

    try {
      const res = await generateSupplierWhatsappOrder(supplier.id, {
        items,
        notes: 'કૃપા કરીને આ માલ મોકલશો.',
      });
      if (res?.whatsapp_url) {
        window.open(res.whatsapp_url, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      setErrorMsg(extractApiError(err, 'WhatsApp ઓર્ડર લિંક બની શકી નહીં.'));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900">
            📒 વેપારી ખાતા (Suppliers)
          </h2>
          <p className="text-xs font-bold text-slate-500">
            બાકી હિસાબ, ઉધાર ચૂકવણી અને WhatsApp ઓર્ડર
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddForm(true)}
          className="flex min-h-[44px] items-center gap-1 rounded-2xl bg-slate-900 px-3.5 py-2 text-xs font-extrabold text-amber-400 shadow active:scale-95"
        >
          <Plus className="h-4 w-4" />
          <span>નવો વેપારી</span>
        </button>
      </div>

      {/* Total Pending Khata Card */}
      <div className="flex items-center justify-between rounded-3xl border-2 border-amber-300 bg-amber-50 p-4 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400 text-slate-950">
            <Users className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs font-extrabold text-amber-900">
              કુલ વેપારી બાકી હિસાબ
            </div>
            <div className="text-2xl font-extrabold text-slate-950">
              {formatINR(totalPending)}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setFilterPendingOnly((prev) => !prev)}
          className={`rounded-full px-3.5 py-2 text-xs font-extrabold transition ${
            filterPendingOnly
              ? 'bg-red-600 text-white'
              : 'border border-amber-400 bg-white text-amber-950'
          }`}
        >
          {filterPendingOnly ? 'માત્ર બાકી' : 'બધા જુઓ'}
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-red-300 bg-red-50 p-3 text-sm font-bold text-red-800">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 p-3 text-sm font-extrabold text-emerald-900">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Supplier Cards */}
      {displayedSuppliers.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm font-bold text-slate-500">
          કોઈ વેપારી મળ્યા નથી.
        </div>
      ) : (
        <div className="space-y-3">
          {displayedSuppliers.map((sup) => {
            const hasPending = Number(sup.pending_balance || 0) > 0;
            return (
              <div
                key={sup.id}
                className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900">
                      {sup.name}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-bold text-slate-500">
                      {sup.category && (
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-700">
                          {sup.category}
                        </span>
                      )}
                      {sup.phone && (
                        <span className="flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5" />
                          {sup.phone}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-[11px] font-bold text-slate-500">
                      બાકી હિસાબ
                    </div>
                    <div
                      className={`text-xl font-extrabold ${
                        hasPending ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {formatINR(sup.pending_balance)}
                    </div>
                  </div>
                </div>

                <div className="mt-3.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!hasPending}
                    onClick={() => openPayModal(sup)}
                    className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl bg-slate-900 px-3 text-sm font-extrabold text-white active:scale-95 disabled:bg-slate-200 disabled:text-slate-400"
                  >
                    <IndianRupee className="h-4 w-4" />
                    <span>પૈસા ચૂકવ્યા</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickWhatsappOrder(sup)}
                    className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl bg-[#25D366] px-3 text-sm font-extrabold text-slate-950 active:scale-95"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>WhatsApp ઓર્ડર</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pay Supplier Modal */}
      {payingSupplier && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">
                ચુકવણી નોંધો
              </h3>
              <button
                type="button"
                onClick={() => setPayingSupplier(null)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mb-3 text-sm font-bold text-slate-600">
              {payingSupplier.name} • બાકી:{' '}
              <span className="text-red-600">
                {formatINR(payingSupplier.pending_balance)}
              </span>
            </p>
            <form onSubmit={handlePaySubmit} className="space-y-3">
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                max={payingSupplier.pending_balance}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="min-h-[52px] w-full rounded-2xl border-2 border-emerald-500 px-4 text-center text-2xl font-extrabold text-slate-900"
              />
              <button
                type="submit"
                disabled={paying}
                className="min-h-[50px] w-full rounded-2xl bg-emerald-600 text-base font-extrabold text-white"
              >
                {paying ? 'નોંધાઈ રહ્યું છે...' : 'ચુકવણી સેવ કરો'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Add Supplier Modal */}
      {showAddForm && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">
                નવો વેપારી ઉમેરો
              </h3>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleAddSupplier} className="space-y-3">
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="વેપારીનું નામ (દા.ત. અમૂલ ડેરી)"
                className="min-h-[48px] w-full rounded-2xl border border-slate-300 px-3 text-sm font-bold"
              />
              <input
                type="tel"
                inputMode="numeric"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="WhatsApp / ફોન નંબર"
                className="min-h-[48px] w-full rounded-2xl border border-slate-300 px-3 text-sm font-bold"
              />
              <input
                type="text"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="કેટેગરી (દા.ત. Dairy, Snacks)"
                className="min-h-[48px] w-full rounded-2xl border border-slate-300 px-3 text-sm font-bold"
              />
              <button
                type="submit"
                disabled={creating}
                className="min-h-[50px] w-full rounded-2xl bg-slate-900 text-base font-extrabold text-amber-400"
              >
                {creating ? 'ઉમેરાય છે...' : 'વેપારી સેવ કરો'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
