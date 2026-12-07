import apiClient from './client';

export async function fetchShopProfiles() {
  const { data } = await apiClient.get('shop/profiles/');
  return data;
}

export async function fetchMasterCatalog(params = {}) {
  const { data } = await apiClient.get('shop/catalog/', { params });
  return data;
}

export async function fetchProducts(shopId, params = {}) {
  const { data } = await apiClient.get('shop/products/', {
    params: { shop: shopId, ...params },
  });
  return data;
}

export async function createShopProduct(payload) {
  const { data } = await apiClient.post('shop/products/', payload);
  return data;
}

export async function fetchInventoryAlerts(shopId, days = 5) {
  const { data } = await apiClient.get('shop/inventory/alerts/', {
    params: { shop: shopId, days },
  });
  return data;
}

export async function fetchSuppliers(shopId, params = {}) {
  const { data } = await apiClient.get('shop/suppliers/', {
    params: { shop: shopId, ...params },
  });
  return data;
}

export async function createSupplier(payload) {
  const { data } = await apiClient.post('shop/suppliers/', payload);
  return data;
}

export async function paySupplier(supplierId, amount) {
  const { data } = await apiClient.post(`shop/suppliers/${supplierId}/pay/`, { amount });
  return data;
}

export async function generateSupplierWhatsappOrder(supplierId, payload) {
  const { data } = await apiClient.post(
    `shop/suppliers/${supplierId}/whatsapp-order/`,
    payload,
  );
  return data;
}

export async function fetchPurchases(shopId, params = {}) {
  const { data } = await apiClient.get('billing/purchases/', {
    params: { shop: shopId, ...params },
  });
  return data;
}

export async function createPurchase(payload) {
  const { data } = await apiClient.post('billing/purchases/', payload);
  return data;
}

export async function markPurchasePaid(purchaseId) {
  const { data } = await apiClient.post(`billing/purchases/${purchaseId}/mark-paid/`);
  return data;
}

export async function fetchBills(shopId, params = {}) {
  const { data } = await apiClient.get('billing/bills/', {
    params: { shop: shopId, ...params },
  });
  return data;
}

export async function createBill(payload) {
  const { data } = await apiClient.post('billing/bills/', payload);
  return data;
}

export async function fetchBillingSummary(shopId) {
  const { data } = await apiClient.get('billing/summary/', {
    params: { shop: shopId },
  });
  return data;
}

export async function createWhatsappOrder(payload) {
  const { data } = await apiClient.post('billing/whatsapp/order/', payload);
  return data;
}

export async function predictProductDemand(productId, days, shopId) {
  const { data } = await apiClient.get(`predict/${productId}/`, {
    params: { days, shop: shopId },
  });
  return data;
}

export async function askMunimji(shopId, query) {
  const { data } = await apiClient.post('munimji/', {
    shop: shopId,
    query,
  });
  return data;
}
