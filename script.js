// =============================================
// ALFALAK ESY BUY - MAIN APPLICATION SCRIPT
// =============================================

// ---- STATE ----
let cart = JSON.parse(localStorage.getItem('alfalak_cart') || '[]');
let wishlist = JSON.parse(localStorage.getItem('alfalak_wishlist') || '[]');
let currentCategory = 'all';
let currentBrand = 'all';
let currentSort = 'default';
let maxPrice = 10000;
let minRating = 0;
let inStockOnly = false;
let discountOnly = false;
let currentSlide = 0;
let displayedCount = 12;
let slideInterval;
let flashTimerInterval;
let countdownInterval;
let isDark = localStorage.getItem('alfalak_dark') === 'true';
let currentLanguage = localStorage.getItem('alfalak_lang') || 'en';
let flashSaleMode = false;
let selectedPaymentMethod = 'Cash on Delivery';
let selectedProductOptions = {};

function getProductOptions(product) {
  if (product && Array.isArray(product.options) && product.options.length) {
    return product.options;
  }

  if (!product) return [];

  const category = product.category || 'general';
  const defaultOptions = {
    electronics: [
      { label: 'Variant', values: ['Standard', 'Pro', 'Premium'] },
      { label: 'Warranty', values: ['1 Year', '2 Years', 'Extended Care'] }
    ],
    groceries: [
      { label: 'Pack', values: ['Small Pack', 'Family Pack', 'Premium Pack'] },
      { label: 'Freshness', values: ['Fresh', 'Organic', 'Extra Fresh'] }
    ],
    fashion: [
      { label: 'Size', values: ['S', 'M', 'L', 'XL'] },
      { label: 'Color', values: ['Black', 'White', 'Navy'] }
    ],
    beauty: [
      { label: 'Type', values: ['Standard', 'Travel Size', 'Gift Set'] },
      { label: 'Scent', values: ['Classic', 'Floral', 'Fresh'] }
    ],
    home: [
      { label: 'Finish', values: ['Standard', 'Classic', 'Premium'] },
      { label: 'Bundle', values: ['Single', '2-Pack', 'Family Bundle'] }
    ]
  };

  return defaultOptions[category] || [
    { label: 'Variant', values: ['Standard', 'Premium', 'Gift Edition'] }
  ];
}

function getDefaultProductOptions(product) {
  const groups = getProductOptions(product);
  return groups.reduce((acc, group, index) => {
    const key = group.label || `Option ${index + 1}`;
    const values = Array.isArray(group.values) ? group.values : [];
    acc[key] = values[0] || '';
    return acc;
  }, {});
}

function resolveSelectedOptions(product, selectedOptions = {}) {
  const groups = getProductOptions(product);
  const defaults = getDefaultProductOptions(product);
  const merged = { ...defaults, ...(selectedOptions || {}) };

  return groups.reduce((acc, group, index) => {
    const key = group.label || `Option ${index + 1}`;
    const values = Array.isArray(group.values) ? group.values : [];
    const chosen = merged[key];
    acc[key] = values.includes(chosen) ? chosen : (values[0] || '');
    return acc;
  }, {});
}

function buildCartItemKey(product, selectedOptions) {
  const optionSummary = resolveSelectedOptions(product, selectedOptions);
  const key = Object.entries(optionSummary)
    .filter(([, value]) => value)
    .map(([label, value]) => `${label}:${value}`)
    .join('|');
  return `${product.id}:${key}`;
}

function formatSelectedOptionsSummary(selectedOptions) {
  if (!selectedOptions || typeof selectedOptions !== 'object') return '';
  const entries = Object.entries(selectedOptions).filter(([, value]) => value);
  if (!entries.length) return '';
  return entries.map(([label, value]) => `${label}: ${value}`).join(', ');
}

function setPaymentMethod(event) {
  selectedPaymentMethod = event.target.value;
  updateSelectedPaymentLabel();
  updatePaymentOptionActiveState();
}

function updateSelectedPaymentLabel() {
  const paymentLabel = document.getElementById('selectedPaymentLabel');
  if (paymentLabel) paymentLabel.textContent = selectedPaymentMethod;
}

function updatePaymentOptionActiveState() {
  document.querySelectorAll('.payment-option').forEach((option) => {
    const input = option.querySelector('input');
    if (input && input.checked) {
      option.classList.add('active');
    } else {
      option.classList.remove('active');
    }
  });
}

function getStoredOrderDetails() {
  try {
    return JSON.parse(localStorage.getItem('alfalak_order_details') || 'null');
  } catch (error) {
    return null;
  }
}

function populateOrderDetailsForm() {
  const saved = getStoredOrderDetails() || JSON.parse(localStorage.getItem('alfalak_default_address') || 'null');
  const nameField = document.getElementById('orderCustomerName');
  const phoneField = document.getElementById('orderCustomerPhone');
  const addressField = document.getElementById('orderDeliveryAddress');
  const saveDefaultCheckbox = document.getElementById('savePaymentAsDefault');
  const locationStatus = document.getElementById('locationStatus');
  const mapLink = document.getElementById('locationMapLink');
  const latInput = document.getElementById('orderLatitude');
  const lngInput = document.getElementById('orderLongitude');

  if (!saved) {
    if (locationStatus) locationStatus.textContent = 'Tap to auto-fill current address.';
    if (mapLink) {
      mapLink.href = '#';
      mapLink.classList.add('hidden');
      mapLink.textContent = '';
    }
    selectPaymentMethodOption(selectedPaymentMethod);
    updateSelectedPaymentLabel();
    updatePaymentOptionActiveState();
    return;
  }

  if (nameField) nameField.value = saved.name || '';
  if (phoneField) phoneField.value = saved.phone || '';
  if (addressField) addressField.value = saved.address || '';
  if (saveDefaultCheckbox) saveDefaultCheckbox.checked = Boolean(saved.saveAsDefault);
  if (latInput) latInput.value = saved.latitude || '';
  if (lngInput) lngInput.value = saved.longitude || '';

  const paymentValue = saved.paymentMethod || selectedPaymentMethod;
  selectPaymentMethodOption(paymentValue);
  selectedPaymentMethod = paymentValue;

  if (saved.latitude && saved.longitude) {
    const mapUrl = `https://www.google.com/maps/search/?api=1&query=${saved.latitude},${saved.longitude}`;
    if (locationStatus) locationStatus.textContent = 'Current location saved. You can open the map link below.';
    if (mapLink) {
      mapLink.href = mapUrl;
      mapLink.classList.remove('hidden');
      mapLink.textContent = 'Open current location on map';
    }
  } else {
    if (locationStatus) locationStatus.textContent = 'Tap to auto-fill current address.';
    if (mapLink) {
      mapLink.href = '#';
      mapLink.classList.add('hidden');
      mapLink.textContent = '';
    }
  }

  updateSelectedPaymentLabel();
  updatePaymentOptionActiveState();
}

let mapPicker;
let mapPickerMarker;
let mapPickerSelectedLocation = { lat: 24.7136, lng: 46.6753 };
let mapPickerAddress = '';

function useCurrentLocation() {
  const locationStatus = document.getElementById('locationStatus');
  const mapLink = document.getElementById('locationMapLink');
  const addressField = document.getElementById('orderDeliveryAddress');
  const latInput = document.getElementById('orderLatitude');
  const lngInput = document.getElementById('orderLongitude');

  if (!navigator.geolocation) {
    showToast('Geolocation is not supported by your browser.', 'warning');
    return;
  }

  if (locationStatus) locationStatus.textContent = 'Finding your current location…';

  navigator.geolocation.getCurrentPosition(
    (position) => {
      const { latitude, longitude } = position.coords;
      if (latInput) latInput.value = latitude;
      if (lngInput) lngInput.value = longitude;
      if (addressField) {
        addressField.value = `Current location: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
      }
      if (locationStatus) locationStatus.textContent = 'Current location captured. Confirm or edit the delivery address.';
      if (mapLink) {
        mapLink.href = `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
        mapLink.classList.remove('hidden');
        mapLink.textContent = 'Open current location on map';
      }
      showToast('📍 Current location loaded successfully.', 'success');
    },
    (error) => {
      if (locationStatus) locationStatus.textContent = 'Unable to access location. Please allow location permissions.';
      showToast('Unable to load location. Please allow location access and try again.', 'warning');
      console.error('Geolocation error:', error);
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
  );
}

function chooseLocationOnMap() {
  const modal = document.getElementById('mapPickerModal');
  if (!modal) return;
  modal.classList.add('active');
  initMapPicker();

  const latInput = document.getElementById('orderLatitude');
  const lngInput = document.getElementById('orderLongitude');
  if (!latInput?.value || !lngInput?.value) centerMapOnCurrentLocation();
}

function centerMapOnCurrentLocation() {
  const locationStatus = document.getElementById('mapLocationStatus');
  if (!navigator.geolocation) {
    if (locationStatus) locationStatus.textContent = 'Location is not supported. Click the map to choose a delivery point.';
    showToast('Geolocation is not supported by this browser.', 'warning');
    return;
  }

  if (locationStatus) locationStatus.textContent = 'Finding your current location...';
  navigator.geolocation.getCurrentPosition(
    (position) => {
      const { latitude, longitude } = position.coords;
      mapPickerSelectedLocation = { lat: latitude, lng: longitude };
      if (mapPicker) {
        mapPicker.setView(mapPickerSelectedLocation, 16);
        mapPickerMarker.setLatLng(mapPickerSelectedLocation);
      }
      updatePickerLocation(latitude, longitude);
      showToast('📍 Current location shown on the map. Confirm the pin to continue.', 'success');
    },
    () => {
      if (locationStatus) locationStatus.textContent = 'Allow location permission or click the map to choose manually.';
      showToast('Please allow location access or choose a point manually on the map.', 'warning');
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
  );
}

function initMapPicker() {
  const modal = document.getElementById('mapPickerModal');
  const addressField = document.getElementById('orderDeliveryAddress');
  const latInput = document.getElementById('orderLatitude');
  const lngInput = document.getElementById('orderLongitude');
  const selectedLat = parseFloat(latInput?.value) || null;
  const selectedLng = parseFloat(lngInput?.value) || null;

  if (selectedLat && selectedLng) {
    mapPickerSelectedLocation = { lat: selectedLat, lng: selectedLng };
  } else if (addressField?.value.trim()) {
    mapPickerSelectedLocation = mapPickerSelectedLocation;
  }

  if (!mapPicker) {
    mapPicker = L.map('mapPicker', { zoomControl: true });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap contributors'
    }).addTo(mapPicker);

    mapPickerMarker = L.marker(mapPickerSelectedLocation, { draggable: true }).addTo(mapPicker);
    mapPickerMarker.on('dragend', () => {
      const latlng = mapPickerMarker.getLatLng();
      updatePickerLocation(latlng.lat, latlng.lng);
    });
    mapPicker.on('click', (event) => {
      mapPickerMarker.setLatLng(event.latlng);
      updatePickerLocation(event.latlng.lat, event.latlng.lng);
    });
  }

  mapPicker.setView(mapPickerSelectedLocation, 13);
  mapPickerMarker.setLatLng(mapPickerSelectedLocation);
  updatePickerLocation(mapPickerSelectedLocation.lat, mapPickerSelectedLocation.lng);
}

function updatePickerLocation(lat, lng) {
  const addressPreview = document.getElementById('mapAddressPreview');
  const locationStatus = document.getElementById('mapLocationStatus');
  mapPickerSelectedLocation = { lat, lng };
  mapPickerAddress = `Lat: ${lat.toFixed(5)}, Lng: ${lng.toFixed(5)}`;

  if (addressPreview) addressPreview.textContent = 'Fetching address...';
  if (locationStatus) locationStatus.textContent = 'Updating selected address…';

  fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`)
    .then((response) => response.json())
    .then((data) => {
      if (data && data.display_name) {
        mapPickerAddress = data.display_name;
        if (addressPreview) addressPreview.textContent = data.display_name;
        if (locationStatus) locationStatus.textContent = 'Drag the marker or click another spot to change the address.';
      } else {
        if (addressPreview) addressPreview.textContent = mapPickerAddress;
        if (locationStatus) locationStatus.textContent = 'Address not found. Use the coordinates or choose a nearby point.';
      }
    })
    .catch((error) => {
      if (addressPreview) addressPreview.textContent = mapPickerAddress;
      if (locationStatus) locationStatus.textContent = 'Unable to load address. Retry or choose a new spot.';
      console.error('Reverse geocode error:', error);
    });
}

function confirmMapLocation() {
  const modal = document.getElementById('mapPickerModal');
  const addressField = document.getElementById('orderDeliveryAddress');
  const latInput = document.getElementById('orderLatitude');
  const lngInput = document.getElementById('orderLongitude');
  const locationStatus = document.getElementById('locationStatus');
  const mapLink = document.getElementById('locationMapLink');

  if (!addressField || !latInput || !lngInput) return;

  addressField.value = mapPickerAddress || `Lat: ${mapPickerSelectedLocation.lat.toFixed(5)}, Lng: ${mapPickerSelectedLocation.lng.toFixed(5)}`;
  latInput.value = mapPickerSelectedLocation.lat;
  lngInput.value = mapPickerSelectedLocation.lng;

  if (locationStatus) locationStatus.textContent = 'Delivery address updated from map selection.';
  if (mapLink) {
    mapLink.href = `https://www.google.com/maps/search/?api=1&query=${mapPickerSelectedLocation.lat},${mapPickerSelectedLocation.lng}`;
    mapLink.classList.remove('hidden');
    mapLink.textContent = 'Open selected location on map';
  }

  if (modal) modal.classList.remove('active');
  showToast('📍 Delivery address set from selected map location.', 'success');
}

function closeMapPicker(event) {
  if (!event || event.target.id === 'mapPickerModal') {
    const modal = document.getElementById('mapPickerModal');
    if (modal) modal.classList.remove('active');
  }
}

function selectPaymentMethodOption(paymentMethod) {
  document.querySelectorAll('input[name="paymentMethod"], input[name="orderPaymentMethod"]').forEach((input) => {
    if (input.value === paymentMethod) {
      input.checked = true;
    }
  });
}

function showOrderDetailsModal() {
  populateOrderDetailsForm();
  document.getElementById('orderDetailsModal').classList.add('active');
}

function closeOrderDetailsModal(event) {
  if (!event || event.target.id === 'orderDetailsModal') {
    document.getElementById('orderDetailsModal').classList.remove('active');
  }
}

function saveOrderDetailsAndPayment(event) {
  event.preventDefault();

  const name = document.getElementById('orderCustomerName').value.trim();
  const phone = document.getElementById('orderCustomerPhone').value.trim();
  const address = document.getElementById('orderDeliveryAddress').value.trim();
  const paymentMethod = document.querySelector('input[name="orderPaymentMethod"]:checked')?.value || 'Cash on Delivery';
  const saveAsDefault = document.getElementById('savePaymentAsDefault').checked;
  const latitude = document.getElementById('orderLatitude')?.value || '';
  const longitude = document.getElementById('orderLongitude')?.value || '';

  if (!name || !phone || !address) {
    showToast('Please complete your order details before saving.', 'warning');
    return;
  }

  if (!latitude || !longitude) {
    const locationStatus = document.getElementById('locationStatus');
    if (locationStatus) locationStatus.textContent = 'Choose your delivery location on the map before saving.';
    showToast('📍 Please choose your delivery location on the map first.', 'warning');
    chooseLocationOnMap();
    return;
  }

  const payload = {
    name,
    phone,
    address,
    paymentMethod,
    saveAsDefault,
    latitude,
    longitude,
    savedAt: new Date().toISOString()
  };
  localStorage.setItem('alfalak_order_details', JSON.stringify(payload));

  const allSavedAddresses = JSON.parse(localStorage.getItem('alfalak_saved_addresses') || '[]');
  const normalizedAddress = {
    id: `addr-${Date.now()}`,
    name,
    phone,
    address,
    latitude,
    longitude,
    saveAsDefault,
    savedAt: new Date().toISOString()
  };

  const existingAddressIndex = allSavedAddresses.findIndex((entry) => {
    return String(entry.address || '').toLowerCase() === String(address).toLowerCase() && String(entry.phone || '') === String(phone);
  });

  if (existingAddressIndex >= 0) {
    allSavedAddresses[existingAddressIndex] = { ...allSavedAddresses[existingAddressIndex], ...normalizedAddress };
  } else {
    allSavedAddresses.unshift(normalizedAddress);
  }

  localStorage.setItem('alfalak_saved_addresses', JSON.stringify(allSavedAddresses.slice(0, 12)));

  if (saveAsDefault) {
    localStorage.setItem('alfalak_default_payment_method', paymentMethod);
    localStorage.setItem('alfalak_default_address', JSON.stringify(normalizedAddress));
  }

  selectedPaymentMethod = paymentMethod;
  selectPaymentMethodOption(paymentMethod);
  updateSelectedPaymentLabel();
  updatePaymentOptionActiveState();
  document.getElementById('orderDetailsModal').classList.remove('active');
  showToast('✅ Order details and payment method saved.', 'success');
}

