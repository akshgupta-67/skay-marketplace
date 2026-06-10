const API_BASE = '';
let cart = JSON.parse(localStorage.getItem('cart')) || [];
let authToken = localStorage.getItem('authToken');
let discountApplied = 0;
let appliedCoupon = null;

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  loadProducts();
  updateCartUI();
  checkAuth();
});

// Load Products
async function loadProducts() {
  try {
    const res = await fetch(`${API_BASE}/api/products`);
    const data = await res.json();
    const grid = document.getElementById('productGrid');
    grid.innerHTML = data.products.map(p => `
      <div class="product-card">
        <div class="product-icon"><i class="fas ${p.icon}"></i></div>
        <div class="product-name">${p.name}</div>
        <div class="product-price">₹${p.price}</div>
        <div class="product-stock">${p.inStock ? '✓ In Stock' : 'Out of Stock'}</div>
        <button class="add-to-cart" onclick="addToCart('${p._id}', '${p.name}', ${p.price})">Add to Cart</button>
      </div>
    `).join('');
  } catch (e) { console.error('Error loading products:', e); }
}

// Add to Cart
function addToCart(id, name, price) {
  const item = cart.find(i => i.id === id);
  if (item) {
    item.quantity++;
  } else {
    cart.push({ id, name, price, quantity: 1 });
  }
  localStorage.setItem('cart', JSON.stringify(cart));
  updateCartUI();
}

// Update Cart UI
function updateCartUI() {
  const cartItems = document.getElementById('cartItems');
  const cartCount = document.getElementById('cartCount');
  
  cartCount.textContent = cart.reduce((s, i) => s + i.quantity, 0);
  
  if (cart.length === 0) {
    cartItems.innerHTML = '<p class="cart-empty">Your cart is empty</p>';
    document.getElementById('cartTotals').style.display = 'none';
  } else {
    cartItems.innerHTML = cart.map(i => `
      <div class="cart-item">
        <div class="cart-item-info">
          <div class="cart-item-name">${i.name}</div>
          <div class="cart-item-price">₹${i.price} x ${i.quantity}</div>
        </div>
        <div class="cart-item-qty">
          <button class="qty-btn" onclick="updateQty('${i.id}', -1)">-</button>
          <span>${i.quantity}</span>
          <button class="qty-btn" onclick="updateQty('${i.id}', 1)">+</button>
        </div>
        <span class="remove-btn" onclick="removeFromCart('${i.id}')">×</span>
      </div>
    `).join('');
    
    const subtotal = cart.reduce((s, i) => s + (i.price * i.quantity), 0);
    const total = subtotal - discountApplied;
    
    document.getElementById('subtotal').textContent = `₹${subtotal}`;
    document.getElementById('total').textContent = `₹${Math.max(0, total)}`;
    
    if (discountApplied > 0) {
      document.getElementById('discountRow').style.display = 'flex';
      document.getElementById('discount').textContent = `-₹${discountApplied}`;
    } else {
      document.getElementById('discountRow').style.display = 'none';
    }
    
    document.getElementById('cartTotals').style.display = 'block';
  }
}

// Update Quantity
function updateQty(id, change) {
  const item = cart.find(i => i.id === id);
  if (item) {
    item.quantity += change;
    if (item.quantity <= 0) removeFromCart(id);
    else {
      localStorage.setItem('cart', JSON.stringify(cart));
      updateCartUI();
    }
  }
}

// Remove from Cart
function removeFromCart(id) {
  cart = cart.filter(i => i.id !== id);
  localStorage.setItem('cart', JSON.stringify(cart));
  updateCartUI();
}

// Toggle Cart
function toggleCart(e) {
  if (e) e.preventDefault();
  document.getElementById('cartOverlay').classList.toggle('show');
  document.getElementById('cartSidebar').classList.toggle('show');
}

// Checkout
function openCheckout() {
  if (cart.length === 0) { alert('Cart is empty'); return; }
  toggleCart();
  document.getElementById('checkoutOverlay').classList.add('show');
  document.getElementById('checkoutModal').classList.add('show');
}

