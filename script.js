/* ============================================================
   Royal Fashion – POS System Script
   Unified product management + inventory in a single view.
   ============================================================ */

// ========================= DEFAULTS =========================

/** Default product definitions (used on first load). */
const DEFAULT_PRODUCT_DEFS = [
  {
    id: 'prod_1', name: 'HP', price: 800,
    sizes: [
      { id: 's1_1', name: '28' },
      { id: 's1_2', name: '30' },
      { id: 's1_3', name: '32' },
      { id: 's1_4', name: '34' },
    ],
  },
  {
    id: 'prod_2', name: '3P', price: 750,
    sizes: [
      { id: 's2_1', name: 'L' },
      { id: 's2_2', name: 'XL' },
      { id: 's2_3', name: '2XL' },
    ],
  },
  {
    id: 'prod_3', name: '3P', price: 350,
    sizes: [
      { id: 's3_1', name: 'L' },
      { id: 's3_2', name: 'XL' },
      { id: 's3_3', name: '2XL' },
    ],
  },
  {
    id: 'prod_4', name: '2P', price: 650,
    sizes: [
      { id: 's4_1', name: 'L' },
      { id: 's4_2', name: 'XL' },
      { id: 's4_3', name: '2XL' },
    ],
  },
];

/** Default sizes pre-populated when creating a new product. */
const DEFAULT_SIZES = ['L', 'XL', '2XL'];

// ========================= STATE =========================

/** Product definitions (persisted in localStorage). */
let productDefs = [];

/** Inventory state keyed by "productId_sizeId" → { stock, sold }. */
let inventoryState = {};

/** Product images keyed by productId → base64 data URL. */
let productImages = {};

/** Temporary sizes list for the modal. */
let modalSizes = [];

/** Temporary image data URL for the modal. */
let modalImageData = null;

// ========================= NAVIGATION =========================