// ---- INIT ----
window.addEventListener('DOMContentLoaded', () => {
  applyTheme();
  applyLanguage(false);
  const defaultPayment = localStorage.getItem('alfalak_default_payment_method');
  if (defaultPayment) {
    selectedPaymentMethod = defaultPayment;
    selectPaymentMethodOption(defaultPayment);
  }
  
  // Hide loader
  setTimeout(() => {
    document.getElementById('loader').classList.add('hidden');
    animateEntrance();
  }, 2000);

  renderFlashSale();
  renderTrending();
  renderAllProducts();
  updateCounts();
  startSlider();
  startFlashTimer();
  startCountdown();
  setupScrollEffects();
  updateCartDisplay();
  updateWishlistDisplay();
  updateSelectedPaymentLabel();
  updatePaymentOptionActiveState();
  populateOrderDetailsForm();
  initAuth();
  initMembership();
});

// ---- THEME ----
function toggleDark() {
  isDark = !isDark;
  localStorage.setItem('alfalak_dark', isDark);
  applyTheme();
}

function applyTheme() {
  document.body.classList.toggle('dark-mode', isDark);
  const btn = document.getElementById('darkToggle');
  if (btn) btn.innerHTML = isDark ? '<i class="fas fa-sun"></i>' : '<i class="fas fa-moon"></i>';
}

// ---- LANGUAGE ----
function toggleLanguageMenu() {
  const menu = document.getElementById('langMenu');
  if (menu) menu.classList.toggle('open');
}

function setLanguage(lang) {
  currentLanguage = lang;
  localStorage.setItem('alfalak_lang', lang);
  applyLanguage(true);
  const menu = document.getElementById('langMenu');
  if (menu) menu.classList.remove('open');
}

function applyLanguage(showNotification = false) {
  const btn = document.getElementById('langToggle');
  const label = document.getElementById('langLabel');
  const langMap = {
    en: { label: 'English', dir: 'ltr', toast: 'Language changed to English' },
    ar: { label: 'العربية', dir: 'rtl', toast: 'تم تغيير اللغة إلى العربية 🇸🇦' },
    fr: { label: 'Français', dir: 'ltr', toast: 'Langue changée en français' },
    tr: { label: 'Türkçe', dir: 'ltr', toast: 'Dil Türkçe olarak değiştirildi' },
    hi: { label: 'हिन्दी', dir: 'ltr', toast: 'भाषा हिन्दी में बदल दी गई' }
  };

  const selected = langMap[currentLanguage] || langMap.en;
  document.documentElement.setAttribute('lang', currentLanguage);
  document.documentElement.setAttribute('dir', selected.dir);
  if (btn) btn.innerHTML = `<i class="fas fa-globe"></i> <span id="langLabel">${selected.label}</span>`;
  if (label) label.textContent = selected.label;
  if (showNotification) showToast(selected.toast, 'success');
  updateTranslatedContent();
}

function updateTranslatedContent() {
  const contentMap = {
    en: {
      cartTitle: 'My Cart',
      wishlistTitle: 'My Wishlist',
      searchPlaceholder: 'Search for products, brands, categories...',
      account: 'Account',
      membership: 'Membership',
      alerts: 'Alerts',
      wishlist: 'Wishlist',
      cart: 'Cart',
      all: 'All',
      megaSale: '🔥 Mega Sale',
      heroTitle: 'Shop Smarter, Live Better',
      heroSubtitle: 'Saudi Arabia\'s #1 Premium Online Store',
      shopNow: 'Shop Now',
      flashDeals: 'Flash Deals',
      flashSaleBadge: '⚡ Flash Sale - 24hrs only',
      flashSaleTitle: 'Up to 70% OFF Everything!',
      flashSaleSubtitle: 'Limited time offers on top brands',
      grabDeals: 'Grab Deals Now!',
      expressBadge: '🚀 Express Delivery',
      expressTitle: 'Delivered in 30 Minutes!',
      expressSubtitle: 'Groceries & Daily Essentials',
      orderGroceries: 'Order Groceries',
      newsletter: 'Subscribe',
      footerText: 'Premium shopping experience with fast delivery.',
      heroProducts: 'Products',
      heroCustomers: 'Customers',
      heroDelivery: 'Delivery',
      hours: 'Hours',
      mins: 'Mins',
      secs: 'Secs',
      promoTechTag: 'Up to 60% OFF',
      promoTechTitle: 'Tech Zone',
      promoTechText: 'Latest Gadgets & Electronics',
      promoTechBtn: 'Shop Now',
      promoGroceryTag: '30min Delivery',
      promoGroceryTitle: 'Fresh Market',
      promoGroceryText: 'Farm Fresh Groceries Daily',
      promoGroceryBtn: 'Order Now',
      promoFashionTag: 'New Season',
      promoFashionTitle: 'Fashion Hub',
      promoFashionText: 'Top Brands & Latest Trends',
      promoFashionBtn: 'Explore',
      promoFlashTag: '⚡ Today Only',
      promoFlashTitle: 'Flash Sale',
      promoFlashText: 'Unbeatable Prices for 24hrs',
      promoFlashBtn: 'Grab Deal',
      flashSectionTitle: 'Flash Sale',
      flashSectionSub: 'Hurry! Limited quantities available',
      endsIn: 'Ends in:',
      featureDeliveryTitle: 'Free Delivery',
      featureDeliveryText: 'On orders above SAR 99',
      featureExpressTitle: 'Express 30min',
      featureExpressText: 'Same-day delivery',
      featureSecureTitle: 'Secure Payment',
      featureSecureText: '100% safe transactions',
      featureReturnsTitle: 'Easy Returns',
      featureReturnsText: '30-day hassle-free returns',
      featureGenuineTitle: '100% Genuine',
      featureGenuineText: 'Authentic products only',
      categoryElectronics: 'Electronics',
      categoryGroceries: 'Groceries',
      categoryFashion: 'Fashion',
      categoryBeauty: 'Beauty',
      categoryHome: 'Home',
      categorySports: 'Sports',
      categoryToys: 'Toys',
      categoryBooks: 'Books',
      categoryAutomotive: 'Automotive',
      flashSaleQuick: 'Flash Sale',
      allProductsTitle: 'All Products',
      footerAllProducts: 'All Products',
      footerElectronics: 'Electronics',
      footerGroceries: 'Groceries',
      footerFashion: 'Fashion',
      newsletterTitle: 'Newsletter',
      newsletterButton: 'Subscribe'
    },
    ar: {
      cartTitle: 'عربة التسوق',
      wishlistTitle: 'قائمة الرغبات',
      searchPlaceholder: 'ابحث عن المنتجات أو العلامات أو الفئات...',
      account: 'الحساب',
      membership: 'العضوية',
      alerts: 'التنبيهات',
      wishlist: 'الرغبات',
      cart: 'العربة',
      all: 'الكل',
      megaSale: '🔥 مهرجان كبير',
      heroTitle: 'تسوق بذكاء، وعش بشكل أفضل',
      heroSubtitle: 'أفضل متجر إلكتروني مميز في السعودية',
      shopNow: 'تسوق الآن',
      flashDeals: 'عروض سريعة',
      flashSaleBadge: '⚡ تخفيضات سريعة - 24 ساعة فقط',
      flashSaleTitle: 'خصومات تصل إلى 70% على كل شيء!',
      flashSaleSubtitle: 'عروض محدودة على أفضل العلامات التجارية',
      grabDeals: 'احصل على العروض الآن!',
      expressBadge: '🚀 توصيل سريع',
      expressTitle: 'يتم التوصيل خلال 30 دقيقة!',
      expressSubtitle: 'البقالة والاحتياجات اليومية',
      orderGroceries: 'اطلب البقالة',
      newsletter: 'اشترك',
      footerText: 'تجربة تسوق مميزة مع توصيل سريع.',
      heroProducts: 'المنتجات',
      heroCustomers: 'العملاء',
      heroDelivery: 'التوصيل',
      hours: 'ساعات',
      mins: 'دقائق',
      secs: 'ثواني',
      promoTechTag: 'خصم يصل إلى 60%',
      promoTechTitle: 'منطقة التقنية',
      promoTechText: 'أحدث الأجهزة والإلكترونيات',
      promoTechBtn: 'تسوق الآن',
      promoGroceryTag: 'توصيل خلال 30 دقيقة',
      promoGroceryTitle: 'السوق الطازج',
      promoGroceryText: 'بقالة طازجة يوميًا',
      promoGroceryBtn: 'اطلب الآن',
      promoFashionTag: 'موسم جديد',
      promoFashionTitle: 'مركز الأزياء',
      promoFashionText: 'أفضل العلامات التجارية وأحدث الاتجاهات',
      promoFashionBtn: 'استكشف',
      promoFlashTag: '⚡ اليوم فقط',
      promoFlashTitle: 'تخفيضات سريعة',
      promoFlashText: 'أسعار لا تُقاوم لمدة 24 ساعة',
      promoFlashBtn: 'احصل على العرض',
      flashSectionTitle: 'تخفيضات سريعة',
      flashSectionSub: 'سرعة! الكميات محدودة',
      endsIn: 'ينتهي خلال:',
      featureDeliveryTitle: 'توصيل مجاني',
      featureDeliveryText: 'على الطلبات فوق 99 ريال',
      featureExpressTitle: '30 دقيقة سريعة',
      featureExpressText: 'توصيل خلال نفس اليوم',
      featureSecureTitle: 'دفع آمن',
      featureSecureText: 'معاملات آمنة 100%',
      featureReturnsTitle: 'إرجاع سهل',
      featureReturnsText: 'إرجاع خالٍ من المتاعب خلال 30 يومًا',
      featureGenuineTitle: '100% أصلي',
      featureGenuineText: 'منتجات أصلية فقط',
      categoryElectronics: 'الإلكترونيات',
      categoryGroceries: 'البقالة',
      categoryFashion: 'الأزياء',
      categoryBeauty: 'الجمال',
      categoryHome: 'المنزل',
      categorySports: 'الرياضة',
      categoryToys: 'الألعاب',
      categoryBooks: 'الكتب',
      categoryAutomotive: 'السيارات',
      flashSaleQuick: 'تخفيضات سريعة',
      allProductsTitle: 'كل المنتجات',
      footerAllProducts: 'كل المنتجات',
      footerElectronics: 'الإلكترونيات',
      footerGroceries: 'البقالة',
      footerFashion: 'الأزياء',
      newsletterTitle: 'النشرة البريدية',
      newsletterButton: 'اشترك'
    },
    fr: {
      cartTitle: 'Mon panier',
      wishlistTitle: 'Ma liste de souhaits',
      searchPlaceholder: 'Rechercher des produits, marques, catégories...',
      account: 'Compte',
      membership: 'Adhésion',
      alerts: 'Alertes',
      wishlist: 'Souhaits',
      cart: 'Panier',
      all: 'Tous',
      megaSale: '🔥 Méga vente',
      heroTitle: 'Achetez plus intelligemment, vivez mieux',
      heroSubtitle: 'Le meilleur magasin premium en Arabie Saoudite',
      shopNow: 'Acheter maintenant',
      flashDeals: 'Offres flash',
      flashSaleBadge: '⚡ Offres flash - 24h seulement',
      flashSaleTitle: 'Jusqu\'à 70 % de réduction sur tout !',
      flashSaleSubtitle: 'Offres limitées sur les meilleures marques',
      grabDeals: 'Prenez les offres maintenant !',
      expressBadge: '🚀 Livraison express',
      expressTitle: 'Livré en 30 minutes !',
      expressSubtitle: 'Épicerie et essentiels du quotidien',
      orderGroceries: 'Commander des courses',
      newsletter: 'S\'abonner',
      footerText: 'Expérience d\'achat premium avec livraison rapide.',
      heroProducts: 'Produits',
      heroCustomers: 'Clients',
      heroDelivery: 'Livraison',
      hours: 'Heures',
      mins: 'Min',
      secs: 'Sec',
      promoTechTag: 'Jusqu\'à 60 % de réduction',
      promoTechTitle: 'Zone Tech',
      promoTechText: 'Derniers gadgets et électroniques',
      promoTechBtn: 'Acheter',
      promoGroceryTag: 'Livraison en 30 min',
      promoGroceryTitle: 'Marché frais',
      promoGroceryText: 'Épicerie fraîche tous les jours',
      promoGroceryBtn: 'Commander',
      promoFashionTag: 'Nouvelle saison',
      promoFashionTitle: 'Centre de mode',
      promoFashionText: 'Meilleures marques et dernières tendances',
      promoFashionBtn: 'Explorer',
      promoFlashTag: '⚡ Aujourd\'hui seulement',
      promoFlashTitle: 'Offre flash',
      promoFlashText: 'Prix imbattables pendant 24h',
      promoFlashBtn: 'Obtenir l\'offre',
      flashSectionTitle: 'Offre flash',
      flashSectionSub: 'Dépêchez-vous ! Quantités limitées',
      endsIn: 'Se termine dans :',
      featureDeliveryTitle: 'Livraison gratuite',
      featureDeliveryText: 'Sur les commandes au-dessus de 99 SAR',
      featureExpressTitle: 'Express 30 min',
      featureExpressText: 'Livraison le jour même',
      featureSecureTitle: 'Paiement sécurisé',
      featureSecureText: 'Transactions 100 % sécurisées',
      featureReturnsTitle: 'Retours faciles',
      featureReturnsText: 'Retours sans tracas sur 30 jours',
      featureGenuineTitle: '100 % authentique',
      featureGenuineText: 'Produits authentiques uniquement',
      categoryElectronics: 'Électronique',
      categoryGroceries: 'Épicerie',
      categoryFashion: 'Mode',
      categoryBeauty: 'Beauté',
      categoryHome: 'Maison',
      categorySports: 'Sport',
      categoryToys: 'Jouets',
      categoryBooks: 'Livres',
      categoryAutomotive: 'Automobile',
      flashSaleQuick: 'Offre flash',
      allProductsTitle: 'Tous les produits',
      footerAllProducts: 'Tous les produits',
      footerElectronics: 'Électronique',
      footerGroceries: 'Épicerie',
      footerFashion: 'Mode',
      newsletterTitle: 'Newsletter',
      newsletterButton: 'S\'abonner'
    },
    tr: {
      cartTitle: 'Sepetim',
      wishlistTitle: 'İstek Listem',
      searchPlaceholder: 'Ürün, marka, kategori ara...',
      account: 'Hesap',
      membership: 'Üyelik',
      alerts: 'Bildirimler',
      wishlist: 'İstekler',
      cart: 'Sepet',
      all: 'Tümü',
      megaSale: '🔥 Mega İndirim',
      heroTitle: 'Daha Akıllıca Alışveriş Yapın',
      heroSubtitle: 'Suudi Arabistan\'ın en iyi premium mağazası',
      shopNow: 'Şimdi Al',
      flashDeals: 'Anında Fırsatlar',
      flashSaleBadge: '⚡ Anında fırsat - sadece 24 saat',
      flashSaleTitle: 'Her Şeyde %70\'e Kadar İndirim!',
      flashSaleSubtitle: 'En iyi markalarda sınırlı süreli teklifler',
      grabDeals: 'Fırsatları Hemen Al!',
      expressBadge: '🚀 Hızlı Teslimat',
      expressTitle: '30 Dakikada Teslim Edilir!',
      expressSubtitle: 'Market ve Günlük Gerekler',
      orderGroceries: 'Market Siparişi Ver',
      newsletter: 'Abone Ol',
      footerText: 'Hızlı teslimatlı premium alışveriş deneyimi.',
      heroProducts: 'Ürünler',
      heroCustomers: 'Müşteriler',
      heroDelivery: 'Teslimat',
      hours: 'Saat',
      mins: 'Dak',
      secs: 'Sn',
      promoTechTag: '%60\'a Kadar İndirim',
      promoTechTitle: 'Teknoloji Bölgesi',
      promoTechText: 'En yeni gadget ve elektronik ürünler',
      promoTechBtn: 'Şimdi Al',
      promoGroceryTag: '30 dk teslimat',
      promoGroceryTitle: 'Taze Pazar',
      promoGroceryText: 'Her gün taze market ürünleri',
      promoGroceryBtn: 'Sipariş Ver',
      promoFashionTag: 'Yeni sezon',
      promoFashionTitle: 'Moda Merkezi',
      promoFashionText: 'En iyi markalar ve son trendler',
      promoFashionBtn: 'Keşfet',
      promoFlashTag: '⚡ Sadece bugün',
      promoFlashTitle: 'Anında fırsat',
      promoFlashText: '24 saat boyunca rakipsiz fiyatlar',
      promoFlashBtn: 'Fırsatı Al',
      flashSectionTitle: 'Anında fırsat',
      flashSectionSub: 'Acele edin! Sınırlı adetler mevcut',
      endsIn: 'Biter:',
      featureDeliveryTitle: 'Ücretsiz Teslimat',
      featureDeliveryText: '99 SAR üzeri siparişlerde',
      featureExpressTitle: 'Express 30 dk',
      featureExpressText: 'Aynı gün teslimat',
      featureSecureTitle: 'Güvenli Ödeme',
      featureSecureText: '%100 güvenli işlemler',
      featureReturnsTitle: 'Kolay İade',
      featureReturnsText: '30 günlük sorunsuz iade',
      featureGenuineTitle: '%100 Orijinal',
      featureGenuineText: 'Yalnızca orijinal ürünler',
      categoryElectronics: 'Elektronik',
      categoryGroceries: 'Market',
      categoryFashion: 'Moda',
      categoryBeauty: 'Güzellik',
      categoryHome: 'Ev',
      categorySports: 'Spor',
      categoryToys: 'Oyuncaklar',
      categoryBooks: 'Kitaplar',
      categoryAutomotive: 'Otomotiv',
      flashSaleQuick: 'Anında fırsat',
      allProductsTitle: 'Tüm Ürünler',
      footerAllProducts: 'Tüm Ürünler',
      footerElectronics: 'Elektronik',
      footerGroceries: 'Market',
      footerFashion: 'Moda',
      newsletterTitle: 'Bülten',
      newsletterButton: 'Abone Ol'
    },
    hi: {
      cartTitle: 'मेरी कार्ट',
      wishlistTitle: 'मेरी इच्छा सूची',
      searchPlaceholder: 'उत्पाद, ब्रांड, श्रेणियाँ खोजें...',
      account: 'खाता',
      membership: 'सदस्यता',
      alerts: 'अलर्ट',
      wishlist: 'इच्छा सूची',
      cart: 'कार्ट',
      all: 'सभी',
      megaSale: '🔥 मेगा सेल',
      heroTitle: 'स्मार्ट तरीके से खरीदें, बेहतर जीएँ',
      heroSubtitle: 'सऊदी अरब की प्रमुख प्रीमियम स्टोर',
      shopNow: 'अभी खरीदें',
      flashDeals: 'फ्लैश डील्स',
      flashSaleBadge: '⚡ फ्लैश सेल - केवल 24 घंटे',
      flashSaleTitle: 'सब कुछ पर 70% तक ऑफ!',
      flashSaleSubtitle: 'शीर्ष ब्रांडों पर सीमित समय की ऑफर',
      grabDeals: 'डील्स अभी लें!',
      expressBadge: '🚀 एक्सप्रेस डिलीवरी',
      expressTitle: '30 मिनट में डिलीवर!',
      expressSubtitle: 'किराना और रोज़मर्रा की ज़रूरतें',
      orderGroceries: 'किराना ऑर्डर करें',
      newsletter: 'सदस्यता लें',
      footerText: 'तेज़ डिलीवरी के साथ प्रीमियम शॉपिंग अनुभव.',
      heroProducts: 'उत्पाद',
      heroCustomers: 'ग्राहक',
      heroDelivery: 'डिलीवरी',
      hours: 'घंटे',
      mins: 'मिनट',
      secs: 'सेकंड',
      promoTechTag: '60% तक ऑफ',
      promoTechTitle: 'टेक ज़ोन',
      promoTechText: 'नवीनतम गैजेट्स और इलेक्ट्रॉनिक्स',
      promoTechBtn: 'अभी खरीदें',
      promoGroceryTag: '30 मिनट में डिलीवरी',
      promoGroceryTitle: 'ताज़ा बाजार',
      promoGroceryText: 'रोज़ाना ताज़ा किराने का सामान',
      promoGroceryBtn: 'आर्डर करें',
      promoFashionTag: 'नया सीज़न',
      promoFashionTitle: 'फैशन हब',
      promoFashionText: 'सर्वश्रेष्ठ ब्रांड और नवीनतम रुझान',
      promoFashionBtn: 'अन्वेषण करें',
      promoFlashTag: '⚡ सिर्फ आज',
      promoFlashTitle: 'फ्लैश डील',
      promoFlashText: '24 घंटे तक unbeatable prices',
      promoFlashBtn: 'डील लें',
      flashSectionTitle: 'फ्लैश डील',
      flashSectionSub: 'जल्दी करें! सीमित मात्रा उपलब्ध',
      endsIn: 'समय बाकी:',
      featureDeliveryTitle: 'मुफ़्त डिलीवरी',
      featureDeliveryText: '99 SAR से अधिक ऑर्डर पर',
      featureExpressTitle: 'एक्सप्रेस 30 मिनट',
      featureExpressText: 'एक ही दिन में डिलीवरी',
      featureSecureTitle: 'सुरक्षित भुगतान',
      featureSecureText: '100% सुरक्षित लेनदेन',
      featureReturnsTitle: 'आसान रिटर्न',
      featureReturnsText: '30 दिन की बिना झंझट रिटर्न',
      featureGenuineTitle: '100% असली',
      featureGenuineText: 'केवल असली उत्पाद',
      categoryElectronics: 'इलेक्ट्रॉनिक्स',
      categoryGroceries: 'किराना',
      categoryFashion: 'फैशन',
      categoryBeauty: 'सौंदर्य',
      categoryHome: 'घर',
      categorySports: 'खेल',
      categoryToys: 'खिलौने',
      categoryBooks: 'किताबें',
      categoryAutomotive: 'ऑटोमोटिव',
      flashSaleQuick: 'फ्लैश डील',
      allProductsTitle: 'सभी उत्पाद',
      footerAllProducts: 'सभी उत्पाद',
      footerElectronics: 'इलेक्ट्रॉनिक्स',
      footerGroceries: 'किराना',
      footerFashion: 'फैशन',
      newsletterTitle: 'न्यूज़लेटर',
      newsletterButton: 'सदस्यता लें'
    }
  };

  const strings = contentMap[currentLanguage] || contentMap.en;
  const cartTitle = document.querySelector('#cartSidebar .cart-header h3');
  const wishlistTitle = document.querySelector('#wishlistSidebar .cart-header h3');
  const searchInput = document.getElementById('searchInputLarge');
  const accountLabel = document.querySelector('.nav-btn.user-btn .nav-label');
  const membershipLabel = document.querySelector('.membership-btn .nav-label');
  const cartNavLabel = document.querySelectorAll('.nav-btn .nav-label');

  if (cartTitle) cartTitle.innerHTML = `<i class="fas fa-shopping-cart"></i> ${strings.cartTitle}`;
  if (wishlistTitle) wishlistTitle.innerHTML = `<i class="fas fa-heart"></i> ${strings.wishlistTitle}`;
  if (searchInput) searchInput.placeholder = strings.searchPlaceholder;
  if (accountLabel) accountLabel.textContent = strings.account;
  if (membershipLabel) membershipLabel.textContent = strings.membership;
  if (cartNavLabel.length) {
    cartNavLabel[0].textContent = strings.alerts;
    cartNavLabel[1].textContent = strings.wishlist;
    cartNavLabel[2].textContent = strings.cart;
  }

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    const value = strings[key];
    if (!value) return;
    if (el.classList.contains('hero-title') || el.classList.contains('hero-subtitle')) {
      el.textContent = value;
      return;
    }
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      el.placeholder = value;
    } else {
      el.textContent = value;
    }
  });

  const categoryFilter = document.getElementById('categoryFilter');
  if (categoryFilter) {
    const options = [
      strings.all || 'All',
      strings.categoryElectronics || 'Electronics',
      strings.categoryGroceries || 'Groceries',
      strings.categoryFashion || 'Fashion',
      strings.categoryBeauty || 'Beauty',
      strings.categoryHome || 'Home',
      strings.categorySports || 'Sports'
    ];
    options.forEach((label, index) => {
      if (categoryFilter.options[index]) categoryFilter.options[index].textContent = label;
    });
  }

  const heroShop = document.querySelector('.btn-hero-primary');
  const heroDeals = document.querySelector('.btn-hero-secondary');
  if (heroShop) heroShop.innerHTML = `<i class="fas fa-shopping-bag"></i> ${strings.shopNow}`;
  if (heroDeals) heroDeals.innerHTML = `<i class="fas fa-bolt"></i> ${strings.flashDeals}`;

  const footerText = document.querySelector('.footer-brand p');
  if (footerText) footerText.textContent = strings.footerText;

  applyProductAndFilterTranslations();
  renderFlashSale();
  renderTrending();
  renderAllProducts();
}

