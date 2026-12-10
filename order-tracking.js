const TRACK_STEPS = [
  { key: 'pending', label: 'Order placed', icon: 'fa-receipt' },
  { key: 'confirmed', label: 'Confirmed', icon: 'fa-circle-check' },
  { key: 'processing', label: 'Preparing', icon: 'fa-box-open' },
  { key: 'out_for_delivery', label: 'On the way', icon: 'fa-truck-fast' },
  { key: 'delivered', label: 'Delivered', icon: 'fa-house-circle-check' }
];

let orders = [];
let selectedOrderId = null;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]);
}

function normalizeStatus(value) {
  const status = String(value || 'pending').toLowerCase().replace(/\s+/g, '_');
  if (status === 'packed') return 'processing';
  if (status === 'shipped') return 'out_for_delivery';
  if (status === 'completed') return 'delivered';
  return status;
}

function statusLabel(value) {
  return String(value || 'pending').replace(/_/g, ' ');
}

function formatDate(value) {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
}

function formatMoney(value) {
  return `SAR ${Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
}

function getOrderKey(order) {
  return String(order.id || order.orderCode || '');
}

function getCurrentStep(order) {
  const key = normalizeStatus(order.status);
  const index = TRACK_STEPS.findIndex((step) => step.key === key);
  return index >= 0 ? index : 0;
}

function getOrderHistory(order) {
  const history = Array.isArray(order.trackingHistory) ? order.trackingHistory : [];
  if (history.length) return history;
  return [{ status: normalizeStatus(order.status), label: statusLabel(order.status), timestamp: order.lastUpdated || order.createdAt }];
}

function renderOrderList(list = orders) {
  const container = document.getElementById('orderList');
  document.getElementById('orderCount').textContent = `${list.length} order${list.length === 1 ? '' : 's'}`;
  if (!list.length) {
    container.innerHTML = '<div class="empty-state"><i class="fas fa-box-open"></i><p>No matching orders found.</p><small>Try another order ID or place your first order from the store.</small></div>';
    return;
  }

  container.innerHTML = list.map((order) => {
    const item = (order.items || [])[0] || {};
    const selected = getOrderKey(order) === String(selectedOrderId);
    return `<button class="order-card ${selected ? 'selected' : ''}" type="button" data-order-id="${escapeHtml(getOrderKey(order))}">
      <div class="order-card-top"><strong>${escapeHtml(order.orderCode || order.id || 'Order')}</strong><span class="status-pill ${normalizeStatus(order.status)}">${escapeHtml(statusLabel(order.status))}</span></div>
      <div class="order-date">${escapeHtml(formatDate(order.createdAt))}</div>
      <div class="order-preview">${item.image ? `<img src="${escapeHtml(item.image)}" alt="" />` : '<i class="fas fa-box"></i>'}<span>${escapeHtml(item.name || `${(order.items || []).length || 0} item(s)`)}${(order.items || []).length > 1 ? ` +${order.items.length - 1} more` : ''}</span></div>
    </button>`;
  }).join('');

  container.querySelectorAll('[data-order-id]').forEach((card) => card.addEventListener('click', () => selectOrder(card.dataset.orderId)));
}

function renderDetail(order) {
  const detail = document.getElementById('orderDetail');
  if (!order) {
    detail.innerHTML = '<div class="detail-placeholder"><div><i class="fas fa-location-dot"></i><h2>Select an order to track</h2><p>Choose an order from the list and follow every delivery update here.</p></div></div>';
    return;
  }

  const currentIndex = getCurrentStep(order);
  const progress = Math.max(20, ((currentIndex + 1) / TRACK_STEPS.length) * 100);
  const history = getOrderHistory(order);
  const items = order.items || [];
  const latitude = order.latitude || order.deliveryLatitude || '';
  const longitude = order.longitude || order.deliveryLongitude || '';
  const mapUrl = latitude && longitude ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}` : '';
  const eta = normalizeStatus(order.status) === 'delivered' ? 'Delivered successfully' : (order.estimatedDelivery || 'Delivery update will appear here');

  detail.innerHTML = `<div class="detail-order-header">
    <div><div class="detail-muted">Tracking order</div><h2>${escapeHtml(order.orderCode || order.id || 'Order')}</h2><div class="detail-muted">Placed ${escapeHtml(formatDate(order.createdAt))}</div></div>
    <div class="detail-total">${formatMoney(order.total)}<small>${escapeHtml(order.paymentMethod || 'Payment pending')}</small></div>
  </div>
  <div class="progress-track"><div class="progress-fill" style="width: ${progress}%"></div></div>
  <div class="timeline">${TRACK_STEPS.map((step, index) => `<div class="timeline-step ${index <= currentIndex ? 'active' : ''}"><i class="fas ${step.icon}"></i><div>${step.label}</div></div>`).join('')}</div>
  <div class="info-grid">
    <div class="info-box"><small>Current status</small><strong>${escapeHtml(statusLabel(order.status))}</strong></div>
    <div class="info-box"><small>Estimated delivery</small><strong>${escapeHtml(eta)}</strong></div>
    <div class="info-box"><small>Customer</small><strong>${escapeHtml(order.customerName || 'Guest customer')}<br>${escapeHtml(order.customerPhone || 'Phone unavailable')}</strong></div>
    <div class="info-box"><small>Delivery address</small><strong>${escapeHtml(order.customerAddress || 'Address not provided')}</strong></div>
  </div>
  <div class="section-label">Products in this order</div>
  <div class="detail-items">${items.length ? items.map((item) => `<div class="detail-item">${item.image ? `<img src="${escapeHtml(item.image)}" alt="" />` : '<i class="fas fa-box"></i>'}<div class="detail-item-main"><strong>${escapeHtml(item.name || 'Product')}</strong><span>Qty ${escapeHtml(item.qty || 1)} · ${formatMoney(item.price)}</span></div><strong>${formatMoney(Number(item.price || 0) * Number(item.qty || 1))}</strong></div>`).join('') : '<div class="detail-muted">Product details are not available.</div>'}</div>
  <div class="section-label">Delivery updates</div>
  <div class="history">${history.map((entry) => `<div class="history-entry"><span class="history-dot"></span><div><strong>${escapeHtml(entry.label || statusLabel(entry.status))}</strong><span>${escapeHtml(formatDate(entry.timestamp))}</span></div></div>`).join('')}</div>
  <div class="detail-actions">${mapUrl ? `<a href="${mapUrl}" target="_blank" rel="noopener"><i class="fas fa-map-location-dot"></i> Open delivery map</a>` : ''}<button class="secondary" type="button" id="refreshOrder"><i class="fas fa-rotate"></i> Refresh status</button></div>`;
  document.getElementById('refreshOrder').addEventListener('click', () => refreshSelectedOrder(true));
}