/** Switch the visible page and update nav tab styles. */
function switchPage(pageName) {
  // Hide all pages
  document.querySelectorAll('.page').forEach((p) => p.classList.remove('active'));
  // Deactivate all tabs
  document.querySelectorAll('.nav-tab').forEach((t) => t.classList.remove('active'));

  // Show target page
  const targetPage = document.getElementById(`page-${pageName}`);
  if (targetPage) targetPage.classList.add('active');

  // Activate target tab
  const targetTab = document.querySelector(`.nav-tab[data-page="${pageName}"]`);
  if (targetTab) targetTab.classList.add('active');

  // Scroll to top of page
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ========================= INIT =========================

document.addEventListener('DOMContentLoaded', () => {
  loadProductDefs();
  loadInventoryState();
  loadProductImages();
  renderProducts();
  updateGrandTotal();
  renderBillHistory();
  loadImage();
  setupImageUpload();
});

// ========================= PERSISTENCE =========================

function loadProductDefs() {
  const saved = localStorage.getItem('rf_productDefs');
  productDefs = saved ? JSON.parse(saved) : JSON.parse(JSON.stringify(DEFAULT_PRODUCT_DEFS));
}

function saveProductDefs() {
  localStorage.setItem('rf_productDefs', JSON.stringify(productDefs));
}

function loadInventoryState() {
  const saved = localStorage.getItem('rf_inventoryState');
  inventoryState = saved ? JSON.parse(saved) : {};
}

function saveInventoryState() {
  localStorage.setItem('rf_inventoryState', JSON.stringify(inventoryState));
}

function loadProductImages() {
  const saved = localStorage.getItem('rf_productImages');
  productImages = saved ? JSON.parse(saved) : {};
}

function saveProductImages() {
  localStorage.setItem('rf_productImages', JSON.stringify(productImages));
}

/**
 * Get or initialise inventory entry for a product-size combination.
 * @param {string} productId
 * @param {string} sizeId
 * @param {number} [defaultStock=1] – initial stock for brand-new entries (defaults to 1)
 * @returns {{ stock: number, sold: number, totalSold: number }}
 */
function getInvEntry(productId, sizeId, defaultStock) {
  const key = `${productId}_${sizeId}`;
  if (!inventoryState[key]) {
    inventoryState[key] = { stock: defaultStock !== undefined ? defaultStock : 1, sold: 0, totalSold: 0 };
  }
  // Migrate old entries that don't have totalSold
  if (inventoryState[key].totalSold === undefined) {
    inventoryState[key].totalSold = 0;
  }
  return inventoryState[key];
}

/** Generate a unique ID. */
function uid() {
  return 'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
}

// ========================= UNIFIED RENDERING =========================

/**
 * Render the unified Products & Inventory list.
 * Each product card shows its header + a per-size inventory row with
 * stock input, sold +/- controls, remaining & revenue.
 */
function renderProducts() {
  const container = document.getElementById('productsList');

  if (productDefs.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">📦</div>
        <p>No products yet. Click <strong>"Add Product"</strong> to get started!</p>
      </div>`;
    return;
  }

  container.innerHTML = productDefs.map((product) => {
    // Build size rows
    let sizeRows = '';
    let productTotalSold = 0;
    let productTotalRevenue = 0;

    if (product.sizes.length === 0) {
      sizeRows = `<div style="padding:14px 20px;color:var(--text-muted);font-size:0.82rem;">
        No sizes configured. Edit this product to add sizes.
      </div>`;
    } else {
      product.sizes.forEach((size) => {
        const key = `${product.id}_${size.id}`;
        const entry = getInvEntry(product.id, size.id);
        const remaining = Math.max(entry.stock - entry.sold, 0);
        const revenue = entry.totalSold * product.price;

        productTotalSold += entry.totalSold;
        productTotalRevenue += revenue;

        sizeRows += `
          <div class="size-inv-row" id="row-${key}">
            <div class="sinv-label">${size.name}</div>
            <input
              type="number"
              class="sinv-stock-input"
              id="stock-${key}"
              min="0"
              value="${entry.stock}"
              onchange="updateStock('${key}', this.value)"
              aria-label="Stock for ${product.name} ${size.name}"
            />
            <div class="sinv-sold">
              <button class="sinv-qty-btn minus" id="minusBtn-${key}" onclick="changeSold('${key}', -1)" aria-label="Decrease" ${entry.sold <= 0 ? 'disabled' : ''}>−</button>
              <span class="sinv-sold-count" id="sold-${key}">${entry.sold}</span>
              <button class="sinv-qty-btn plus" id="plusBtn-${key}" onclick="changeSold('${key}', 1)" aria-label="Increase" ${entry.sold >= entry.stock ? 'disabled' : ''}>+</button>
            </div>
            <div class="sinv-stats">
              <span>Rem: <strong id="remaining-${key}">${remaining}</strong></span>
              <span class="sold-total">Sold: <strong id="totalSold-${key}">${entry.totalSold}</strong></span>
              <span class="revenue" id="revenue-${key}">₹${revenue.toLocaleString('en-IN')}</span>
            </div>
          </div>`;
      });
    }

    const imgSrc = productImages[product.id];
    const imgHtml = imgSrc
      ? `<div class="pinv-img"><img src="${imgSrc}" alt="${product.name}" /></div>`
      : '';

    return `
      <div class="product-inv-card" id="pcard-${product.id}">
        <div class="pinv-header">
          ${imgHtml}
          <div class="pinv-info">
            <span class="pinv-name">${product.name}</span>
            <span class="pinv-price">₹${product.price}</span>
          </div>
          <div class="pinv-actions">
            <button class="pinv-btn edit" onclick="openProductModal('${product.id}')">✏️ Edit</button>
            <button class="pinv-btn delete" onclick="deleteProduct('${product.id}')">🗑️</button>
          </div>
        </div>
        <div class="pinv-sizes">
          ${sizeRows}
        </div>
        ${product.sizes.length > 0 ? `
        <div class="pinv-footer" id="pfooter-${product.id}">
          <span>Sold: <strong>${productTotalSold}</strong></span>
          <span>Revenue: <strong>₹${productTotalRevenue.toLocaleString('en-IN')}</strong></span>
        </div>` : ''}
      </div>`;
  }).join('');
}

// ========================= SEARCH / FILTER =========================

/**
 * Filter product cards based on search input.
 * Matches against product name, price, and size names.
 * Space-separated terms work as AND filters.
 */
function filterProducts() {
  const query = document.getElementById('productSearch').value.trim().toLowerCase();
  const clearBtn = document.getElementById('searchClearBtn');
  clearBtn.style.display = query ? 'flex' : 'none';

  const cards = document.querySelectorAll('.product-inv-card');

  if (!query) {
    cards.forEach((card) => (card.style.display = ''));
    return;
  }

  const terms = query.split(/\s+/);

  productDefs.forEach((product) => {
    const card = document.getElementById(`pcard-${product.id}`);
    if (!card) return;

    // Build a searchable string for this product
    const sizeNames = product.sizes.map((s) => s.name.toLowerCase()).join(' ');
    const haystack = `${product.name.toLowerCase()} ${product.price} ₹${product.price} ${sizeNames}`;

    // All terms must match somewhere in the haystack
    const match = terms.every((term) => haystack.includes(term));
    card.style.display = match ? '' : 'none';
  });
}

/** Clear the search bar and show all products. */
function clearSearch() {
  document.getElementById('productSearch').value = '';
  filterProducts();
}

// ========================= STOCK & SOLD =========================

/**
 * Update initial stock for an inventory item.
 * @param {string} key – "productId_sizeId"
 * @param {string} val – new stock value
 */
function updateStock(key, val) {
  const stock = Math.max(parseInt(val, 10) || 0, 0);
  if (!inventoryState[key]) inventoryState[key] = { stock: 0, sold: 0, totalSold: 0 };
  inventoryState[key].stock = stock;

  // Clamp sold
  if (inventoryState[key].sold > stock) {
    inventoryState[key].sold = stock;
    const soldEl = document.getElementById(`sold-${key}`);
    if (soldEl) soldEl.textContent = stock;
  }

  refreshRowStats(key);
  updateButtonStates(key);
  saveInventoryState();
  updateGrandTotal();
  refreshProductFooter(key);
}

/**
 * Change sold quantity.
 * @param {string} key
 * @param {number} delta – +1 or -1
 */
function changeSold(key, delta) {
  if (!inventoryState[key]) inventoryState[key] = { stock: 0, sold: 0, totalSold: 0 };
  const entry = inventoryState[key];
  const newSold = entry.sold + delta;

  if (newSold < 0 || newSold > entry.stock) return;

  entry.sold = newSold;

  // Animate count
  const soldEl = document.getElementById(`sold-${key}`);
  if (soldEl) {
    soldEl.textContent = newSold;
    soldEl.style.transform = 'scale(1.3)';
    setTimeout(() => {
      soldEl.style.transition = 'transform 0.2s';
      soldEl.style.transform = 'scale(1)';
    }, 100);
  }

  refreshRowStats(key);
  updateButtonStates(key);
  saveInventoryState();
  updateGrandTotal();
  refreshProductFooter(key);
}

/**
 * Refresh remaining & revenue for a single size row.
 * @param {string} key
 */
function refreshRowStats(key) {
  const entry = inventoryState[key] || { stock: 0, sold: 0, totalSold: 0 };

  // Determine price from product defs
  const price = getPriceForKey(key);
  const remaining = Math.max(entry.stock - entry.sold, 0);
  const revenue = entry.totalSold * price;

  const remEl = document.getElementById(`remaining-${key}`);
  const revEl = document.getElementById(`revenue-${key}`);
  const totalSoldEl = document.getElementById(`totalSold-${key}`);
  if (remEl) remEl.textContent = remaining;
  if (revEl) revEl.textContent = `₹${revenue.toLocaleString('en-IN')}`;
  if (totalSoldEl) totalSoldEl.textContent = entry.totalSold;
}

/**
 * Enable / disable the +/− buttons based on current stock & sold.
 * @param {string} key – "productId_sizeId"
 */
function updateButtonStates(key) {
  const entry = inventoryState[key] || { stock: 1, sold: 0, totalSold: 0 };
  const plusBtn = document.getElementById(`plusBtn-${key}`);
  const minusBtn = document.getElementById(`minusBtn-${key}`);
  if (plusBtn) plusBtn.disabled = entry.sold >= entry.stock;
  if (minusBtn) minusBtn.disabled = entry.sold <= 0;
}

/**
 * Refresh the product-level footer (total sold + total revenue).
 * @param {string} key – any key from the product (used to find product id)
 */
function refreshProductFooter(key) {
  const productId = key.split('_').slice(0, -1).join('_'); // handle ids with underscores
  const product = productDefs.find((p) => key.startsWith(p.id + '_'));
  if (!product) return;

  let totalSold = 0;
  let totalRevenue = 0;

  product.sizes.forEach((s) => {
    const k = `${product.id}_${s.id}`;
    const entry = inventoryState[k];
    if (entry) {
      totalSold += entry.totalSold;
      totalRevenue += entry.totalSold * product.price;
    }
  });

  const footer = document.getElementById(`pfooter-${product.id}`);
  if (footer) {
    footer.innerHTML = `
      <span>Sold: <strong>${totalSold}</strong></span>
      <span>Revenue: <strong>₹${totalRevenue.toLocaleString('en-IN')}</strong></span>`;
  }
}

/**
 * Find the price for an inventory key.
 * @param {string} key
 * @returns {number}
 */
function getPriceForKey(key) {
  for (const p of productDefs) {
    for (const s of p.sizes) {
      if (`${p.id}_${s.id}` === key) return p.price;
    }
  }
  return 0;
}

// ========================= GRAND TOTAL =========================

/** Recalculate grand total (cumulative revenue) across all products & sizes. */
function updateGrandTotal() {
  let total = 0;
  productDefs.forEach((p) => {
    p.sizes.forEach((s) => {
      const entry = inventoryState[`${p.id}_${s.id}`];
      if (entry) total += entry.totalSold * p.price;
    });
  });
  document.getElementById('grandTotal').textContent = `₹${total.toLocaleString('en-IN')}`;
}

// ========================= PRODUCT MODAL =========================

/**
 * Open the modal for adding or editing a product.
 * @param {string} [editId] – product id to edit (omit for new product)
 */
function openProductModal(editId) {
  const modal = document.getElementById('productModal');
  const titleEl = document.getElementById('modalTitle');
  const editIdEl = document.getElementById('modalEditId');
  const nameEl = document.getElementById('modalProductName');
  const priceEl = document.getElementById('modalProductPrice');

  if (editId) {
    const product = productDefs.find((p) => p.id === editId);
    if (!product) return;
    titleEl.textContent = 'Edit Product';
    editIdEl.value = editId;
    nameEl.value = product.name;
    priceEl.value = product.price;
    modalSizes = product.sizes.map((s) => ({ ...s }));
    modalImageData = productImages[editId] || null;
  } else {
    titleEl.textContent = 'Add New Product';
    editIdEl.value = '';
    nameEl.value = '';
    priceEl.value = '';
    modalSizes = DEFAULT_SIZES.map((name) => ({ id: uid(), name }));
    modalImageData = null;
  }

  renderModalSizes();
  refreshModalImage();
  modal.classList.add('active');
  setTimeout(() => nameEl.focus(), 100);
}

function closeProductModal() {
  document.getElementById('productModal').classList.remove('active');
  modalImageData = null;
  document.getElementById('modalImgInput').value = '';
}

/** Handle product image file selection with 3MB size limit. */
function handleProductImage(input) {
  const file = input.files[0];
  if (!file) return;

  const MAX_SIZE = 3 * 1024 * 1024; // 3 MB
  if (file.size > MAX_SIZE) {
    showToast('Image too large! Max size is 3 MB.');
    input.value = '';
    return;
  }

  const reader = new FileReader();
  reader.onload = (e) => {
    modalImageData = e.target.result;
    refreshModalImage();
  };
  reader.readAsDataURL(file);
}

/** Remove the currently selected product image. */
function removeProductImage() {
  modalImageData = null;
  document.getElementById('modalImgInput').value = '';
  refreshModalImage();
  showToast('Image removed.');
}

/** Update modal image preview visibility. */
function refreshModalImage() {
  const imgTag = document.getElementById('modalImgTag');
  const placeholder = document.getElementById('modalImgPlaceholder');
  if (modalImageData) {
    imgTag.src = modalImageData;
    imgTag.style.display = 'block';
    placeholder.style.display = 'none';
  } else {
    imgTag.src = '';
    imgTag.style.display = 'none';
    placeholder.style.display = 'flex';
  }
}

function renderModalSizes() {
  const container = document.getElementById('modalSizeChips');
  if (modalSizes.length === 0) {
    container.innerHTML = '<span style="color:var(--text-muted);font-size:0.78rem;padding:4px;">No sizes added</span>';
    return;
  }
  container.innerHTML = modalSizes.map((size, idx) => `
    <div class="size-chip">
      <input type="text" class="size-chip-input" value="${size.name}"
        onchange="updateModalSize(${idx}, this.value)" aria-label="Size name" />
      <button class="size-chip-remove" onclick="removeModalSize(${idx})">&times;</button>
    </div>`).join('');
}

function updateModalSize(index, newName) {
  modalSizes[index].name = newName.trim();
}

function removeModalSize(index) {
  modalSizes.splice(index, 1);
  renderModalSizes();
}

function addSizeToModal() {
  const input = document.getElementById('newSizeInput');
  const name = input.value.trim();
  if (!name) { showToast('Please enter a size name.'); return; }
  if (modalSizes.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
    showToast('This size already exists.');
    return;
  }
  modalSizes.push({ id: uid(), name });
  renderModalSizes();
  input.value = '';
  input.focus();
}

/**
 * Save product from modal.
 * – New sizes automatically get stock = 1.
 * – Existing sizes keep their inventory state.
 */
function saveProduct() {
  const editId = document.getElementById('modalEditId').value;
  const name = document.getElementById('modalProductName').value.trim();
  const priceVal = document.getElementById('modalProductPrice').value;
  const price = parseInt(priceVal, 10);

  if (!name) { showToast('Please enter a product name.'); return; }
  if (!priceVal || isNaN(price) || price < 0) { showToast('Please enter a valid price.'); return; }

  // Read latest values from chip inputs
  const chipInputs = document.querySelectorAll('#modalSizeChips .size-chip-input');
  chipInputs.forEach((input, idx) => {
    if (modalSizes[idx]) modalSizes[idx].name = input.value.trim();
  });

  const cleanSizes = modalSizes.filter((s) => s.name.length > 0);
  if (cleanSizes.length === 0) { showToast('Please add at least one size.'); return; }

  if (editId) {
    // ---- UPDATE existing product ----
    const product = productDefs.find((p) => p.id === editId);
    if (product) {
      // Detect new sizes (ones that didn't exist before)
      const oldSizeIds = new Set(product.sizes.map((s) => s.id));

      product.name = name;
      product.price = price;
      product.sizes = cleanSizes;

      // Auto-set stock = 1 for brand-new sizes
      cleanSizes.forEach((s) => {
        if (!oldSizeIds.has(s.id)) {
          inventoryState[`${editId}_${s.id}`] = { stock: 1, sold: 0, totalSold: 0 };
        }
      });

      // Remove inventory entries for deleted sizes
      oldSizeIds.forEach((oldId) => {
        if (!cleanSizes.some((s) => s.id === oldId)) {
          delete inventoryState[`${editId}_${oldId}`];
        }
      });
    }
  } else {
    // ---- ADD new product ----
    const newId = uid();
    productDefs.push({ id: newId, name, price, sizes: cleanSizes });

    // Save image for new product
    if (modalImageData) {
      productImages[newId] = modalImageData;
    }

    // Auto-set stock = 1 for all sizes of new product
    cleanSizes.forEach((s) => {
      inventoryState[`${newId}_${s.id}`] = { stock: 1, sold: 0, totalSold: 0 };
    });
  }

  // Save image for edited product
  if (editId) {
    if (modalImageData) {
      productImages[editId] = modalImageData;
    } else {
      delete productImages[editId];
    }
  }

  saveProductDefs();
  saveInventoryState();
  saveProductImages();
  renderProducts();
  updateGrandTotal();
  closeProductModal();
  showToast(editId ? `"${name}" updated!` : `"${name}" added with ${cleanSizes.length} size(s)!`);
}

/**
 * Delete a product and clean up its inventory entries.
 * @param {string} productId
 */
function deleteProduct(productId) {
  const product = productDefs.find((p) => p.id === productId);
  if (!product) return;
  if (!confirm(`Delete "${product.name} (₹${product.price})" with all sizes?\nThis cannot be undone.`)) return;

  // Clean up product image
  delete productImages[productId];
  saveProductImages();

  product.sizes.forEach((s) => {
    delete inventoryState[`${productId}_${s.id}`];
  });

  productDefs = productDefs.filter((p) => p.id !== productId);

  saveProductDefs();
  saveInventoryState();
  renderProducts();
  updateGrandTotal();
  showToast(`"${product.name}" deleted.`);
}

// ========================= BILLING =========================

/** Generate a bill from items with sold > 0. */
function generateBill() {
  const billItems = [];

  productDefs.forEach((p) => {
    p.sizes.forEach((s) => {
      const entry = inventoryState[`${p.id}_${s.id}`];
      if (entry && entry.sold > 0) {
        billItems.push({
          name: `${p.name} ${s.name}`,
          price: p.price,
          qty: entry.sold,
          subtotal: entry.sold * p.price,
        });
      }
    });
  });

  if (billItems.length === 0) {
    showToast('No items sold! Add quantities before generating a bill.');
    return;
  }

  const billId = `RF-${Date.now()}`;
  const now = new Date();
  const bill = {
    id: billId,
    date: now.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
    time: now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    items: billItems,
    total: billItems.reduce((sum, i) => sum + i.subtotal, 0),
  };

  // Persist bill
  const bills = JSON.parse(localStorage.getItem('rf_bills') || '[]');
  bills.push(bill);
  localStorage.setItem('rf_bills', JSON.stringify(bills));

  // Deduct sold from stock, accumulate into totalSold, then reset current batch
  productDefs.forEach((p) => {
    p.sizes.forEach((s) => {
      const key = `${p.id}_${s.id}`;
      if (inventoryState[key]) {
        const batchSold = inventoryState[key].sold;
        inventoryState[key].stock = Math.max(inventoryState[key].stock - batchSold, 0);
        inventoryState[key].totalSold = (inventoryState[key].totalSold || 0) + batchSold;
        inventoryState[key].sold = 0; // reset only the current batch
      }
    });
  });

  saveInventoryState();
  renderProducts();
  updateGrandTotal();
  renderInvoice(bill);
  renderBillHistory();
  showToast(`Bill ${billId} generated!`);
}

// ========================= INVOICE =========================

function renderInvoice(bill) {
  const section = document.getElementById('invoiceSection');
  const card = document.getElementById('invoiceCard');

  const rows = bill.items.map((item) =>
    `<tr><td>${item.name}</td><td>${item.qty}</td><td>₹${item.price}</td><td>₹${item.subtotal.toLocaleString('en-IN')}</td></tr>`
  ).join('');

  card.innerHTML = `
    <div class="invoice-header">
      <div class="invoice-brand">👑 Royal Fashion</div>
      <div class="invoice-brand-sub">Smart Stall POS System</div>
    </div>
    <div class="invoice-meta">
      <div><strong>Bill ID:</strong> ${bill.id}</div>
      <div><strong>Date:</strong> ${bill.date}</div>
      <div><strong>Time:</strong> ${bill.time}</div>
    </div>
    <table class="invoice-table">
      <thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="invoice-total-row">
      <span class="invoice-total-label">GRAND TOTAL</span>
      <span class="invoice-total-amount">₹${bill.total.toLocaleString('en-IN')}</span>
    </div>`;

  // Generate QR Code with bill data
  generateBillQR(bill);

  section.style.display = 'block';

  // Hide the billing empty state
  const emptyState = document.getElementById('billingEmpty');
  if (emptyState) emptyState.style.display = 'none';

  // Auto-switch to Billing tab
  switchPage('billing');
}

/**
 * Generate a QR code linking to the e-bill page.
 * Bill data is base64-encoded in the URL hash.
 * Customer scans → opens ebill.html → sees receipt + download button.
 */
function generateBillQR(bill) {
  const qrContainer = document.getElementById('qrContainer');
  qrContainer.innerHTML = ''; // Clear previous QR

  // Build the URL: ebill.html#<base64 JSON>
  const billJSON = JSON.stringify({
    id: bill.id,
    date: bill.date,
    time: bill.time,
    items: bill.items,
    total: bill.total,
  });
  const encoded = btoa(encodeURIComponent(billJSON));

  // Construct full URL based on current page location
  const basePath = window.location.href.replace(/\/[^/]*$/, '/');
  const ebillUrl = basePath + 'ebill.html#' + encoded;

  try {
    new QRCode(qrContainer, {
      text: ebillUrl,
      width: 180,
      height: 180,
      colorDark: '#2d1054',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.L,
    });
  } catch (e) {
    qrContainer.innerHTML = '<p style="color:var(--text-muted);font-size:0.8rem;">QR generation failed</p>';
  }

  // Also generate downloadable e-bill image
  generateEbillImage(bill);
}

/**
 * Generate a beautiful receipt image using Canvas API.
 * Renders a premium-styled receipt that can be downloaded & shared.
 */
function generateEbillImage(bill) {
  const canvas = document.getElementById('ebillCanvas');
  const ctx = canvas.getContext('2d');

  // ----- Layout constants -----
  const W = 480;                    // canvas width
  const pad = 32;                   // side padding
  const lineH = 28;                 // row height
  const headerH = 100;              // header block
  const metaH = 90;                 // bill ID / date / time
  const tableHeaderH = 36;
  const itemH = bill.items.length * lineH;
  const totalBlockH = 56;
  const footerH = 70;
  const dividerGap = 20;
  const totalH = headerH + metaH + tableHeaderH + itemH + totalBlockH + footerH + dividerGap * 4 + 40;

  canvas.width = W;
  canvas.height = totalH;

  // ----- Background -----
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, totalH);

  // ----- Header gradient -----
  const hGrad = ctx.createLinearGradient(0, 0, W, headerH);
  hGrad.addColorStop(0, '#2d1054');
  hGrad.addColorStop(1, '#6b2fb8');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, W, headerH);

  // Crown + brand
  ctx.fillStyle = '#ffd700';
  ctx.font = 'bold 28px serif';
  ctx.textAlign = 'center';
  ctx.fillText('\u{1F451}', W / 2, 38);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px "Montserrat", sans-serif';
  ctx.fillText('ROYAL FASHION', W / 2, 65);

  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = '11px "Poppins", sans-serif';
  ctx.letterSpacing = '2px';
  ctx.fillText('SMART STALL POS SYSTEM', W / 2, 86);

  // ----- Gold accent line -----
  const goldGrad = ctx.createLinearGradient(pad, headerH, W - pad, headerH);
  goldGrad.addColorStop(0, 'transparent');
  goldGrad.addColorStop(0.2, '#d4a843');
  goldGrad.addColorStop(0.5, '#ffd700');
  goldGrad.addColorStop(0.8, '#d4a843');
  goldGrad.addColorStop(1, 'transparent');
  ctx.strokeStyle = goldGrad;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(pad, headerH + 1);
  ctx.lineTo(W - pad, headerH + 1);
  ctx.stroke();

  // ----- Bill meta -----
  let y = headerH + 28;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#666';
  ctx.font = '12px "Poppins", sans-serif';

  ctx.fillStyle = '#2d1054';
  ctx.font = 'bold 14px "Poppins", sans-serif';
  ctx.fillText('Bill ID:', pad, y);
  ctx.fillStyle = '#333';
  ctx.font = '14px "Poppins", sans-serif';
  ctx.fillText(bill.id, pad + 60, y);
  y += 24;

  ctx.fillStyle = '#2d1054';
  ctx.font = 'bold 14px "Poppins", sans-serif';
  ctx.fillText('Date:', pad, y);
  ctx.fillStyle = '#333';
  ctx.font = '14px "Poppins", sans-serif';
  ctx.fillText(bill.date, pad + 60, y);
  y += 24;

  ctx.fillStyle = '#2d1054';
  ctx.font = 'bold 14px "Poppins", sans-serif';
  ctx.fillText('Time:', pad, y);
  ctx.fillStyle = '#333';
  ctx.font = '14px "Poppins", sans-serif';
  ctx.fillText(bill.time, pad + 60, y);
  y += 28;

  // ----- Divider -----
  function drawDivider(yPos) {
    ctx.strokeStyle = '#e0d4f0';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(pad, yPos);
    ctx.lineTo(W - pad, yPos);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  drawDivider(y);
  y += dividerGap;

  // ----- Table header -----
  ctx.fillStyle = '#f5f0ff';
  ctx.fillRect(pad, y - 4, W - pad * 2, tableHeaderH);

  ctx.fillStyle = '#2d1054';
  ctx.font = 'bold 13px "Poppins", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('ITEM', pad + 10, y + 20);
  ctx.textAlign = 'center';
  ctx.fillText('QTY', W / 2 - 20, y + 20);
  ctx.fillText('PRICE', W / 2 + 50, y + 20);
  ctx.textAlign = 'right';
  ctx.fillText('TOTAL', W - pad - 10, y + 20);
  y += tableHeaderH + 8;

  // ----- Table rows -----
  bill.items.forEach((item, i) => {
    const rowY = y + i * lineH;
    if (i % 2 === 0) {
      ctx.fillStyle = '#faf8ff';
      ctx.fillRect(pad, rowY - 6, W - pad * 2, lineH);
    }
    ctx.fillStyle = '#333';
    ctx.font = '13px "Poppins", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(item.name, pad + 10, rowY + 14);
    ctx.textAlign = 'center';
    ctx.fillText(String(item.qty), W / 2 - 20, rowY + 14);
    ctx.fillText(`Rs.${item.price}`, W / 2 + 50, rowY + 14);
    ctx.textAlign = 'right';
    ctx.fillText(`Rs.${item.subtotal.toLocaleString('en-IN')}`, W - pad - 10, rowY + 14);
  });
  y += itemH + 12;

  // ----- Divider -----
  drawDivider(y);
  y += dividerGap;

  // ----- Grand Total -----
  ctx.fillStyle = '#2d1054';
  ctx.fillRect(pad, y - 4, W - pad * 2, 40);
  // Rounded corners effect
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px "Montserrat", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('GRAND TOTAL', pad + 14, y + 22);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd700';
  ctx.font = 'bold 18px "Montserrat", sans-serif';
  ctx.fillText(`Rs.${bill.total.toLocaleString('en-IN')}`, W - pad - 14, y + 23);
  y += totalBlockH;

  // ----- Footer -----
  ctx.fillStyle = '#999';
  ctx.font = '11px "Poppins", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Thank you for shopping with us!', W / 2, y + 14);
  ctx.fillText('Royal Fashion - Quality you can trust', W / 2, y + 32);

  // ----- Convert to image & display -----
  const dataUrl = canvas.toDataURL('image/png');
  const ebillImg = document.getElementById('ebillImage');
  ebillImg.src = dataUrl;
  document.getElementById('ebillSection').style.display = 'block';

  // Store for download
  ebillImg.dataset.billId = bill.id;
}

/**
 * Download the generated e-bill image as PNG.
 */
function downloadEbill() {
  const ebillImg = document.getElementById('ebillImage');
  if (!ebillImg.src) return;
  const link = document.createElement('a');
  link.download = `Royal_Fashion_${ebillImg.dataset.billId || 'bill'}.png`;
  link.href = ebillImg.src;
  link.click();
}

function printBill() { window.print(); }

// ========================= RESET =========================

function resetAll() {
  if (!confirm('Reset current selling quantities? Total sold & revenue will be preserved.')) return;

  Object.keys(inventoryState).forEach((key) => {
    inventoryState[key].sold = 0; // only reset current batch, keep totalSold
  });

  saveInventoryState();
  renderProducts();
  updateGrandTotal();
  document.getElementById('invoiceSection').style.display = 'none';
  showToast('Current quantities reset. Total sold & revenue preserved.');
}

// ========================= BILL VERIFICATION =========================

function verifyBill() {
  const input = document.getElementById('verifyInput');
  const resultDiv = document.getElementById('verifyResult');
  const billId = input.value.trim();

  if (!billId) {
    resultDiv.innerHTML = '<div class="verify-error">Please enter a Bill ID.</div>';
    return;
  }

  const bills = JSON.parse(localStorage.getItem('rf_bills') || '[]');
  const bill = bills.find((b) => b.id === billId);

  if (!bill) {
    resultDiv.innerHTML = '<div class="verify-error">❌ Bill Not Found! Check the ID and try again.</div>';
    return;
  }

  const rows = bill.items.map((item) =>
    `<tr><td>${item.name}</td><td>${item.qty}</td><td>₹${item.price}</td><td>₹${item.subtotal.toLocaleString('en-IN')}</td></tr>`
  ).join('');

  resultDiv.innerHTML = `
    <div class="invoice-card">
      <div class="invoice-header">
        <div class="invoice-brand">👑 Royal Fashion</div>
        <div class="invoice-brand-sub">Bill Verification</div>
      </div>
      <div class="invoice-meta">
        <div><strong>Bill ID:</strong> ${bill.id}</div>
        <div><strong>Date:</strong> ${bill.date}</div>
        <div><strong>Time:</strong> ${bill.time}</div>
      </div>
      <table class="invoice-table">
        <thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="invoice-total-row">
        <span class="invoice-total-label">GRAND TOTAL</span>
        <span class="invoice-total-amount">₹${bill.total.toLocaleString('en-IN')}</span>
      </div>
    </div>`;
}

// ========================= BILL HISTORY =========================

/** Render all saved bills in the history list (newest first). */
function renderBillHistory() {
  const container = document.getElementById('billHistoryList');
  const badge = document.getElementById('billCountBadge');
  const bills = JSON.parse(localStorage.getItem('rf_bills') || '[]');

  badge.textContent = `${bills.length} bill${bills.length !== 1 ? 's' : ''}`;

  if (bills.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon">📋</span>
        <h3>No Bills Yet</h3>
        <p>Generated bills will appear here.</p>
      </div>`;
    return;
  }

  // Show newest first
  const sorted = [...bills].reverse();

  container.innerHTML = sorted.map((bill, i) => {
    const itemCount = bill.items.reduce((sum, item) => sum + item.qty, 0);
    const rows = bill.items.map((item) =>
      `<tr><td>${item.name}</td><td>${item.qty}</td><td>₹${item.price}</td><td>₹${item.subtotal.toLocaleString('en-IN')}</td></tr>`
    ).join('');

    return `
      <div class="bill-history-card">
        <div class="bh-header" onclick="toggleBillDetail(${i})">
          <div class="bh-info">
            <span class="bh-id">${bill.id}</span>
            <span class="bh-meta">${bill.date} · ${bill.time}</span>
          </div>
          <div class="bh-right">
            <span class="bh-total">₹${bill.total.toLocaleString('en-IN')}</span>
            <span class="bh-items-count">${itemCount} item${itemCount !== 1 ? 's' : ''}</span>
            <span class="bh-toggle" id="bhToggle-${i}">▼</span>
          </div>
        </div>
        <div class="bh-detail" id="bhDetail-${i}" style="display:none;">
          <table class="invoice-table bh-table">
            <thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>`;
  }).join('');
}

/** Toggle bill detail visibility. */
function toggleBillDetail(index) {
  const detail = document.getElementById(`bhDetail-${index}`);
  const toggle = document.getElementById(`bhToggle-${index}`);
  if (detail.style.display === 'none') {
    detail.style.display = 'block';
    toggle.textContent = '▲';
  } else {
    detail.style.display = 'none';
    toggle.textContent = '▼';
  }
}

// ========================= IMAGE UPLOAD =========================

function setupImageUpload() {
  document.getElementById('imageInput').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { showToast('Please upload an image file.'); return; }

    const reader = new FileReader();
    reader.onload = (evt) => {
      showImagePreview(evt.target.result);
      localStorage.setItem('rf_storeImage', evt.target.result);
      showToast('Store logo uploaded!');
    };
    reader.readAsDataURL(file);
  });
}