const PRODUCT_WORD_TRANSLATIONS = {
  ar: { 'Smart': 'ذكي', 'Fresh': 'طازج', 'Premium': 'فاخر', 'Organic': 'عضوي', 'Wireless': 'لاسلكي', 'Headphones': 'سماعات', 'Camera': 'كاميرا', 'Laptop': 'حاسوب محمول', 'Shoes': 'أحذية', 'Sneakers': 'أحذية رياضية', 'Cream': 'كريم', 'Book': 'كتاب', 'Set': 'مجموعة', 'Classic': 'كلاسيكي', 'Black': 'أسود', 'White': 'أبيض' },
  fr: { 'Smart': 'intelligent', 'Fresh': 'frais', 'Premium': 'premium', 'Organic': 'bio', 'Wireless': 'sans fil', 'Headphones': 'casque', 'Camera': 'caméra', 'Laptop': 'ordinateur portable', 'Shoes': 'chaussures', 'Sneakers': 'baskets', 'Cream': 'crème', 'Book': 'livre', 'Set': 'ensemble', 'Classic': 'classique' },
  tr: { 'Smart': 'Akıllı', 'Fresh': 'Taze', 'Premium': 'Premium', 'Organic': 'Organik', 'Wireless': 'Kablosuz', 'Headphones': 'Kulaklık', 'Camera': 'Kamera', 'Laptop': 'Dizüstü', 'Shoes': 'Ayakkabı', 'Sneakers': 'Spor Ayakkabı', 'Cream': 'Krem', 'Book': 'Kitap', 'Set': 'Set', 'Classic': 'Klasik' },
  hi: { 'Smart': 'स्मार्ट', 'Fresh': 'ताज़ा', 'Premium': 'प्रीमियम', 'Organic': 'ऑर्गेनिक', 'Wireless': 'वायरलेस', 'Headphones': 'हेडफ़ोन', 'Camera': 'कैमरा', 'Laptop': 'लैपटॉप', 'Shoes': 'जूते', 'Sneakers': 'स्पोर्ट्स जूते', 'Cream': 'क्रीम', 'Book': 'किताब', 'Set': 'सेट', 'Classic': 'क्लासिक' }
};

const PAGE_UI_TRANSLATIONS = {
  en: { topBrands: '🏆 Top Brands', subtitle: 'Discover all products from trusted brands', sort: 'Sort by:', defaultSort: 'Default', low: 'Price: Low to High', high: 'Price: High to Low', rating: 'Top Rated', newest: 'Newest First', discount: 'Best Discount', priceRange: 'Price Range:', upTo: 'Up to SAR', minRating: 'Min Rating:', allRatings: 'All Ratings', rating4: '4★ & above', rating3: '3★ & above', inStock: 'In Stock Only', onSale: 'On Sale', reset: 'Reset', loadMore: 'Load More Products', marketPrice: 'Market Price', offerPrice: 'Offer Price' },
  ar: { topBrands: '🏆 أفضل العلامات التجارية', subtitle: 'اكتشف جميع المنتجات من العلامات الموثوقة', sort: 'ترتيب حسب:', defaultSort: 'افتراضي', low: 'السعر: من الأقل إلى الأعلى', high: 'السعر: من الأعلى إلى الأقل', rating: 'الأعلى تقييمًا', newest: 'الأحدث أولًا', discount: 'أفضل خصم', priceRange: 'نطاق السعر:', upTo: 'حتى SAR', minRating: 'الحد الأدنى للتقييم:', allRatings: 'كل التقييمات', rating4: '4★ فأعلى', rating3: '3★ فأعلى', inStock: 'المتوفر فقط', onSale: 'عروض فقط', reset: 'إعادة ضبط', loadMore: 'تحميل المزيد من المنتجات', marketPrice: 'سعر السوق', offerPrice: 'سعر العرض' },
  fr: { topBrands: '🏆 Meilleures marques', subtitle: 'Découvrez tous les produits de marques fiables', sort: 'Trier par :', defaultSort: 'Par défaut', low: 'Prix : croissant', high: 'Prix : décroissant', rating: 'Mieux notés', newest: 'Plus récents', discount: 'Meilleure remise', priceRange: 'Fourchette de prix :', upTo: "Jusqu'à SAR", minRating: 'Note minimale :', allRatings: 'Toutes les notes', rating4: '4★ et plus', rating3: '3★ et plus', inStock: 'En stock uniquement', onSale: 'En promotion', reset: 'Réinitialiser', loadMore: 'Charger plus de produits', marketPrice: 'Prix du marché', offerPrice: 'Prix promotionnel' },
  tr: { topBrands: '🏆 En İyi Markalar', subtitle: 'Güvenilir markaların tüm ürünlerini keşfedin', sort: 'Sıralama:', defaultSort: 'Varsayılan', low: 'Fiyat: düşükten yükseğe', high: 'Fiyat: yüksekten düşüğe', rating: 'En yüksek puan', newest: 'En yeni', discount: 'En iyi indirim', priceRange: 'Fiyat aralığı:', upTo: 'SAR kadar', minRating: 'Minimum puan:', allRatings: 'Tüm puanlar', rating4: '4★ ve üzeri', rating3: '3★ ve üzeri', inStock: 'Yalnızca stokta', onSale: 'İndirimde', reset: 'Sıfırla', loadMore: 'Daha Fazla Ürün Yükle', marketPrice: 'Piyasa Fiyatı', offerPrice: 'İndirimli Fiyat' },
  hi: { topBrands: '🏆 शीर्ष ब्रांड', subtitle: 'विश्वसनीय ब्रांडों के सभी उत्पाद देखें', sort: 'क्रमबद्ध करें:', defaultSort: 'डिफ़ॉल्ट', low: 'कीमत: कम से अधिक', high: 'कीमत: अधिक से कम', rating: 'सबसे अच्छी रेटिंग', newest: 'नवीनतम पहले', discount: 'सर्वश्रेष्ठ छूट', priceRange: 'कीमत सीमा:', upTo: 'अधिकतम SAR', minRating: 'न्यूनतम रेटिंग:', allRatings: 'सभी रेटिंग', rating4: '4★ और अधिक', rating3: '3★ और अधिक', inStock: 'केवल स्टॉक में', onSale: 'सेल में', reset: 'रीसेट', loadMore: 'और उत्पाद लोड करें', marketPrice: 'बाज़ार मूल्य', offerPrice: 'ऑफ़र मूल्य' }
};

function applyProductAndFilterTranslations() {
  const labels = PAGE_UI_TRANSLATIONS[currentLanguage] || PAGE_UI_TRANSLATIONS.en;
  const setText = (selector, text) => document.querySelectorAll(selector).forEach(element => { element.textContent = text; });
  const setOption = (selector, index, text) => { const option = document.querySelector(`${selector} option:nth-child(${index})`); if (option) option.textContent = text; };

  setText('.brands-section .section-title', labels.topBrands);
  setText('#productsSectionSub', labels.subtitle);
  setText('.sort-control label', labels.sort);
  setOption('#sortSelect', 1, labels.defaultSort);
  setOption('#sortSelect', 2, labels.low);
  setOption('#sortSelect', 3, labels.high);
  setOption('#sortSelect', 4, labels.rating);
  setOption('#sortSelect', 5, labels.newest);
  setOption('#sortSelect', 6, labels.discount);
  setText('.filter-group:nth-child(1) label', labels.priceRange);
  setText('#priceRangePrefix', labels.upTo);
  setText('.filter-group:nth-child(2) label', labels.minRating);
  setOption('#ratingFilter', 1, labels.allRatings);
  setOption('#ratingFilter', 2, labels.rating4);
  setOption('#ratingFilter', 3, labels.rating3);
  setText('#inStockLabel', labels.inStock);
  setText('#discountLabel', labels.onSale);
  setText('.filter-reset', labels.reset);
  setText('.btn-load-more', labels.loadMore);
}