function selectOrder(orderId) {
  selectedOrderId = String(orderId);
  const selected = orders.find((order) => getOrderKey(order) === selectedOrderId);
  renderOrderList(orders);
  renderDetail(selected);
  document.getElementById('orderDetail').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function fetchOrders() {
  try {
    const response = await fetch('/api/orders', { cache: 'no-store' });
    if (!response.ok) throw new Error('Orders unavailable');
    const data = await response.json();
    if (Array.isArray(data)) return data;
  } catch (error) {
    try { return JSON.parse(localStorage.getItem('alfalak_orders') || '[]'); } catch (storageError) { return []; }
  }
  return [];
}

async function refreshSelectedOrder(showMessage = false) {
  const latest = await fetchOrders();
  if (latest.length) orders = latest;
  const selected = orders.find((order) => getOrderKey(order) === String(selectedOrderId)) || orders[0];
  if (selected) selectedOrderId = getOrderKey(selected);
  renderOrderList(orders);
  renderDetail(selected);
  if (showMessage) {
    const message = document.getElementById('trackingMessage');
    message.textContent = 'Status refreshed just now.';
    window.setTimeout(() => { message.textContent = ''; }, 2500);
  }
}

document.getElementById('searchForm').addEventListener('submit', (event) => {
  event.preventDefault();
  const query = document.getElementById('orderSearch').value.trim().toLowerCase();
  const filtered = query ? orders.filter((order) => `${order.id} ${order.orderCode || ''}`.toLowerCase().includes(query)) : orders;
  renderOrderList(filtered);
  if (filtered.length) selectOrder(getOrderKey(filtered[0]));
});

document.getElementById('clearSearch').addEventListener('click', () => {
  document.getElementById('orderSearch').value = '';
  renderOrderList(orders);
  if (orders[0]) selectOrder(getOrderKey(orders[0]));
});

(async function initTracking() {
  await refreshSelectedOrder();
  window.setInterval(() => refreshSelectedOrder(false), 30000);
})();