function showImagePreview(src) {
  const img = document.getElementById('previewImg');
  const placeholder = document.getElementById('uploadPlaceholder');
  img.src = src;
  img.classList.add('active');
  placeholder.classList.add('hidden');
}

function loadImage() {
  const saved = localStorage.getItem('rf_storeImage');
  if (saved) showImagePreview(saved);
}

// ========================= TOAST =========================

function showToast(message) {
  const existing = document.querySelector('.rf-toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.className = 'rf-toast';
  toast.textContent = message;

  Object.assign(toast.style, {
    position: 'fixed', bottom: '24px', left: '50%',
    transform: 'translateX(-50%) translateY(20px)',
    background: 'linear-gradient(135deg, #2d1054, #4a1a8a)',
    color: '#fff', padding: '12px 28px', borderRadius: '14px',
    fontSize: '0.88rem', fontFamily: "'Poppins', sans-serif",
    fontWeight: '500', boxShadow: '0 6px 30px rgba(45, 16, 84, 0.35)',
    zIndex: '9999', opacity: '0',
    transition: 'all 0.35s cubic-bezier(0.4, 0, 0.2, 1)',
    textAlign: 'center', maxWidth: '90vw',
  });

  document.body.appendChild(toast);
  requestAnimationFrame(() => {
    toast.style.opacity = '1';
    toast.style.transform = 'translateX(-50%) translateY(0)';
  });

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(-50%) translateY(20px)';
    setTimeout(() => toast.remove(), 350);
  }, 3000);
}

// ========================= KEYBOARD =========================

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeProductModal();
  if (e.key === 'Enter' && e.target.id === 'newSizeInput') {
    e.preventDefault();
    addSizeToModal();
  }
});