// ---- LOADER ANIMATION ----
function animateEntrance() {
  const els = document.querySelectorAll('.hero-section, .quick-cats, .promo-banners');
  els.forEach((el, i) => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(30px)';
    setTimeout(() => {
      el.style.transition = 'all 0.8s ease';
      el.style.opacity = '1';
      el.style.transform = 'translateY(0)';
    }, i * 200);
  });
}

// ---- HERO SLIDER ----
function startSlider() {
  slideInterval = setInterval(nextSlide, 5000);
}

function nextSlide() {
  const slides = document.querySelectorAll('.hero-slide');
  slides[currentSlide].classList.remove('active');
  currentSlide = (currentSlide + 1) % slides.length;
  slides[currentSlide].classList.add('active');
  updateDots();
}

function prevSlide() {
  const slides = document.querySelectorAll('.hero-slide');
  slides[currentSlide].classList.remove('active');
  currentSlide = (currentSlide - 1 + slides.length) % slides.length;
  slides[currentSlide].classList.add('active');
  updateDots();
  clearInterval(slideInterval);
  slideInterval = setInterval(nextSlide, 5000);
}

function goToSlide(n) {
  const slides = document.querySelectorAll('.hero-slide');
  slides[currentSlide].classList.remove('active');
  currentSlide = n;
  slides[currentSlide].classList.add('active');
  updateDots();
  clearInterval(slideInterval);
  slideInterval = setInterval(nextSlide, 5000);
}

function updateDots() {
  document.querySelectorAll('.dot').forEach((d, i) => {
    d.classList.toggle('active', i === currentSlide);
  });
}

// ---- FLASH TIMER ----
function startFlashTimer() {
  let endTime = Date.now() + (8 * 3600 + 43 * 60 + 22) * 1000;
  flashTimerInterval = setInterval(() => {
    const remaining = endTime - Date.now();
    if (remaining <= 0) { clearInterval(flashTimerInterval); return; }
    const h = Math.floor(remaining / 3600000);
    const m = Math.floor((remaining % 3600000) / 60000);
    const s = Math.floor((remaining % 60000) / 1000);
    const fh = document.getElementById('fh');
    const fm = document.getElementById('fm');
    const fs = document.getElementById('fs');
    if (fh) fh.textContent = String(h).padStart(2, '0');
    if (fm) fm.textContent = String(m).padStart(2, '0');
    if (fs) fs.textContent = String(s).padStart(2, '0');
  }, 1000);
}

// ---- COUNTDOWN ----
function startCountdown() {
  let endTime = Date.now() + (24 * 3600) * 1000;
  countdownInterval = setInterval(() => {
    const remaining = endTime - Date.now();
    if (remaining <= 0) { clearInterval(countdownInterval); return; }
    const h = Math.floor(remaining / 3600000);
    const m = Math.floor((remaining % 3600000) / 60000);
    const s = Math.floor((remaining % 60000) / 1000);
    const ch = document.getElementById('ch');
    const cm = document.getElementById('cm');
    const cs = document.getElementById('cs');
    if (ch) ch.textContent = String(h).padStart(2, '0');
    if (cm) cm.textContent = String(m).padStart(2, '0');
    if (cs) cs.textContent = String(s).padStart(2, '0');
  }, 1000);
}

// ---- SCROLL EFFECTS ----
function setupScrollEffects() {
  window.addEventListener('scroll', () => {
    const header = document.getElementById('header');
    const backToTop = document.getElementById('backToTop');
    const floatingCart = document.getElementById('floatingCart');
    
    if (window.scrollY > 100) {
      header.classList.add('scrolled');
      backToTop.classList.add('visible');
      floatingCart.classList.add('visible');
    } else {
      header.classList.remove('scrolled');
      backToTop.classList.remove('visible');
      floatingCart.classList.remove('visible');
    }

    // Animate on scroll
    const cards = document.querySelectorAll('.product-card:not(.animated)');
    cards.forEach(card => {
      const rect = card.getBoundingClientRect();
      if (rect.top < window.innerHeight - 50) {
        card.classList.add('animated');
      }
    });
  });
}

const PRODUCT_TEXT_TRANSLATIONS = {
  en: {
    1: { name: 'Apple iPhone 15 Pro Max', badge: 'Bestseller', delivery: 'Free Delivery Tomorrow' },
    2: { name: 'Samsung Galaxy S24 Ultra', badge: 'Top Rated', delivery: 'Free Delivery Today' },
    3: { name: 'MacBook Air M3 15-inch', badge: 'New', delivery: 'Free Delivery Tomorrow' },
    4: { name: 'Sony WH-1000XM5 Headphones', badge: '25% OFF', delivery: 'Free Delivery Today' },
    5: { name: 'iPad Pro 12.9-inch M4', badge: 'M4 Chip', delivery: 'Free Delivery Tomorrow' },
    6: { name: 'Samsung 65" QLED 4K Smart TV', badge: '28% OFF', delivery: 'Delivery in 2 days' },
    7: { name: 'PlayStation 5 Console', badge: 'Gaming', delivery: 'Free Delivery Today' },
    8: { name: 'Apple Watch Series 9', badge: 'Health AI', delivery: 'Free Delivery Today' },
    11: { name: 'Organic Fresh Dates (1kg)', badge: 'Organic', delivery: 'Express 30min' },
    12: { name: 'Premium Saffron (5g)', badge: 'Iranian Grade A', delivery: 'Express 30min' },
    17: { name: 'Nike Air Max 270 Sneakers', badge: 'Bestseller', delivery: 'Free Delivery Tomorrow' },
    18: { name: 'Adidas Ultraboost 23', badge: 'Running', delivery: 'Free Delivery Today' },
    19: { name: 'Premium Thobe Collection', badge: 'Saudi Style', delivery: 'Free Delivery Tomorrow' },
    23: { name: 'La Mer Moisturizing Cream 60ml', badge: 'Luxury', delivery: 'Free Delivery Tomorrow' },
    24: { name: 'MAC Studio Fix Powder Foundation', badge: 'Matte Finish', delivery: 'Free Delivery Today' },
    28: { name: 'IKEA BILLY Bookcase', badge: 'Assembly Easy', delivery: 'Free Delivery Tomorrow' }
  },
  ar: {
    1: { name: 'آيفون 15 برو ماكس من آبل', badge: 'الأكثر مبيعًا', delivery: 'توصيل مجاني غدًا' },
    2: { name: 'سامسونغ جالاكسي S24 أولترا', badge: 'الأعلى تقييمًا', delivery: 'توصيل مجاني اليوم' },
    3: { name: 'ماك بوك إير M3 مقاس 15 بوصة', badge: 'جديد', delivery: 'توصيل مجاني غدًا' },
    4: { name: 'سوني WH-1000XM5 سماعات', badge: 'خصم 25%', delivery: 'توصيل مجاني اليوم' },
    5: { name: 'آيباد برو 12.9 بوصة M4', badge: 'شريحة M4', delivery: 'توصيل مجاني غدًا' },
    6: { name: 'شاشة سامسونغ QLED 65 بوصة 4K', badge: 'خصم 28%', delivery: 'التوصيل خلال يومين' },
    7: { name: 'كونسول بلايستيشن 5', badge: 'ألعاب', delivery: 'توصيل مجاني اليوم' },
    8: { name: 'ساعة آبل سيرياس 9', badge: 'ذكاء صحي', delivery: 'توصيل مجاني اليوم' },
    11: { name: 'تمر طازج عضوي (1 كجم)', badge: 'عضوي', delivery: 'توصيل خلال 30 دقيقة' },
    12: { name: 'زعفران فاخر (5 جرام)', badge: 'درجة A إيرانية', delivery: 'توصيل خلال 30 دقيقة' },
    17: { name: 'حذاء نايك إير ماكس 270', badge: 'الأكثر مبيعًا', delivery: 'توصيل مجاني غدًا' },
    18: { name: 'أديداس Ultraboost 23', badge: 'جري', delivery: 'توصيل مجاني اليوم' },
    19: { name: 'مجموعة ثوب فاخرة', badge: 'أسلوب سعودي', delivery: 'توصيل مجاني غدًا' },
    23: { name: 'كريم مرطب لا مير 60 مل', badge: 'فاخر', delivery: 'توصيل مجاني غدًا' },
    24: { name: 'بودرة ماك ستوديو فيكس', badge: 'إنهاء مات', delivery: 'توصيل مجاني اليوم' },
    28: { name: 'رف كتب IKEA BILLY', badge: 'سهلة التجميع', delivery: 'توصيل مجاني غدًا' }
  },
  fr: {
    1: { name: 'Apple iPhone 15 Pro Max', badge: 'Meilleure vente', delivery: 'Livraison gratuite demain' },
    2: { name: 'Samsung Galaxy S24 Ultra', badge: 'Très bien noté', delivery: 'Livraison gratuite aujourd\'hui' },
    3: { name: 'MacBook Air M3 15 pouces', badge: 'Nouveau', delivery: 'Livraison gratuite demain' },
    4: { name: 'Sony WH-1000XM5 Casque', badge: '25 % de réduction', delivery: 'Livraison gratuite aujourd\'hui' },
    5: { name: 'iPad Pro 12,9 pouces M4', badge: 'Puce M4', delivery: 'Livraison gratuite demain' },
    6: { name: 'Samsung TV QLED 65" 4K', badge: '28 % de réduction', delivery: 'Livraison en 2 jours' },
    7: { name: 'Console PlayStation 5', badge: 'Gaming', delivery: 'Livraison gratuite aujourd\'hui' },
    8: { name: 'Apple Watch Series 9', badge: 'Santé IA', delivery: 'Livraison gratuite aujourd\'hui' },
    11: { name: 'Dattes bio fraîches (1 kg)', badge: 'Bio', delivery: 'Livraison express 30 min' },
    12: { name: 'Safran premium (5 g)', badge: 'Qualité iranienne A', delivery: 'Livraison express 30 min' },
    17: { name: 'Nike Air Max 270 Sneakers', badge: 'Meilleure vente', delivery: 'Livraison gratuite demain' },
    18: { name: 'Adidas Ultraboost 23', badge: 'Course', delivery: 'Livraison gratuite aujourd\'hui' },
    19: { name: 'Collection de thobes premium', badge: 'Style saoudien', delivery: 'Livraison gratuite demain' },
    23: { name: 'Crème hydratante La Mer 60 ml', badge: 'Luxe', delivery: 'Livraison gratuite demain' },
    24: { name: 'Fond de teint MAC Studio Fix', badge: 'Fini mat', delivery: 'Livraison gratuite aujourd\'hui' },
    28: { name: 'Bibliothèque IKEA BILLY', badge: 'Facile à monter', delivery: 'Livraison gratuite demain' }
  },
  tr: {
    1: { name: 'Apple iPhone 15 Pro Max', badge: 'En Çok Satan', delivery: 'Yarın Ücretsiz Teslimat' },
    2: { name: 'Samsung Galaxy S24 Ultra', badge: 'En Yüksek Puan', delivery: 'Bugün Ücretsiz Teslimat' },
    3: { name: 'MacBook Air M3 15 inç', badge: 'Yeni', delivery: 'Yarın Ücretsiz Teslimat' },
    4: { name: 'Sony WH-1000XM5 Kulaklık', badge: '%25 İndirim', delivery: 'Bugün Ücretsiz Teslimat' },
    5: { name: 'iPad Pro 12.9 inç M4', badge: 'M4 Çipi', delivery: 'Yarın Ücretsiz Teslimat' },
    6: { name: 'Samsung 65" QLED 4K Smart TV', badge: '%28 İndirim', delivery: '2 Günde Teslimat' },
    7: { name: 'PlayStation 5 Konsolu', badge: 'Oyun', delivery: 'Bugün Ücretsiz Teslimat' },
    8: { name: 'Apple Watch Series 9', badge: 'Sağlık Yapay Zeka', delivery: 'Bugün Ücretsiz Teslimat' },
    11: { name: 'Organik Taze Tarihler (1 kg)', badge: 'Organik', delivery: '30 Dakikada Hızlı Teslimat' },
    12: { name: 'Premium Safran (5 g)', badge: 'İran A Kalitesi', delivery: '30 Dakikada Hızlı Teslimat' },
    17: { name: 'Nike Air Max 270 Spor Ayakkabısı', badge: 'En Çok Satan', delivery: 'Yarın Ücretsiz Teslimat' },
    18: { name: 'Adidas Ultraboost 23', badge: 'Koşu', delivery: 'Bugün Ücretsiz Teslimat' },
    19: { name: 'Premium Thobe Koleksiyonu', badge: 'Suudi Tarzı', delivery: 'Yarın Ücretsiz Teslimat' },
    23: { name: 'La Mer Nemlendirici Krem 60 ml', badge: 'Lüks', delivery: 'Yarın Ücretsiz Teslimat' },
    24: { name: 'MAC Studio Fix Pudra Fondöten', badge: 'Mat Bitiş', delivery: 'Bugün Ücretsiz Teslimat' },
    28: { name: 'IKEA BILLY Kitaplık', badge: 'Kolay Montaj', delivery: 'Yarın Ücretsiz Teslimat' }
  },
  hi: {
    1: { name: 'एप्पल आईफोन 15 प्रो मैक्स', badge: 'बेस्टसेलर', delivery: 'कल मुफ्त डिलीवरी' },
    2: { name: 'सैमसंग गैलेक्सी S24 अल्ट्रा', badge: 'सबसे ज़्यादा रेटेड', delivery: 'आज मुफ्त डिलीवरी' },
    3: { name: 'मैकबुक एयर M3 15-इंच', badge: 'नया', delivery: 'कल मुफ्त डिलीवरी' },
    4: { name: 'सॉनी WH-1000XM5 हेडफ़ोन', badge: '25% ऑफ', delivery: 'आज मुफ्त डिलीवरी' },
    5: { name: 'iPad Pro 12.9-इंच M4', badge: 'M4 चिप', delivery: 'कल मुफ्त डिलीवरी' },
    6: { name: 'सैमसंग 65" QLED 4K स्मार्ट टीवी', badge: '28% ऑफ', delivery: '2 दिनों में डिलीवरी' },
    7: { name: 'प्लेस्टेशन 5 कंसोल', badge: 'गेमिंग', delivery: 'आज मुफ्त डिलीवरी' },
    8: { name: 'एप्पल वॉच सीरीज़ 9', badge: 'हेल्थ AI', delivery: 'आज मुफ्त डिलीवरी' },
    11: { name: 'ऑर्गेनिक ताज़े खजूर (1 किग्रा)', badge: 'ऑर्गेनिक', delivery: '30 मिनट में एक्सप्रेस' },
    12: { name: 'प्रीमियम केसर (5 ग्राम)', badge: 'ईरानी ग्रेड ए', delivery: '30 मिनट में एक्सप्रेस' },
    17: { name: 'नाइक एयर मैक्स 270 स्नीकर्स', badge: 'बेस्टसेलर', delivery: 'कल मुफ्त डिलीवरी' },
    18: { name: 'एडिडास Ultraboost 23', badge: 'रनिंग', delivery: 'आज मुफ्त डिलीवरी' },
    19: { name: 'प्रीमियम थोब संग्रह', badge: 'सऊदी स्टाइल', delivery: 'कल मुफ्त डिलीवरी' },
    23: { name: 'ला मेर मॉइस्चराइज़िंग क्रीम 60ml', badge: 'लक्सरी', delivery: 'कल मुफ्त डिलीवरी' },
    24: { name: 'MAC स्टूडियो फिक्स पाउडर फाउंडेशन', badge: 'मैट फिनिश', delivery: 'आज मुफ्त डिलीवरी' },
    28: { name: 'IKEA BILLY बुककेस', badge: 'आसान असेंबली', delivery: 'कल मुफ्त डिलीवरी' }
  }
};