function closeCheckout() {
  document.getElementById('checkoutOverlay').classList.remove('show');
  document.getElementById('checkoutModal').classList.remove('show');
}

// Apply Coupon
async function applyCoupon() {
  const code = document.getElementById('couponCode').value;
  const subtotal = cart.reduce((s, i) => s + (i.price * i.quantity), 0);
  
  if (!code) { alert('Enter coupon code'); return; }
  
  try {
    const res = await fetch(`${API_BASE}/api/coupons/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, orderAmount: subtotal })
    });
    const data = await res.json();
    
    if (data.valid) {
      discountApplied = data.discount;
      appliedCoupon = data.coupon;
      const msg = document.getElementById('couponMsg');
      msg.textContent = `✓ Coupon applied! Discount: ₹${data.discount}`;
      msg.className = 'success';
      updateCartUI();
    } else {
      const msg = document.getElementById('couponMsg');
      msg.textContent = data.message;
      msg.className = 'error';
    }
  } catch (e) { alert('Error: ' + e.message); }
}

// Submit Checkout
async function submitCheckout(e) {
  e.preventDefault();
  
  const customer = {
    name: document.getElementById('custName').value,
    email: document.getElementById('custEmail').value,
    phone: document.getElementById('custPhone').value,
    address: document.getElementById('custAddress').value
  };
  
  try {
    const res = await fetch(`${API_BASE}/api/payment/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: cart,
        customer,
        couponCode: appliedCoupon,
        paymentMethod: document.querySelector('input[name="method"]:checked').value
      })
    });
    const data = await res.json();
    
    closeCheckout();
    openPayment(data);
  } catch (e) { alert('Error: ' + e.message); }
}

// Payment Modal
function openPayment(orderData) {
  document.getElementById('qrCode').src = orderData.qrCode;
  document.getElementById('payAmount').textContent = orderData.amount;
  document.getElementById('upiIdDisplay').textContent = orderData.upiId;
  document.getElementById('upiPayBtn').href = orderData.upiLink;
  document.getElementById('paymentOverlay').classList.add('show');
  document.getElementById('paymentModal').classList.add('show');
  
  window.currentOrder = orderData;
}

function closePayment() {
  document.getElementById('paymentOverlay').classList.remove('show');
  document.getElementById('paymentModal').classList.remove('show');
}

// Confirm Payment
async function confirmPayment() {
  const txnId = document.getElementById('txnId').value;
  if (!txnId) { alert('Enter UPI Transaction ID'); return; }
  
  try {
    const res = await fetch(`${API_BASE}/api/payment/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: window.currentOrder.orderId, upiTransactionId: txnId })
    });
    const data = await res.json();
    
    closePayment();
    showSuccess(data.order);
    cart = [];
    discountApplied = 0;
    appliedCoupon = null;
    localStorage.clear();
    updateCartUI();
  } catch (e) { alert('Error: ' + e.message); }
}

// Success
function showSuccess(order) {
  const msg = `Order #${order.orderId}\nTracking: ${order.trackingId}\nTotal: ₹${order.totalAmount}\nDelivery: ${new Date(order.estimatedDelivery).toLocaleDateString()}`;
  document.getElementById('successMsg').textContent = msg;
  document.getElementById('successModal').style.display = 'flex';
}

// Auth
function checkAuth() {
  const token = new URLSearchParams(window.location.search).get('token');
  if (token) {
    localStorage.setItem('authToken', token);
    authToken = token;
    window.history.replaceState({}, document.title, window.location.pathname);
  }
  
  if (authToken) {
    document.getElementById('authLinks').style.display = 'none';
    document.getElementById('userMenu').style.display = 'flex';
    document.getElementById('userName').textContent = localStorage.getItem('userName') || 'User';
  }
}

function logout() {
  localStorage.clear();
  window.location.reload();
}