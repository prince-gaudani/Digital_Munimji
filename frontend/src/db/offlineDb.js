import Dexie from 'dexie';

export const offlineDb = new Dexie('DigitalMunimjiDB');

offlineDb.version(1).stores({
  shopProfiles: 'id, shop_name',
  products: 'id, shop, simple_code, barcode',
  suppliers: 'id, shop',
  pendingBills: '++localId, shop, createdAt',
});

export async function cacheShopProfiles(shops = []) {
  if (!Array.isArray(shops) || shops.length === 0) return;
  await offlineDb.shopProfiles.bulkPut(shops);
}

export async function getCachedShopProfiles() {
  return offlineDb.shopProfiles.toArray();
}

export async function cacheShopProducts(shopId, products = []) {
  if (!shopId || !Array.isArray(products)) return;
  await offlineDb.transaction('rw', offlineDb.products, async () => {
    await offlineDb.products.where('shop').equals(shopId).delete();
    if (products.length > 0) {
      await offlineDb.products.bulkPut(
        products.map((p) => ({ ...p, shop: p.shop ?? shopId })),
      );
    }
  });
}

export async function getCachedShopProducts(shopId) {
  if (!shopId) return [];
  const list = await offlineDb.products.where('shop').equals(shopId).toArray();
  return list.sort((a, b) => (a.simple_code ?? 0) - (b.simple_code ?? 0));
}

export async function cacheShopSuppliers(shopId, suppliers = []) {
  if (!shopId || !Array.isArray(suppliers)) return;
  await offlineDb.transaction('rw', offlineDb.suppliers, async () => {
    await offlineDb.suppliers.where('shop').equals(shopId).delete();
    if (suppliers.length > 0) {
      await offlineDb.suppliers.bulkPut(
        suppliers.map((s) => ({ ...s, shop: s.shop ?? shopId })),
      );
    }
  });
}

export async function getCachedShopSuppliers(shopId) {
  if (!shopId) return [];
  return offlineDb.suppliers.where('shop').equals(shopId).toArray();
}

export function buildOfflineWhatsappMessage({
  shopName,
  billNumber,
  itemsSnapshot,
  totalAmount,
  paymentMode,
}) {
  const lines = [
    `*${shopName || 'ડિજિટલ મુનીમજી'}*`,
    `બિલ #${billNumber} (ઓફલાઇન બિલ)`,
    `ચુકવણી: ${paymentMode}`,
    '------------------------',
    ...itemsSnapshot.map(
      (item) =>
        `#${item.simple_code} ${item.product_name} × ${item.quantity} = ₹${Number(
          item.line_total,
        ).toFixed(2)}`,
    ),
    '------------------------',
    `*કુલ રકમ: ₹${Number(totalAmount).toFixed(2)}*`,
    'આભાર! ફરી પધારશો.',
  ];
  return lines.join('\n');
}

export async function decrementCachedStockForBill(items = []) {
  if (!Array.isArray(items) || items.length === 0) return;
  await offlineDb.transaction('rw', offlineDb.products, async () => {
    for (const item of items) {
      const existing = await offlineDb.products.get(item.shop_product);
      if (existing) {
        const nextStock = Math.max(0, Number(existing.total_stock || 0) - Number(item.quantity || 0));
        await offlineDb.products.update(existing.id, { total_stock: nextStock });
      }
    }
  });
}

export async function queueOfflineBill({
  payload,
  itemsSnapshot = [],
  totalAmount = 0,
  totalProfit = 0,
  shopName = '',
}) {
  const createdAt = new Date().toISOString();
  const localId = await offlineDb.pendingBills.add({
    shop: payload.shop,
    payload,
    itemsSnapshot,
    totalAmount,
    totalProfit,
    createdAt,
    lastError: '',
  });

  await decrementCachedStockForBill(payload.items);

  const billNumber = `OFF-${localId}`;
  const message = buildOfflineWhatsappMessage({
    shopName,
    billNumber,
    itemsSnapshot,
    totalAmount,
    paymentMode: payload.payment_mode,
  });

  const phoneDigits = String(payload.customer_phone || '').replace(/\D/g, '');
  const waTarget = phoneDigits.length === 10 ? `91${phoneDigits}` : phoneDigits;
  const whatsappUrl = waTarget
    ? `https://wa.me/${waTarget}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`;

  return {
    id: `offline-${localId}`,
    localId,
    isOffline: true,
    bill_number: billNumber,
    payment_mode: payload.payment_mode,
    total_amount: totalAmount,
    total_profit: totalProfit,
    items: itemsSnapshot,
    created_at: createdAt,
    whatsapp_receipt: {
      message,
      whatsapp_url: whatsappUrl,
    },
  };
}

export async function getPendingBills(shopId = null) {
  if (shopId) {
    return offlineDb.pendingBills.where('shop').equals(shopId).toArray();
  }
  return offlineDb.pendingBills.orderBy('localId').toArray();
}

export async function getPendingBillCount(shopId = null) {
  if (shopId) {
    return offlineDb.pendingBills.where('shop').equals(shopId).count();
  }
  return offlineDb.pendingBills.count();
}

/**
 * Sync all queued offline bills in FIFO order to Django backend (POST /api/billing/bills/).
 */
export async function syncPendingBills(createBillFn) {
  const queue = await offlineDb.pendingBills.orderBy('localId').toArray();
  if (queue.length === 0) {
    return { syncedCount: 0, failedCount: 0, errors: [] };
  }

  let syncedCount = 0;
  let failedCount = 0;
  const errors = [];

  for (const entry of queue) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      break;
    }

    try {
      await createBillFn(entry.payload);
      await offlineDb.pendingBills.delete(entry.localId);
      syncedCount += 1;
    } catch (err) {
      const isNetworkIssue = !err?.response;
      if (isNetworkIssue) {
        // Connection dropped mid-sync; stop and retry when back online
        break;
      }
      // Server returned 4xx/5xx validation error; keep record with error note
      failedCount += 1;
      const detail =
        err?.response?.data?.detail ||
        JSON.stringify(err?.response?.data || err?.message || 'Sync failed');
      errors.push({ localId: entry.localId, detail });
      await offlineDb.pendingBills.update(entry.localId, { lastError: detail });
    }
  }

  return { syncedCount, failedCount, errors };
}