const CATEGORY_TEXT_TRANSLATIONS = {
  en: { all: 'All', electronics: 'Electronics', groceries: 'Groceries', fashion: 'Fashion', beauty: 'Beauty', home: 'Home & Living', sports: 'Sports', toys: 'Toys', books: 'Books', automotive: 'Automotive' },
  ar: { all: 'الكل', electronics: 'الإلكترونيات', groceries: 'البقالة', fashion: 'الأزياء', beauty: 'الجمال', home: 'المنزل والمعيشة', sports: 'الرياضة', toys: 'الألعاب', books: 'الكتب', automotive: 'السيارات' },
  fr: { all: 'Tous', electronics: 'Électronique', groceries: 'Épicerie', fashion: 'Mode', beauty: 'Beauté', home: 'Maison & vie', sports: 'Sport', toys: 'Jouets', books: 'Livres', automotive: 'Automobile' },
  tr: { all: 'Tümü', electronics: 'Elektronik', groceries: 'Market', fashion: 'Moda', beauty: 'Güzellik', home: 'Ev & Yaşam', sports: 'Spor', toys: 'Oyuncaklar', books: 'Kitaplar', automotive: 'Otomotiv' },
  hi: { all: 'सभी', electronics: 'इलेक्ट्रॉनिक्स', groceries: 'किराना', fashion: 'फैशन', beauty: 'सौंदर्य', home: 'घर और जीवन', sports: 'खेल', toys: 'खिलौने', books: 'किताबें', automotive: 'ऑटोमोटिव' }
};

function getCategoryLabel(cat) {
  const langMap = CATEGORY_TEXT_TRANSLATIONS[currentLanguage] || CATEGORY_TEXT_TRANSLATIONS.en;
  return langMap[cat] || cat;
}

function getProductText(p, field) {
  const langMap = PRODUCT_TEXT_TRANSLATIONS[currentLanguage] || PRODUCT_TEXT_TRANSLATIONS.en;
  if (langMap[p.id]?.[field]) return langMap[p.id][field];
  if (field !== 'name' || currentLanguage === 'en') return p[field];

  return Object.entries(PRODUCT_WORD_TRANSLATIONS[currentLanguage] || {})
    .reduce((name, [word, translated]) => name.replace(new RegExp(`\\b${word}\\b`, 'gi'), translated), p[field]);
}

function getLocalizedPriceLabel(type) {
  const labels = PAGE_UI_TRANSLATIONS[currentLanguage] || PAGE_UI_TRANSLATIONS.en;
  return type === 'market' ? labels.marketPrice : labels.offerPrice;
}

function getLocalizedStockText(p) {
  if (p.stock < 5) return currentLanguage === 'ar' ? `⚠️ فقط ${p.stock} متبقي!` : currentLanguage === 'fr' ? `⚠️ Il ne reste plus que ${p.stock} !` : currentLanguage === 'tr' ? `⚠️ Sadece ${p.stock} adet kaldı!` : currentLanguage === 'hi' ? `⚠️ सिर्फ ${p.stock} बचा है!` : `⚠️ Only ${p.stock} left!`;
  if (p.stock < 10) return currentLanguage === 'ar' ? `🔴 فقط ${p.stock} متبقي` : currentLanguage === 'fr' ? `🔴 Il ne reste plus que ${p.stock}` : currentLanguage === 'tr' ? `🔴 Sadece ${p.stock} adet kaldı` : currentLanguage === 'hi' ? `🔴 सिर्फ ${p.stock} बचा है` : `🔴 Only ${p.stock} left`;
  return currentLanguage === 'ar' ? '✅ متوفر في المخزن' : currentLanguage === 'fr' ? '✅ En stock' : currentLanguage === 'tr' ? '✅ Stokta var' : currentLanguage === 'hi' ? '✅ स्टॉक में है' : '✅ In Stock';
}

function getLocalizedActionLabel(type) {
  if (type === 'add') {
    return currentLanguage === 'ar' ? 'أضف إلى السلة' : currentLanguage === 'fr' ? 'Ajouter au panier' : currentLanguage === 'tr' ? 'Sepete Ekle' : currentLanguage === 'hi' ? 'कार्ट में जोड़ें' : 'Add to Cart';
  }
  return currentLanguage === 'ar' ? 'تمت الإضافة إلى السلة' : currentLanguage === 'fr' ? 'Ajouté au panier' : currentLanguage === 'tr' ? 'Sepete eklendi' : currentLanguage === 'hi' ? 'कार्ट में जोड़ा गया' : 'Added to Cart';
}

function getLocalizedSectionTitle(cat) {
  const titles = {
    all: currentLanguage === 'ar' ? '🛍️ كل المنتجات' : currentLanguage === 'fr' ? '🛍️ Tous les produits' : currentLanguage === 'tr' ? '🛍️ Tüm Ürünler' : currentLanguage === 'hi' ? '🛍️ सभी उत्पाद' : '🛍️ All Products',
    electronics: currentLanguage === 'ar' ? '💻 الإلكترونيات' : currentLanguage === 'fr' ? '💻 Électronique' : currentLanguage === 'tr' ? '💻 Elektronik' : currentLanguage === 'hi' ? '💻 इलेक्ट्रॉनिक्स' : '💻 Electronics',
    groceries: currentLanguage === 'ar' ? '🛒 البقالة' : currentLanguage === 'fr' ? '🛒 Épicerie' : currentLanguage === 'tr' ? '🛒 Market' : currentLanguage === 'hi' ? '🛒 किराना' : '🛒 Groceries',
    fashion: currentLanguage === 'ar' ? '👗 الأزياء' : currentLanguage === 'fr' ? '👗 Mode' : currentLanguage === 'tr' ? '👗 Moda' : currentLanguage === 'hi' ? '👗 फैशन' : '👗 Fashion',
    beauty: currentLanguage === 'ar' ? '💄 الجمال' : currentLanguage === 'fr' ? '💄 Beauté' : currentLanguage === 'tr' ? '💄 Güzellik' : currentLanguage === 'hi' ? '💄 सौंदर्य' : '💄 Beauty',
    home: currentLanguage === 'ar' ? '🏠 المنزل والمعيشة' : currentLanguage === 'fr' ? '🏠 Maison & vie' : currentLanguage === 'tr' ? '🏠 Ev & Yaşam' : currentLanguage === 'hi' ? '🏠 घर और जीवन' : '🏠 Home & Living',
    sports: currentLanguage === 'ar' ? '⚽ الرياضة' : currentLanguage === 'fr' ? '⚽ Sport' : currentLanguage === 'tr' ? '⚽ Spor' : currentLanguage === 'hi' ? '⚽ खेल' : '⚽ Sports',
    toys: currentLanguage === 'ar' ? '🧸 الألعاب' : currentLanguage === 'fr' ? '🧸 Jouets' : currentLanguage === 'tr' ? '🧸 Oyuncaklar' : currentLanguage === 'hi' ? '🧸 खिलौने' : '🧸 Toys',
    books: currentLanguage === 'ar' ? '📚 الكتب' : currentLanguage === 'fr' ? '📚 Livres' : currentLanguage === 'tr' ? '📚 Kitaplar' : currentLanguage === 'hi' ? '📚 किताबें' : '📚 Books',
    automotive: currentLanguage === 'ar' ? '🚗 السيارات' : currentLanguage === 'fr' ? '🚗 Automobile' : currentLanguage === 'tr' ? '🚗 Otomotiv' : currentLanguage === 'hi' ? '🚗 ऑटोमोटिव' : '🚗 Automotive'
  };
  return titles[cat] || titles.all;
}

function getLocalizedNoProductsText() {
  return currentLanguage === 'ar' ? { title: 'لم يتم العثور على منتجات', text: 'جرب تعديل المرشحات' } : currentLanguage === 'fr' ? { title: 'Aucun produit trouvé', text: 'Essayez d\'ajuster les filtres' } : currentLanguage === 'tr' ? { title: 'Ürün bulunamadı', text: 'Filtreleri değiştirin' } : currentLanguage === 'hi' ? { title: 'कोई उत्पाद नहीं मिला', text: 'फ़िल्टर बदलकर देखें' } : { title: 'No products found', text: 'Try adjusting your filters' };
}

function getLocalizedNoResultsText() {
  return currentLanguage === 'ar' ? { title: 'لم يتم العثور على نتائج', text: 'جرب كلمات بحث مختلفة' } : currentLanguage === 'fr' ? { title: 'Aucun résultat trouvé', text: 'Essayez d\'autres mots-clés' } : currentLanguage === 'tr' ? { title: 'Sonuç bulunamadı', text: 'Farklı anahtar kelimeler deneyin' } : currentLanguage === 'hi' ? { title: 'कोई परिणाम नहीं मिला', text: 'विभिन्न कीवर्ड आज़माएँ' } : { title: 'No results found', text: 'Try different keywords' };
}

// ---- PRODUCT CARD BUILDER ----
function buildProductCard(p, extra = '') {
  const isWished = wishlist.some(w => w.id === p.id);
  const isInCart = cart.some(c => c.id === p.id);
  const offerPrice = Number(p.price ?? 0);
  const currentMarketPrice = Number(p.marketPrice ?? p.originalPrice ?? offerPrice);
  const stars = '★'.repeat(Math.floor(p.rating)) + (p.rating % 1 >= 0.5 ? '½' : '');
  const translatedName = getProductText(p, 'name');
  const translatedBadge = getProductText(p, 'badge');
  const translatedDelivery = getProductText(p, 'delivery');

  return `
    <div class="product-card ${extra}" data-id="${p.id}" onclick="openProduct(${p.id})">
      ${translatedBadge ? `<div class="product-badge">${translatedBadge}</div>` : ''}
      ${p.discount > 0 ? `<div class="product-discount-badge">-${p.discount}%</div>` : ''}
      <button class="wish-btn ${isWished ? 'wished' : ''}" onclick="toggleWish(event, ${p.id})">
        <i class="fas fa-heart"></i>
      </button>
      <div class="product-img">
        ${p.image ? `<img src="${p.image}" alt="${translatedName}" class="product-image" onerror="this.style.display='none'; this.nextElementSibling?.style.display='flex'">` : ''}
        <div class="product-emoji" ${p.image ? 'style="display:none"' : ''}>${p.emoji}</div>
      </div>
      <div class="product-info">
        <div class="product-brand">${p.brand}</div>
        <h3 class="product-name">${translatedName}</h3>
        <div class="product-rating">
          <span class="stars">${stars}</span>
          <span class="rating-val">${p.rating}</span>
          <span class="review-count">(${p.reviews.toLocaleString()})</span>
        </div>
        <div class="product-price-row">
          <span class="product-market-price" title="Current company market price">${getLocalizedPriceLabel('market')}: SAR ${currentMarketPrice.toLocaleString()}</span>
          <span class="product-price" title="Offer price">${getLocalizedPriceLabel('offer')}: SAR ${offerPrice.toLocaleString()}</span>
        </div>
        <div class="product-delivery">
          <i class="fas fa-truck"></i> ${translatedDelivery}
        </div>
        <div class="product-stock ${p.stock < 10 ? 'low-stock' : ''}">
          ${getLocalizedStockText(p)}
        </div>
        <button class="btn-add-cart ${isInCart ? 'in-cart' : ''}" onclick="addToCart(event, ${p.id})">
          <i class="fas ${isInCart ? 'fa-check' : 'fa-cart-plus'}"></i>
          ${isInCart ? getLocalizedActionLabel('added') : getLocalizedActionLabel('add')}
        </button>
      </div>
    </div>
  `;
}

// ---- RENDER FUNCTIONS ----
function renderFlashSale() {
  const container = document.getElementById('flashProducts');
  if (!container) return;
  const flashProds = PRODUCTS.filter(p => p.isFlashSale).slice(0, 6);
  container.innerHTML = flashProds.map(p => buildProductCard(p, 'flash-card')).join('');
}

function renderTrending(subcat = 'all') {
  const container = document.getElementById('trendingProducts');
  if (!container) return;
  let prods = PRODUCTS.filter(p => p.isTrending);
  if (subcat !== 'all') prods = prods.filter(p => p.category === subcat);
  container.innerHTML = prods.slice(0, 8).map(p => buildProductCard(p)).join('');
}

function getFilteredProducts() {
  let prods = [...PRODUCTS];

  if (flashSaleMode) {
    prods = prods.filter(p => p.isFlashSale);
  } else if (currentCategory !== 'all') {
    prods = prods.filter(p => p.category === currentCategory);
  }
  if (currentBrand !== 'all') {
    prods = prods.filter(p => p.brand.toLowerCase() === currentBrand.toLowerCase());
  }

  // Filters
  prods = prods.filter(p => p.price <= maxPrice);
  if (minRating > 0) prods = prods.filter(p => p.rating >= minRating);
  if (inStockOnly) prods = prods.filter(p => p.stock > 0);
  if (discountOnly) prods = prods.filter(p => p.discount > 0);

  // Sort
  switch (currentSort) {
    case 'price-low': prods.sort((a, b) => a.price - b.price); break;
    case 'price-high': prods.sort((a, b) => b.price - a.price); break;
    case 'rating': prods.sort((a, b) => b.rating - a.rating); break;
    case 'newest': prods.sort((a, b) => (b.isNew ? 1 : 0) - (a.isNew ? 1 : 0)); break;
    case 'discount': prods.sort((a, b) => b.discount - a.discount); break;
  }

  return prods;
}

function renderAllProducts() {
  const container = document.getElementById('allProducts');
  if (!container) return;
  const prods = getFilteredProducts();
  const toShow = prods;
  const emptyText = getLocalizedNoProductsText();
  container.innerHTML = toShow.length > 0 
    ? toShow.map(p => buildProductCard(p)).join('') 
    : `<div class="no-products"><div class="no-products-icon">🔍</div><h3>${emptyText.title}</h3><p>${emptyText.text}</p></div>`;
  
  const loadBtn = document.getElementById('loadMoreContainer');
  if (loadBtn) loadBtn.style.display = 'none';

  // Animate cards
  setTimeout(() => {
    container.querySelectorAll('.product-card').forEach((card, i) => {
      card.style.animationDelay = `${i * 0.05}s`;
      card.classList.add('card-appear');
    });
  }, 50);
}

function loadMore() {
  displayedCount += 12;
  renderAllProducts();
  showToast('✅ More products loaded!', 'success');
}

// ---- FILTERING ----
function filterByCategory(cat, btn, scrollDown = false) {
  currentCategory = cat;
  currentBrand = 'all';
  flashSaleMode = false;
  displayedCount = 12;

  // Update nav buttons
  document.querySelectorAll('.cat-nav-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');

  const titleEl = document.getElementById('productsSectionTitle');
  if (titleEl) titleEl.innerHTML = `${getLocalizedSectionTitle(cat)} <span data-i18n="allProductsTitle">${getCategoryLabel(cat)}</span>`;

  renderAllProducts();
  if (scrollDown) scrollToProducts();
  toggleMobileMenu(true);
}

function filterByBrand(brand, chip) {
  currentBrand = brand;
  currentCategory = 'all';
  flashSaleMode = false;
  displayedCount = 12;

  document.querySelectorAll('.brand-chip').forEach(button => button.classList.remove('active'));
  document.querySelectorAll('.brand-chip').forEach(button => {
    button.classList.toggle('active', button.textContent.trim() === brand);
  });
  document.querySelectorAll('.cat-nav-btn').forEach(button => button.classList.remove('active'));

  const titleEl = document.getElementById('productsSectionTitle');
  if (titleEl) titleEl.innerHTML = `🏷️ ${brand} Products`;
  renderAllProducts();
  scrollToProducts();
  toggleMobileMenu(true);
}

function showFlashSale() {
  flashSaleMode = true;
  currentCategory = 'all';
  currentBrand = 'all';
  displayedCount = 20;
  const titleEl = document.getElementById('productsSectionTitle');
  if (titleEl) titleEl.innerHTML = `${currentLanguage === 'ar' ? '⚡ منتجات التخفيضات السريعة' : currentLanguage === 'fr' ? '⚡ Produits en promo' : currentLanguage === 'tr' ? '⚡ Flash İndirim Ürünleri' : currentLanguage === 'hi' ? '⚡ फ्लैश सेल उत्पाद' : '⚡ Flash Sale Products'}`;
  renderAllProducts();
  scrollToProducts();
  toggleMobileMenu(true);
}

function sortProducts(val) {
  currentSort = val;
  displayedCount = 12;
  renderAllProducts();
}

function filterByPrice(val) {
  maxPrice = parseInt(val);
  document.getElementById('priceRangeValue').textContent = val;
  applyFilters();
}

function applyFilters() {
  minRating = parseFloat(document.getElementById('ratingFilter').value) || 0;
  inStockOnly = document.getElementById('inStockFilter').checked;
  discountOnly = document.getElementById('discountFilter').checked;
  displayedCount = 12;
  renderAllProducts();
}

function resetFilters() {
  maxPrice = 10000;
  minRating = 0;
  inStockOnly = false;
  discountOnly = false;
  currentBrand = 'all';
  currentSort = 'default';
  document.getElementById('priceRange').value = 10000;
  document.getElementById('priceRangeValue').textContent = '10000';
  document.getElementById('ratingFilter').value = '0';
  document.getElementById('inStockFilter').checked = false;
  document.getElementById('discountFilter').checked = false;
  document.getElementById('sortSelect').value = 'default';
  document.querySelectorAll('.brand-chip').forEach(button => button.classList.remove('active'));
  displayedCount = 12;
  renderAllProducts();
  showToast('🔄 Filters reset!', 'info');
}

// ---- SEARCH ----
function openSearch() {
  document.getElementById('searchOverlay').classList.add('active');
  setTimeout(() => document.getElementById('searchInputLarge').focus(), 100);
}

function closeSearch() {
  document.getElementById('searchOverlay').classList.remove('active');
}

function liveSearch(query) {
  const resultsContainer = document.getElementById('searchResults');
  const suggestionsContainer = document.getElementById('searchSuggestions');

  if (!query || query.length < 2) {
    resultsContainer.innerHTML = '';
    suggestionsContainer.innerHTML = '';
    return;
  }

  const q = query.toLowerCase();
  const results = PRODUCTS.filter(p =>
    getProductText(p, 'name').toLowerCase().includes(q) ||
    p.category.toLowerCase().includes(q) ||
    p.brand.toLowerCase().includes(q) ||
    p.tags.some(t => t.includes(q))
  );

  // Suggestions
  const categories = [...new Set(results.map(p => p.category))];
  suggestionsContainer.innerHTML = categories.map(c => 
    `<button class="suggestion-chip" onclick="filterByCategory('${c}', null, true); closeSearch()">
      <i class="fas fa-tag"></i> ${getCategoryLabel(c)}
    </button>`
  ).join('');

  // Results
  const noResults = getLocalizedNoResultsText();
  if (results.length === 0) {
    resultsContainer.innerHTML = `<div class="no-results"><div style="font-size:4rem">🔍</div><h3>${noResults.title}</h3><p>${noResults.text}</p></div>`;
  } else {
    resultsContainer.innerHTML = results.slice(0, 12).map(p => `
      <div class="search-product-card" onclick="openProduct(${p.id}); closeSearch()">
        <div class="search-prod-emoji" style="position: relative;">
          ${p.image ? `<img src="${p.image}" alt="${getProductText(p, 'name')}" class="product-image" style="width: 100%; height: 100%; object-fit: cover;" onerror="this.style.display='none'; this.nextElementSibling?.style.display='flex'">` : ''}
          <div style="display: ${p.image ? 'none' : 'flex'}; align-items: center; justify-content: center; width: 100%; height: 100%; font-size: 3rem;">${p.emoji}</div>
        </div>
        <div class="search-prod-info">
          <h4>${getProductText(p, 'name')}</h4>
          <p>${p.brand} • ${getCategoryLabel(p.category)}</p>
          <strong>SAR ${p.price.toLocaleString()}</strong>
          ${p.discount > 0 ? `<span class="search-discount">${p.discount}% OFF</span>` : ''}
        </div>
        <button class="search-cart-btn" onclick="event.stopPropagation(); addToCart(event, ${p.id}); closeSearch()">
          <i class="fas fa-cart-plus"></i>
        </button>
      </div>
    `).join('');
  }
}

// Keyboard shortcut
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeSearch();
    closeProductModal();
  }
  if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
    e.preventDefault();
    openSearch();
  }
});

function selectProductOption(productId, groupIndex, optionValue) {
  const product = PRODUCTS.find(x => x.id === productId);
  if (!product) return;

  const groups = getProductOptions(product);
  const group = groups[groupIndex];
  if (!group) return;

  const key = group.label || `Option ${groupIndex + 1}`;
  const currentOptions = { ...(selectedProductOptions[productId] || getDefaultProductOptions(product)) };
  currentOptions[key] = optionValue;
  selectedProductOptions[productId] = currentOptions;

  document.querySelectorAll(`.option-pill[data-product-id="${productId}"][data-option-index="${groupIndex}"]`).forEach((button) => {
    button.classList.toggle('selected', button.dataset.optionValue === optionValue);
  });
}

// ---- PRODUCT DETAIL MODAL ----
function openProduct(id) {
  const p = PRODUCTS.find(x => x.id === id);
  if (!p) return;

  const isWished = wishlist.some(w => w.id === p.id);
  const isInCart = cart.some(c => c.id === p.id);
  const stars = '★'.repeat(Math.floor(p.rating)) + '☆'.repeat(5 - Math.floor(p.rating));
  const selectedOptions = resolveSelectedOptions(p, selectedProductOptions[p.id] || getDefaultProductOptions(p));
  selectedProductOptions[p.id] = selectedOptions;

  const translatedName = getProductText(p, 'name');
  const translatedBadge = getProductText(p, 'badge');
  const translatedDelivery = getProductText(p, 'delivery');
  const productOptions = getProductOptions(p);
  document.getElementById('modalContent').innerHTML = `
    <div class="modal-product">
      <div class="modal-product-img">
        ${p.image ? `<img src="${p.image}" alt="${translatedName}" class="product-image" style="width: 100%; height: 100%; object-fit: cover; border-radius: 10px;" onerror="this.style.display='none'; this.nextElementSibling?.style.display='flex'">` : ''}
        <div class="modal-emoji" ${p.image ? 'style="display:none"' : ''}>${p.emoji}</div>
        ${translatedBadge ? `<div class="modal-badge">${translatedBadge}</div>` : ''}
        ${p.discount > 0 ? `<div class="modal-discount">-${p.discount}%</div>` : ''}
      </div>
      <div class="modal-product-info">
        <div class="modal-brand">${p.brand}</div>
        <h2 class="modal-title">${translatedName}</h2>
        <div class="modal-rating">
          <span class="modal-stars">${stars}</span>
          <span>${p.rating} / 5.0</span>
          <span>(${p.reviews.toLocaleString()} reviews)</span>
        </div>
        <div class="modal-price-row">
          <span class="modal-original">Market Price: SAR ${Number(p.marketPrice ?? p.originalPrice ?? p.price).toLocaleString()}</span>
          ${p.originalPrice > p.price ? `
            <span class="modal-price">Offer Price: SAR ${p.price.toLocaleString()}</span>
            <span class="modal-saving">You save SAR ${(Number(p.marketPrice ?? p.originalPrice) - p.price).toLocaleString()}</span>
          ` : ''}
        </div>
        <p class="modal-description">${p.description}</p>
        <div class="modal-features">
          <div class="modal-feature"><i class="fas fa-truck"></i> ${translatedDelivery}</div>
          <div class="modal-feature"><i class="fas fa-shield-alt"></i> 1 Year Warranty</div>
          <div class="modal-feature"><i class="fas fa-undo"></i> 30-Day Returns</div>
          <div class="modal-feature"><i class="fas fa-star"></i> Genuine Product</div>
        </div>
        ${productOptions.length ? `
          <div class="modal-options">
            ${productOptions.map((group, index) => {
              const key = group.label || `Option ${index + 1}`;
              const values = Array.isArray(group.values) ? group.values : [];
              return `
                <div class="option-group">
                  <label>${key}:</label>
                  <div class="option-pill-row">
                    ${values.map(value => `
                      <button type="button" class="option-pill ${selectedOptions[key] === value ? 'selected' : ''}" data-product-id="${p.id}" data-option-index="${index}" data-option-value="${value}">
                        ${value}
                      </button>
                    `).join('')}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}
        ${p.colors && p.colors.length > 1 ? `
          <div class="modal-colors">
            <label>Available Colors:</label>
            <div class="color-swatches">
              ${p.colors.map(c => `<div class="color-swatch" style="background:${c}" onclick="this.parentNode.querySelectorAll('.color-swatch').forEach(x=>x.classList.remove('selected')); this.classList.add('selected')"></div>`).join('')}
            </div>
          </div>
        ` : ''}
        <div class="modal-stock ${p.stock < 10 ? 'low-stock' : ''}">
          ${p.stock < 5 ? (currentLanguage === 'ar' ? `⚠️ أسرع! بقي ${p.stock} عناصر فقط` : currentLanguage === 'fr' ? `⚠️ Dépêchez-vous ! Il ne reste que ${p.stock} articles` : currentLanguage === 'tr' ? `⚠️ Acele edin! Sadece ${p.stock} ürün kaldı` : currentLanguage === 'hi' ? `⚠️ जल्दी करें! सिर्फ ${p.stock} आइटम बचे हैं` : `⚠️ Hurry! Only ${p.stock} items left`) : p.stock < 10 ? (currentLanguage === 'ar' ? `🔴 فقط ${p.stock} متبقي في المخزن` : currentLanguage === 'fr' ? `🔴 Il ne reste plus que ${p.stock} en stock` : currentLanguage === 'tr' ? `🔴 Stokta sadece ${p.stock} kaldı` : currentLanguage === 'hi' ? `🔴 सिर्फ ${p.stock} स्टॉक में बाकी हैं` : `🔴 Only ${p.stock} left in stock`) : (currentLanguage === 'ar' ? '✅ متوفر في المخزن' : currentLanguage === 'fr' ? '✅ En stock' : currentLanguage === 'tr' ? '✅ Stokta var' : currentLanguage === 'hi' ? '✅ स्टॉक में है' : '✅ In Stock')}
        </div>
        <div class="modal-qty">
          <label>Quantity:</label>
          <div class="qty-control">
            <button onclick="changeQty(-1)">-</button>
            <span id="modalQty">1</span>
            <button onclick="changeQty(1)">+</button>
          </div>
        </div>
        <div class="modal-actions">
          <button class="modal-btn-cart ${isInCart ? 'in-cart' : ''}" onclick="addToCart(event, ${p.id}); this.innerHTML='<i class=\\'fas fa-check\\'></i> ${getLocalizedActionLabel('added')}'; this.classList.add('in-cart')">
            <i class="fas fa-cart-plus"></i> ${isInCart ? getLocalizedActionLabel('added') : getLocalizedActionLabel('add')}
          </button>
          <button class="modal-btn-buy" onclick="buyNow(${p.id})">
            <i class="fas fa-bolt"></i> Buy Now
          </button>
          <button class="modal-btn-wish ${isWished ? 'wished' : ''}" onclick="toggleWish(event, ${p.id}); this.classList.toggle('wished')">
            <i class="fas fa-heart"></i>
          </button>
        </div>
        <div class="modal-share">
          <span>Share:</span>
          <button onclick="shareProduct('${p.name}')"><i class="fab fa-whatsapp"></i></button>
          <button onclick="copyProductLink(${p.id})"><i class="fas fa-link"></i></button>
        </div>
        
        <!-- PRODUCT REVIEW FORM -->
        <div class="product-review-box">
          <h4><i class="fas fa-star" style="color: #ffb703;"></i> Write a Review (+1 Credit Point)</h4>
          <p class="review-box-desc">Submit a review for this product and earn 1 Credit Point on your membership card!</p>
          <form class="product-review-form" onsubmit="handleProductReviewSubmit(event, ${p.id})">
            <div class="review-rating-row">
              <label>Your Rating:</label>
              <select id="reviewRatingSelect" class="review-rating-dropdown">
                <option value="5">⭐⭐⭐⭐⭐ (5/5 Excellent)</option>
                <option value="4">⭐⭐⭐⭐ (4/5 Good)</option>
                <option value="3">⭐⭐⭐ (3/5 Average)</option>
                <option value="2">⭐⭐ (2/5 Poor)</option>
                <option value="1">⭐ (1/5 Terrible)</option>
              </select>
            </div>
            <textarea id="reviewText" class="review-textarea" placeholder="Write your review here... (e.g. Excellent quality product and fast delivery!)" required></textarea>
            <button type="submit" class="btn-submit-review">
              <i class="fas fa-paper-plane"></i> Submit Review (+1 Credit Point)
            </button>
          </form>
        </div>
      </div>
    </div>
  `;

  document.querySelectorAll('.option-pill').forEach((button) => {
    button.addEventListener('click', () => {
      selectProductOption(Number(button.dataset.productId), Number(button.dataset.optionIndex), button.dataset.optionValue);
    });
  });

  document.getElementById('productModal').classList.add('active');
  document.body.style.overflow = 'hidden';
}

let modalQty = 1;
function changeQty(delta) {
  modalQty = Math.max(1, Math.min(10, modalQty + delta));
  const qtyEl = document.getElementById('modalQty');
  if (qtyEl) qtyEl.textContent = modalQty;
}

function closeModal(e) {
  if (e.target === document.getElementById('productModal')) closeProductModal();
}

function closeProductModal() {
  document.getElementById('productModal').classList.remove('active');
  document.body.style.overflow = '';
  modalQty = 1;
}

function shareProduct(name) {
  const text = `Check out ${name} on Alfalak Super Market! 🛍️`;
  if (navigator.share) {
    navigator.share({ title: name, text });
  } else {
    navigator.clipboard.writeText(text).then(() => showToast('📋 Product link copied!', 'success'));
  }
}

function copyProductLink(id) {
  navigator.clipboard.writeText(`#product-${id}`).then(() => showToast('🔗 Link copied!', 'success'));
}

// ---- CART ----
function addToCart(e, id) {
  e.stopPropagation();
  const p = PRODUCTS.find(x => x.id === id);
  if (!p) return;

  const selectedOptions = resolveSelectedOptions(p, selectedProductOptions[id] || getDefaultProductOptions(p));
  const cartKey = buildCartItemKey(p, selectedOptions);
  const existing = cart.find(c => c.cartKey === cartKey);

  if (existing) {
    existing.qty = (existing.qty || 1) + (modalQty || 1);
    showToast(`🛒 ${p.name} quantity updated!${formatSelectedOptionsSummary(selectedOptions) ? ` (${formatSelectedOptionsSummary(selectedOptions)})` : ''}`, 'success');
  } else {
    cart.push({ ...p, cartKey, qty: modalQty || 1, selectedOptions });
    showToast(`🛒 Added to cart: ${p.name}${formatSelectedOptionsSummary(selectedOptions) ? ` (${formatSelectedOptionsSummary(selectedOptions)})` : ''}`, 'success');
  }

  localStorage.setItem('alfalak_cart', JSON.stringify(cart));
  updateCounts();
  updateCartDisplay();
  cartBounce();
  renderAllProducts();
  renderFlashSale();
  renderTrending();
}

function removeFromCart(id) {
  cart = cart.filter(c => c.cartKey !== id);
  localStorage.setItem('alfalak_cart', JSON.stringify(cart));
  updateCounts();
  updateCartDisplay();
  renderAllProducts();
  showToast('🗑️ Item removed from cart', 'info');
}

function updateCartQty(id, delta) {
  const item = cart.find(c => c.cartKey === id);
  if (!item) return;
  item.qty = Math.max(1, (item.qty || 1) + delta);
  localStorage.setItem('alfalak_cart', JSON.stringify(cart));
  updateCounts();
  updateCartDisplay();
}

function updateCartDisplay() {
  const container = document.getElementById('cartItems');
  if (!container) return;

  if (cart.length === 0) {
    container.innerHTML = `
      <div class="empty-cart">
        <div style="font-size:4rem">🛒</div>
        <h3>Your cart is empty</h3>
        <p>Discover amazing products and add them to your cart!</p>
        <button onclick="toggleCart(); scrollToProducts()">Start Shopping</button>
      </div>`;
    document.getElementById('cartTotal').textContent = 'SAR 0.00';
    return;
  }

  const total = cart.reduce((sum, c) => sum + c.price * (c.qty || 1), 0);
  container.innerHTML = cart.map(c => {
    const optionSummary = formatSelectedOptionsSummary(c.selectedOptions);
    return `
      <div class="cart-item" data-id="${c.cartKey}">
        <div class="cart-item-emoji">${c.emoji}</div>
        <div class="cart-item-info">
          <h4>${c.name}</h4>
          <span>${c.brand}</span>
          ${optionSummary ? `<small style="display:block; margin-top:4px; color:#475467;">${optionSummary}</small>` : ''}
          <strong>SAR ${c.price.toLocaleString()}</strong>
        </div>
        <div class="cart-item-actions">
          <div class="cart-qty">
            <button onclick="updateCartQty('${c.cartKey}', -1)">-</button>
            <span>${c.qty || 1}</span>
            <button onclick="updateCartQty('${c.cartKey}', 1)">+</button>
          </div>
          <button class="cart-remove" onclick="removeFromCart('${c.cartKey}')"><i class="fas fa-trash"></i></button>
        </div>
      </div>
    `;
  }).join('');
  document.getElementById('cartTotal').textContent = `SAR ${total.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
}

function toggleCart() {
  const sidebar = document.getElementById('cartSidebar');
  const overlay = document.getElementById('cartOverlay');
  sidebar.classList.toggle('open');
  overlay.classList.toggle('active');

  // Close wishlist if open
  document.getElementById('wishlistSidebar').classList.remove('open');
  document.getElementById('wishlistOverlay').classList.remove('active');
}

function buyNow(id) {
  addToCart({ stopPropagation: () => {} }, id);
  closeProductModal();
  toggleCart();
}

function getStoredOrders() {
  try {
    return JSON.parse(localStorage.getItem('alfalak_orders') || '[]');
  } catch (error) {
    return [];
  }
}

function saveOrderToHistory(order) {
  const orders = getStoredOrders();
  orders.unshift(order);
  localStorage.setItem('alfalak_orders', JSON.stringify(orders.slice(0, 15)));
}

async function checkout() {
  if (cart.length === 0) {
    showToast('🛒 Your cart is empty!', 'warning');
    return;
  }

  const orderDetails = getStoredOrderDetails();
  if (!orderDetails || !orderDetails.name || !orderDetails.phone || !orderDetails.address) {
    showToast('Please add your order details before checkout.', 'warning');
    showOrderDetailsModal();
    return;
  }

  if (!orderDetails.latitude || !orderDetails.longitude) {
    showToast('📍 Please choose your delivery location on the map before placing the order.', 'warning');
    showOrderDetailsModal();
    chooseLocationOnMap();
    return;
  }

  selectedPaymentMethod = orderDetails.paymentMethod || 'Cash on Delivery';
  if (selectedPaymentMethod !== 'Cash on Delivery') {
    showToast('Online card payments are not available yet. Please choose Cash on Delivery.', 'warning');
    return;
  }
  const customerName = orderDetails.name;
  const customerPhone = orderDetails.phone;
  const customerAddress = orderDetails.address;
  const orderTotal = cart.reduce((sum, c) => sum + c.price * (c.qty || 1), 0);

  const orderSummary = {
    id: `ALF-${Date.now()}`,
    createdAt: new Date().toISOString(),
    status: 'Pending',
    paymentMethod: selectedPaymentMethod,
    customerName,
    customerPhone,
    customerAddress,
    latitude: orderDetails.latitude || '',
    longitude: orderDetails.longitude || '',
    deliveryLatitude: orderDetails.latitude || '',
    deliveryLongitude: orderDetails.longitude || '',
    items: cart.map(item => ({
      id: item.id,
      cartKey: item.cartKey || `${item.id}:default`,
      name: item.name,
      emoji: item.emoji,
      brand: item.brand,
      price: item.price,
      qty: item.qty || 1,
      selectedOptions: item.selectedOptions || {}
    })),
    total: orderTotal
  };

  let savedOrder;
  try {
    const response = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(orderSummary)
    });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.message || 'Unable to place your order.');
    savedOrder = { ...orderSummary, ...(result.order || {}), total: result.order?.subtotal ?? orderTotal };
  } catch (error) {
    console.error('Order could not be saved:', error);
    showToast(error.message || 'Order could not be placed. Please try again.', 'error');
    return;
  }

  saveOrderToHistory(savedOrder);

  // Award loyalty points only after the server confirms the order.
  if (orderTotal >= 1000) {
    const pointsEarned = Math.floor(orderTotal / 1000) * 5;
    const activeMember = getActiveMembership();
    if (pointsEarned > 0 && activeMember) {
      activeMember.creditPoints = (activeMember.creditPoints || 0) + pointsEarned;
      saveOrUpdateMembership(activeMember);
      setTimeout(() => showToast(`🌟 Bonus! Earned +${pointsEarned} Credit Points on your 1,000+ SAR order!`, 'success'), 1500);
    }
  }

  cart = [];
  localStorage.setItem('alfalak_cart', JSON.stringify(cart));
  updateCounts();
  updateCartDisplay();
  toggleCart();
  renderAllProducts();
  let message = `🎉 Order placed successfully using ${selectedPaymentMethod}! ${customerName}`;
  if (customerPhone) message += ` • ${customerPhone}`;
  if (selectedPaymentMethod === 'Mada') {
    message += ' • Mada payment selected.';
  }
  showToast(message, 'success');
  if (customerAddress) {
    console.log(`Delivery address: ${customerAddress}`);
  }
}

function calculateMarketplaceCommission(amount, rate = 0.1) {
  return Number((Number(amount || 0) * Number(rate || 0.1)).toFixed(2));
}

function formatSAR(value) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'SAR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(Number(value || 0));
}

function cartBounce() {
  const cartBtn = document.getElementById('floatingCart');
  if (cartBtn) {
    cartBtn.classList.add('bounce');
    setTimeout(() => cartBtn.classList.remove('bounce'), 600);
  }
}

// ---- WISHLIST ----
function toggleWish(e, id) {
  e.stopPropagation();
  const p = PRODUCTS.find(x => x.id === id);
  if (!p) return;

  const idx = wishlist.findIndex(w => w.id === id);
  const btn = e.currentTarget;

  if (idx >= 0) {
    wishlist.splice(idx, 1);
    showToast(`💔 Removed from wishlist: ${p.name}`, 'info');
    if (btn) btn.classList.remove('wished');
  } else {
    wishlist.push(p);
    showToast(`❤️ Added to wishlist: ${p.name}`, 'success');
    if (btn) btn.classList.add('wished');
    // Heart animation
    if (btn) { btn.classList.add('wish-pop'); setTimeout(() => btn.classList.remove('wish-pop'), 400); }
  }

  localStorage.setItem('alfalak_wishlist', JSON.stringify(wishlist));
  updateCounts();
  updateWishlistDisplay();
}

function updateWishlistDisplay() {
  const container = document.getElementById('wishlistItems');
  if (!container) return;

  if (wishlist.length === 0) {
    container.innerHTML = `
      <div class="empty-cart">
        <div style="font-size:4rem">💔</div>
        <h3>Wishlist is empty</h3>
        <p>Save items you love and shop them later!</p>
      </div>`;
    return;
  }

  container.innerHTML = wishlist.map(p => `
    <div class="cart-item" data-id="${p.id}">
      <div class="cart-item-emoji">${p.emoji}</div>
      <div class="cart-item-info">
        <h4>${p.name}</h4>
        <span>${p.brand}</span>
        <strong>SAR ${p.price.toLocaleString()}</strong>
      </div>
      <div class="cart-item-actions">
        <button class="wish-to-cart" onclick="addToCart(event, ${p.id}); removeFromWishlist(${p.id})">
          <i class="fas fa-cart-plus"></i>
        </button>
        <button class="cart-remove" onclick="removeFromWishlist(${p.id})"><i class="fas fa-trash"></i></button>
      </div>
    </div>
  `).join('');
}

function removeFromWishlist(id) {
  wishlist = wishlist.filter(w => w.id !== id);
  localStorage.setItem('alfalak_wishlist', JSON.stringify(wishlist));
  updateCounts();
  updateWishlistDisplay();
  renderAllProducts();
}

function toggleWishlist() {
  const sidebar = document.getElementById('wishlistSidebar');
  const overlay = document.getElementById('wishlistOverlay');
  sidebar.classList.toggle('open');
  overlay.classList.toggle('active');

  // Close cart if open
  document.getElementById('cartSidebar').classList.remove('open');
  document.getElementById('cartOverlay').classList.remove('active');
}

// ---- COUNT UPDATES ----
function updateCounts() {
  const cartQty = cart.reduce((sum, c) => sum + (c.qty || 1), 0);
  const wishQty = wishlist.length;

  ['cartCount', 'floatingCartCount', 'cartCountBadge'].forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.textContent = cartQty; el.style.display = cartQty > 0 ? '' : 'none'; }
  });
  ['wishCount', 'wishlistCountBadge'].forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.textContent = wishQty; el.style.display = wishQty > 0 ? '' : 'none'; }
  });
}

// ---- TAB SWITCHING ----
function switchTab(section, cat, btn) {
  const tabs = btn.closest('.section-tabs').querySelectorAll('.tab-btn');
  tabs.forEach(t => t.classList.remove('active'));
  btn.classList.add('active');
  if (section === 'trending') renderTrending(cat);
}

// ---- VIEW TOGGLE ----
function setView(view) {
  const container = document.getElementById('allProducts');
  if (view === 'list') {
    container.classList.add('list-view');
    document.getElementById('gridViewBtn').classList.remove('active');
    document.getElementById('listViewBtn').classList.add('active');
  } else {
    container.classList.remove('list-view');
    document.getElementById('gridViewBtn').classList.add('active');
    document.getElementById('listViewBtn').classList.remove('active');
  }
}

// ---- MOBILE MENU ----
function toggleMobileMenu(forceClose = false) {
  const menu = document.getElementById('mobileMenu');
  if (forceClose) {
    menu.classList.remove('open');
  } else {
    menu.classList.toggle('open');
  }
}

// ---- TOAST NOTIFICATIONS ----
function showToast(msg, type = 'success') {
  let toast = document.getElementById('toast');

  if (!toast) {
    if (!document.body) return;
    toast = document.createElement('div');
    toast.id = 'toast';
    toast.className = 'toast';
    document.body.appendChild(toast);
  }

  toast.textContent = msg;
  toast.className = `toast toast-${type} show`;
  clearTimeout(toast._timeout);
  toast._timeout = setTimeout(() => toast.classList.remove('show'), 3500);
}

// ---- NEWSLETTER ----
function subscribeNewsletter() {
  const email = document.getElementById('newsletterEmail').value;
  if (!email || !email.includes('@')) {
    showToast('📧 Please enter a valid email!', 'warning');
    return;
  }
  showToast(`🎉 Subscribed! Welcome to Alfalak Super Market exclusive deals!`, 'success');
  document.getElementById('newsletterEmail').value = '';
}

// ---- USER MENU ----
function showUserMenu() {
  showAuthModal('login');
}

function initAuth() {
  const storedUser = localStorage.getItem('alfalak_user');
  if (storedUser) {
    const user = JSON.parse(storedUser);
    applyUserState(user);
  }
}

function showAuthModal(tab = 'login') {
  toggleAuthTab(tab);
  document.getElementById('authModal').classList.add('active');
}

function closeAuthModal(event) {
  if (!event || event.target.id === 'authModal') {
    document.getElementById('authModal').classList.remove('active');
  }
}

function closeMembershipModal(event) {
  if (!event || event.target.id === 'membershipModal') {
    document.getElementById('membershipModal').classList.remove('active');
  }
}

function toggleAuthTab(tab) {
  const loginButton = document.querySelector('.auth-tab[data-tab="login"]');
  const registerButton = document.querySelector('.auth-tab[data-tab="register"]');
  const loginFields = document.getElementById('loginFields');
  const registerFields = document.getElementById('registerFields');
  const title = document.getElementById('authTitle');
  const subtitle = document.getElementById('authSubtitle');
  const submitBtn = document.getElementById('authSubmitBtn');
  const switchText = document.getElementById('authSwitchText');

  if (tab === 'register') {
    loginButton.classList.remove('active');
    registerButton.classList.add('active');
    loginFields.classList.add('hidden');
    registerFields.classList.remove('hidden');
    title.textContent = 'Create your account';
    subtitle.textContent = 'Register using email and phone number for fast checkout.';
    submitBtn.textContent = 'Register';
    switchText.innerHTML = 'Already have an account? <span onclick="toggleAuthTab(\'login\')">Login now</span>';
  } else {
    registerButton.classList.remove('active');
    loginButton.classList.add('active');
    registerFields.classList.add('hidden');
    loginFields.classList.remove('hidden');
    title.textContent = 'Welcome Back';
    subtitle.textContent = 'Login with email or phone to access your account.';
    submitBtn.textContent = 'Login';
    switchText.innerHTML = 'Don’t have an account? <span onclick="toggleAuthTab(\'register\')">Register now</span>';
  }
}

async function submitAuthForm(event) {
  event.preventDefault();
  const isRegister = document.querySelector('.auth-tab[data-tab="register"]').classList.contains('active');
  if (isRegister) {
    await registerUser();
  } else {
    await loginUser();
  }
}

async function registerUser() {
  const name = document.getElementById('authName').value.trim();
  const email = document.getElementById('authEmail').value.trim();
  const phone = document.getElementById('authPhone').value.trim();
  const password = document.getElementById('authPasswordRegister').value;
  const role = document.getElementById('authRole')?.value || 'customer';

  if (!name) {
    showToast('Please enter your full name.', 'warning');
    return;
  }
  if (!email && !phone) {
    showToast('Please enter an email or phone number.', 'warning');
    return;
  }
  if (!password || password.length < 6) {
    showToast('Password must be at least 6 characters.', 'warning');
    return;
  }

  try {
    const response = await fetch('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, phone, password, role, sellerId: role === 'seller' ? `seller-${Date.now()}` : '' }),
    });
    const data = await response.json();
    if (!response.ok) {
      showToast(data.message || 'Registration failed.', 'error');
      return;
    }
    const user = { ...data.user, sellerId: data.user?.sellerId || (role === 'seller' ? `seller-${Date.now()}` : ''), role: data.user?.role || role };
    localStorage.setItem('alfalak_user', JSON.stringify(user));
    applyUserState(user);
    showToast('✅ Registered successfully! Welcome to Alfalak.', 'success');
    document.getElementById('authModal').classList.remove('active');
    if (user.role === 'admin') {
      window.location.href = 'admin-dashboard.html';
    } else if (user.role === 'seller') {
      window.location.href = 'seller-dashboard.html';
    }
  } catch (error) {
    showToast('Server error. Please try again later.', 'error');
  }
}

async function loginUser() {
  const identifier = document.getElementById('authIdentifier').value.trim();
  const password = document.getElementById('authPassword').value;

  if (!identifier || !password) {
    showToast('Please enter both identifier and password.', 'warning');
    return;
  }

  try {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });
    const data = await response.json();
    if (!response.ok) {
      showToast(data.message || 'Login failed.', 'error');
      return;
    }
    const user = { ...data.user, sellerId: data.user?.sellerId || (String(data.user?.email || '').toLowerCase() === 'seller@alfalak.com' ? 'seller-demo' : '') };
    localStorage.setItem('alfalak_user', JSON.stringify(user));
    applyUserState(user);
    showToast('✅ Logged in successfully!', 'success');
    document.getElementById('authModal').classList.remove('active');
    if (user.role === 'admin') {
      window.location.href = 'admin-dashboard.html';
    } else if (user.role === 'seller') {
      window.location.href = 'seller-dashboard.html';
    }
  } catch (error) {
    showToast('Server error. Please try again later.', 'error');
  }
}

function applyUserState(user) {
  const accountBtn = document.querySelector('.nav-btn.user-btn');
  if (accountBtn) {
    accountBtn.innerHTML = `<i class="fas fa-user-circle"></i><span class="nav-label">Hi, ${user.name.split(' ')[0] || 'User'}</span>`;
  }

  if (user && user.role === 'seller' && !user.sellerId) {
    user.sellerId = 'seller-demo';
    localStorage.setItem('alfalak_user', JSON.stringify(user));
  }
}

async function logoutUser() {
  try {
    await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' });
  } catch (error) {
    console.warn('Server sign-out could not be confirmed:', error);
  }
  localStorage.removeItem('alfalak_user');
  const accountBtn = document.querySelector('.nav-btn.user-btn');
  if (accountBtn) {
    accountBtn.innerHTML = '<i class="fas fa-user-circle"></i><span class="nav-label">Account</span>';
  }
}

const DEFAULT_MEMBERS = [
  { id: 1, membershipId: 'ALF-0001', barcode: 'BAR-ALF-0001-A91B', name: 'Ahmed Al-Mansoor', email: 'ahmed.m@example.com', phone: '+966 50 123 4567', plan: 'VIP', location: 'Riyadh, Saudi Arabia', creditPoints: 250 },
  { id: 2, membershipId: 'ALF-0002', barcode: 'BAR-ALF-0002-F82C', name: 'Fatima Hassan', email: 'fatima.h@example.com', phone: '+966 55 987 6543', plan: 'VIP', location: 'Jeddah, Saudi Arabia', creditPoints: 195 },
  { id: 3, membershipId: 'ALF-0003', barcode: 'BAR-ALF-0003-T33D', name: 'Tariq Ziyad', email: 'tariq.z@example.com', phone: '+966 54 321 9876', plan: 'Premium', location: 'Dammam, Saudi Arabia', creditPoints: 140 },
  { id: 4, membershipId: 'ALF-0004', barcode: 'BAR-ALF-0004-S44E', name: 'Sarah Al-Otaibi', email: 'sarah.o@example.com', phone: '+966 56 654 3210', plan: 'Premium', location: 'Riyadh, Saudi Arabia', creditPoints: 110 },
  { id: 5, membershipId: 'ALF-0005', barcode: 'BAR-ALF-0005-M55F', name: 'Mohammed Fahad', email: 'mohammed.f@example.com', phone: '+966 51 234 5678', plan: 'VIP', location: 'Khobar, Saudi Arabia', creditPoints: 85 },
  { id: 6, membershipId: 'ALF-0006', barcode: 'BAR-ALF-0006-L66G', name: 'Layla Al-Ghamdi', email: 'layla.g@example.com', phone: '+966 59 876 5432', plan: 'Basic', location: 'Medina, Saudi Arabia', creditPoints: 70 },
  { id: 7, membershipId: 'ALF-0007', barcode: 'BAR-ALF-0007-S77H', name: 'Sultan Abdulaziz', email: 'sultan.a@example.com', phone: '+966 53 456 7890', plan: 'Premium', location: 'Tabuk, Saudi Arabia', creditPoints: 55 },
  { id: 8, membershipId: 'ALF-0008', barcode: 'BAR-ALF-0008-R88I', name: 'Reem Al-Dossary', email: 'reem.d@example.com', phone: '+966 57 789 0123', plan: 'Basic', location: 'Abha, Saudi Arabia', creditPoints: 40 },
  { id: 9, membershipId: 'ALF-0009', barcode: 'BAR-ALF-0009-O99J', name: 'Omar Al-Subaie', email: 'omar.s@example.com', phone: '+966 58 112 2334', plan: 'Basic', location: 'Buraidah, Saudi Arabia', creditPoints: 30 },
  { id: 10, membershipId: 'ALF-0010', barcode: 'BAR-ALF-0010-H10K', name: 'Huda Al-Qahtani', email: 'huda.q@example.com', phone: '+966 52 445 5667', plan: 'Basic', location: 'Jazan, Saudi Arabia', creditPoints: 20 }
];

function getStoredMemberships() {
  try {
    let list = JSON.parse(localStorage.getItem('alfalak_memberships'));
    if (!list || !Array.isArray(list) || list.length === 0) {
      list = DEFAULT_MEMBERS;
      localStorage.setItem('alfalak_memberships', JSON.stringify(list));
    }
    return list;
  } catch (error) {
    return DEFAULT_MEMBERS;
  }
}

function saveMembership(member) {
  const memberships = getStoredMemberships();
  const exists = memberships.some(
    (m) => m.membershipId === member.membershipId || m.barcode === member.barcode
  );
  if (!exists) {
    memberships.push(member);
    localStorage.setItem('alfalak_memberships', JSON.stringify(memberships));
  }
  localStorage.setItem('alfalak_active_member_id', member.membershipId);
  return member;
}

function saveOrUpdateMembership(member) {
  const memberships = getStoredMemberships();
  const index = memberships.findIndex(m => m.membershipId === member.membershipId);
  if (index >= 0) {
    memberships[index] = member;
  } else {
    memberships.push(member);
  }
  localStorage.setItem('alfalak_memberships', JSON.stringify(memberships));
  localStorage.setItem('alfalak_active_member_id', member.membershipId);
  window.currentMembershipCard = member;
  const cardPreview = document.getElementById('membershipCardPreview');
  if (cardPreview) {
    renderMembershipCard(member);
  }
}

function getActiveMembership() {
  const memberships = getStoredMemberships();
  const activeId = localStorage.getItem('alfalak_active_member_id');
  if (activeId) {
    const found = memberships.find(m => m.membershipId === activeId);
    if (found) return found;
  }
  return memberships[memberships.length - 1] || null;
}

function getTopMembers() {
  const memberships = getStoredMemberships();
  const sorted = [...memberships].sort((a, b) => (b.creditPoints || 0) - (a.creditPoints || 0));
  return sorted.slice(0, 10);
}

function generateBarcode(membershipId) {
  const suffix = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `BAR-${membershipId}-${suffix}`;
}

function createLocalMembership(payload) {
  const memberships = getStoredMemberships();
  const membershipId = `ALF-${String(memberships.length + 1).padStart(4, '0')}`;
  const barcode = generateBarcode(membershipId);
  return {
    id: memberships.length + 1,
    membershipId,
    barcode,
    name: payload.name,
    email: payload.email,
    phone: payload.phone,
    dob: payload.dob,
    address: payload.address,
    plan: payload.plan || 'Basic',
    location: payload.location || 'Location unavailable',
    creditPoints: 10,
    createdAt: new Date().toISOString(),
  };
}

function escapeXml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function generateQrCodeDataUrl(value, size = 160) {
  if (typeof QRious === 'undefined') {
    return '';
  }
  const qr = new QRious({
    value: value || 'ALF-UNKNOWN',
    size,
    level: 'H',
    background: 'white',
    foreground: '#0f172a',
  });
  return qr.toDataURL();
}

function createMembershipCardSvg(member) {
  const qrDataUrl = generateQrCodeDataUrl(member.barcode, 180);
  return `<?xml version="1.0" encoding="UTF-8"?>
  <svg xmlns="http://www.w3.org/2000/svg" width="900" height="520" viewBox="0 0 900 520">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#0d7377" />
        <stop offset="100%" stop-color="#1a1a2e" />
      </linearGradient>
      <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#00b09b" />
        <stop offset="100%" stop-color="#96c93d" />
      </linearGradient>
      <style>
        .card-bg { fill: url(#bg); }
        .surface { fill: #ffffff; opacity: 0.96; }
        .title { font: 700 42px Inter, sans-serif; fill: #0f172a; }
        .subtitle { font: 600 20px Inter, sans-serif; fill: #0f172a; opacity: 0.8; }
        .label { font: 600 18px Inter, sans-serif; fill: #0f172a; }
        .value { font: 500 16px Inter, sans-serif; fill: #0f172a; }
        .small { font: 500 14px Inter, sans-serif; fill: #0f172a; opacity: 0.7; }
        .pill { fill: url(#accent); }
        .pill-text { font: 700 16px Inter, sans-serif; fill: #fff; }
      </style>
    </defs>
    <rect width="900" height="520" rx="40" class="card-bg" />
    <rect x="30" y="30" width="840" height="460" rx="32" class="surface" />
    <rect x="40" y="40" width="820" height="200" rx="28" fill="url(#accent)" />
    <text x="60" y="94" class="title">Alfalak Membership</text>
    <text x="60" y="130" class="subtitle">Premium Member Card</text>
    <rect x="650" y="60" width="170" height="42" rx="21" class="pill" />
    <text x="670" y="92" class="pill-text">${escapeXml(member.plan)}</text>

    <text x="60" y="190" class="label">Name</text>
    <text x="60" y="220" class="value">${escapeXml(member.name)}</text>

    <text x="60" y="260" class="label">Email</text>
    <text x="60" y="290" class="value">${escapeXml(member.email)}</text>

    <text x="60" y="330" class="label">Phone</text>
    <text x="60" y="360" class="value">${escapeXml(member.phone)}</text>

    <text x="60" y="400" class="label">Location</text>
    <text x="60" y="430" class="value">${escapeXml(member.location || 'Unknown')}</text>

    <text x="60" y="470" class="small">ID: ${escapeXml(member.membershipId)} | Points: ${member.creditPoints || 0}</text>
    <text x="60" y="498" class="small">Barcode: ${escapeXml(member.barcode)}</text>
    ${qrDataUrl ? `<image x="660" y="280" width="180" height="180" href="${qrDataUrl}" preserveAspectRatio="xMidYMid meet" />` : ''}
  </svg>`;
}

async function downloadMembershipCard() {
  const member = window.currentMembershipCard;
  if (!member) {
    showToast('Please create your membership card first.', 'warning');
    return;
  }

  const svg = createMembershipCardSvg(member);
  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);
  const image = new Image();

  image.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 520;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0);
    URL.revokeObjectURL(svgUrl);

    canvas.toBlob((pngBlob) => {
      if (!pngBlob) {
        showToast('Download failed. Please try again.', 'error');
        return;
      }
      const pngUrl = URL.createObjectURL(pngBlob);
      const link = document.createElement('a');
      link.href = pngUrl;
      link.download = `Alfalak-membership-${member.membershipId}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(pngUrl);
      showToast('Membership card downloaded to your device.', 'success');
    }, 'image/png');
  };

  image.onerror = () => {
    URL.revokeObjectURL(svgUrl);
    showToast('Download failed. Please try again.', 'error');
  };

  image.src = svgUrl;
}

function detectLocation() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve({ country: 'Unknown', city: 'Unknown' });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${position.coords.latitude}&lon=${position.coords.longitude}`);
          const data = await response.json();
          const country = data.address?.country || 'Unknown';
          const city = data.address?.city || data.address?.town || data.address?.village || 'Unknown';
          resolve({ country, city });
        } catch (error) {
          resolve({ country: 'Unknown', city: 'Unknown' });
        }
      },
      () => {
        resolve({ country: 'Unknown', city: 'Unknown' });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });
}

function switchMembershipTab(tabName) {
  const modalBox = document.querySelector('.membership-box');
  if (!modalBox) return;

  const tabs = modalBox.querySelectorAll('.membership-tab-btn');
  const contents = modalBox.querySelectorAll('.membership-tab-content');

  tabs.forEach(t => t.classList.remove('active'));
  contents.forEach(c => c.classList.remove('active'));

  if (tabName === 'card') {
    if (tabs[0]) tabs[0].classList.add('active');
    const el = document.getElementById('membershipTabCard');
    if (el) el.classList.add('active');
  } else if (tabName === 'leaderboard') {
    if (tabs[1]) tabs[1].classList.add('active');
    const el = document.getElementById('membershipTabLeaderboard');
    if (el) el.classList.add('active');
    renderLeaderboard();
  } else if (tabName === 'rules') {
    if (tabs[2]) tabs[2].classList.add('active');
    const el = document.getElementById('membershipTabRules');
    if (el) el.classList.add('active');
  }
}

function renderLeaderboard() {
  const container = document.getElementById('leaderboardList');
  if (!container) return;

  const topMembers = getTopMembers();
  if (topMembers.length === 0) {
    container.innerHTML = '<div class="empty-state">No members on leaderboard yet.</div>';
    return;
  }

  const activeMember = getActiveMembership();

  container.innerHTML = topMembers.map((m, idx) => {
    const rank = idx + 1;
    let rankBadge = `#${rank}`;
    let rankClass = 'rank-normal';
    if (rank === 1) { rankBadge = '🥇'; rankClass = 'rank-gold'; }
    else if (rank === 2) { rankBadge = '🥈'; rankClass = 'rank-silver'; }
    else if (rank === 3) { rankBadge = '🥉'; rankClass = 'rank-bronze'; }

    const isCurrent = activeMember && activeMember.membershipId === m.membershipId;

    return `
      <div class="leaderboard-item ${rankClass} ${isCurrent ? 'current-user-item' : ''}">
        <div class="lb-rank">${rankBadge}</div>
        <div class="lb-avatar">${(m.name || 'M').charAt(0).toUpperCase()}</div>
        <div class="lb-info">
          <div class="lb-name">${m.name} ${isCurrent ? '<span class="lb-you-tag">(You)</span>' : ''}</div>
          <div class="lb-id">ID: <strong>${m.membershipId}</strong> &bull; Plan: ${m.plan || 'Basic'}</div>
        </div>
        <div class="lb-points">
          <i class="fas fa-star" style="color: #ffb703;"></i> <strong>${m.creditPoints || 0}</strong> Points
        </div>
      </div>
    `;
  }).join('');
}

function updateMembershipModalStats() {
  const memberships = getStoredMemberships();
  const countEl = document.getElementById('totalMembersCount');
  if (countEl) countEl.textContent = `Total Members: ${memberships.length}`;

  const activeMember = getActiveMembership();
  const pointsEl = document.getElementById('myCreditPointsCount');
  if (pointsEl) {
    pointsEl.textContent = activeMember ? `Your Points: ${activeMember.creditPoints || 0}` : `Your Points: 0`;
  }
}

function showMembershipModal() {
  const modal = document.getElementById('membershipModal');
  if (!modal) return;
  modal.classList.add('active');
  updateMembershipModalStats();
  renderLeaderboard();
  const activeMember = getActiveMembership();
  if (activeMember) {
    renderMembershipCard(activeMember);
  }
}

function initMembership() {
  const activeMember = getActiveMembership();
  if (activeMember) {
    renderMembershipCard(activeMember);
  }
}

async function submitMembershipForm(event) {
  event.preventDefault();
  const payload = {
    name: document.getElementById('memberName').value.trim(),
    email: document.getElementById('memberEmail').value.trim(),
    phone: document.getElementById('memberPhone').value.trim(),
    dob: document.getElementById('memberDob').value,
    address: document.getElementById('memberAddress').value.trim(),
    plan: document.getElementById('memberPlan').value,
    location: 'Detecting location...',
  };

  const locationInfo = await detectLocation();
  const isUnknownLocation = locationInfo.city === 'Unknown' && locationInfo.country === 'Unknown';
  payload.location = isUnknownLocation ? payload.address : `${locationInfo.city}, ${locationInfo.country}`;

  const currentMember = createLocalMembership(payload);
  saveMembership(currentMember);
  renderMembershipCard(currentMember);
  updateMembershipModalStats();
  renderLeaderboard();
  showToast('🎉 Membership card created successfully with 10 Welcome Credit Points!', 'success');
  document.getElementById('membershipForm').reset();
}

function renderMembershipCard(member) {
  const preview = document.getElementById('membershipCardPreview');
  if (!preview) return;
  const barcode = member.barcode || 'ALF-' + member.membershipId;
  const qrDataUrl = generateQrCodeDataUrl(barcode, 160);
  window.currentMembershipCard = member;
  const points = member.creditPoints || 0;
  preview.innerHTML = `
    <div class="membership-card">
      <div class="membership-card-top">
        <div>
          <h3>Alfalak</h3>
          <p>Premium Membership</p>
        </div>
        <span class="membership-plan">${member.plan}</span>
      </div>
      <div class="membership-card-body">
        <div class="membership-avatar">${(member.name || 'M').charAt(0).toUpperCase()}</div>
        <div>
          <h4>${member.name}</h4>
          <p>${member.email}</p>
          <p>${member.phone}</p>
          <p><strong>Location:</strong> ${member.location || 'Location unavailable'}</p>
        </div>
      </div>
      <div class="membership-points-row">
        <span class="credit-points-pill"><i class="fas fa-star" style="color: #ffb703;"></i> Credit Points: <strong>${points} pts</strong></span>
      </div>
      <div class="membership-footer">
        <div>
          <strong>ID</strong>
          <span>${member.membershipId}</span>
        </div>
        <div>
          <strong>Barcode</strong>
          <span>${barcode}</span>
        </div>
      </div>
      ${qrDataUrl ? `<div class="membership-qr-block"><img class="membership-qr" src="${qrDataUrl}" alt="Membership QR code" /></div>` : ''}
    </div>
    <button class="btn-download-card" onclick="downloadMembershipCard()"><i class="fas fa-download"></i> Download Card</button>
  `;
  updateMembershipModalStats();
}

function handleProductReviewSubmit(event, productId) {
  event.preventDefault();
  const textEl = document.getElementById('reviewText');
  const text = textEl ? textEl.value.trim() : '';
  if (!text) return;

  const product = PRODUCTS.find(p => p.id === productId);
  if (product) {
    product.reviews = (product.reviews || 0) + 1;
  }

  const activeMember = getActiveMembership();
  if (activeMember) {
    activeMember.creditPoints = (activeMember.creditPoints || 0) + 1;
    saveOrUpdateMembership(activeMember);
    showToast(`⭐ Thank you for your review! +1 Credit Point added to card ${activeMember.membershipId}!`, 'success');
  } else {
    showToast('⭐ Thank you for your review!', 'success');
  }

  closeProductModal();
  renderAllProducts();
}

// ---- SCROLL UTILS ----
function scrollToTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function scrollToProducts() {
  const section = document.getElementById('productsSection');
  if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---- INTERSECTION OBSERVER FOR ANIMATIONS ----
const observer = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('in-view');
    }
  });
}, { threshold: 0.1 });

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.promo-card, .feature-item, .testimonial-card, .qcat-item').forEach(el => {
    observer.observe(el);
  });
});

// Close mobile menu when clicking outside
document.addEventListener('click', (e) => {
  const menu = document.getElementById('mobileMenu');
  const menuBtn = document.querySelector('.mobile-menu-btn');
  if (menu && menu.classList.contains('open') && !menu.contains(e.target) && !menuBtn.contains(e.target)) {
    menu.classList.remove('open');
  }
});
