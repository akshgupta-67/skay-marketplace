require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const QRCode = require('qrcode');
const axios = require('axios');
const path = require('path');

const app = express();
app.use(express.json());
app.use(cors());
app.use(express.static(path.join(__dirname, 'public')));

mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log('✅ MongoDB Connected'))
  .catch(err => console.error('DB Error:', err));

// ==================== MODELS ====================
const userSchema = new mongoose.Schema({
  email: { type: String, unique: true, lowercase: true },
  name: String,
  password: String,
  role: { type: String, enum: ['admin', 'customer', 'shopkeeper'], default: 'customer' },
  authProvider: { type: String, enum: ['local', 'google', 'facebook'], default: 'local' },
  providerId: String
});
userSchema.pre('save', async function(next) {
  if (!this.isModified('password') || !this.password) return next();
  this.password = await bcrypt.hash(this.password, 10);
  next();
});
const User = mongoose.model('User', userSchema);

const productSchema = new mongoose.Schema({
  name: String, price: Number, category: String, icon: String,
  shopkeeperId: String, inStock: { type: Boolean, default: true }
}, { timestamps: true });
const Product = mongoose.model('Product', productSchema);

const couponSchema = new mongoose.Schema({
  code: { type: String, unique: true, uppercase: true },
  discountType: { type: String, enum: ['percentage', 'flat'] },
  discountValue: Number, minOrderAmount: { type: Number, default: 0 },
  expiryDate: Date, usageLimit: { type: Number, default: 0 },
  usageCount: { type: Number, default: 0 }, isActive: { type: Boolean, default: true }
});
const Coupon = mongoose.model('Coupon', couponSchema);

const orderSchema = new mongoose.Schema({
  orderId: { type: String, unique: true },
  customer: { name: String, email: String, phone: String, address: String },
  items: [{ name: String, price: Number, quantity: Number }],
  subtotal: Number, discount: Number, totalAmount: Number,
  paymentMethod: String, upiTransactionId: String,
  paymentStatus: { type: String, default: 'pending' },
  deliveryStatus: { type: String, default: 'pending' },
  trackingId: String, estimatedDelivery: Date,
  createdAt: { type: Date, default: Date.now }
});
const Order = mongoose.model('Order', orderSchema);

// ==================== MIDDLEWARE ====================
const verifyToken = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ message: 'No token' });
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch { res.status(401).json({ message: 'Invalid token' }); }
};
const verifyAdmin = (req, res, next) => {
  if (req.user.role !== 'admin') return res.status(403).json({ message: 'Admin only' });
  next();
};
const verifyShopkeeper = (req, res, next) => {
  if (![' admin', 'shopkeeper'].includes(req.user.role)) return res.status(403).json({ message: 'Shopkeeper only' });
  next();
};

// ==================== AUTH ROUTES ====================
app.post('/api/auth/admin-login', async (req, res) => {
  try {
    const { email, password } = req.body;
    let user = await User.findOne({ email, role: 'admin' });
    if (!user) {
      user = await User.create({ email, password, role: 'admin', authProvider: 'local' });
    } else {
      const match = await bcrypt.compare(password, user.password);
      if (!match) return res.status(400).json({ message: 'Invalid password' });
    }
    const token = jwt.sign({ id: user._id, email: user.email, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { email: user.email, role: user.role, name: user.name } });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

// Google OAuth
app.get('/auth/google/:role', (req, res) => {
  const role = ['customer', 'shopkeeper'].includes(req.params.role) ? req.params.role : 'customer';
  const url = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${process.env.GOOGLE_CLIENT_ID}&redirect_uri=${process.env.APP_URL}/auth/google/callback&response_type=code&scope=email%20profile&state=${role}`;
  res.redirect(url);
});

app.get('/auth/google/callback', async (req, res) => {
  try {
    const { code, state } = req.query;
    const role = state || 'customer';
    const tokenRes = await axios.post('https://oauth2.googleapis.com/token', {
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      code,
      redirect_uri: `${process.env.APP_URL}/auth/google/callback`,
      grant_type: 'authorization_code'
    });
    const userRes = await axios.get('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenRes.data.access_token}` }
    });
    const { email, name, id } = userRes.data;
    let user = await User.findOne({ email });
    if (!user) {
      user = await User.create({ email, name, role, authProvider: 'google', providerId: id });
    }
    const token = jwt.sign({ id: user._id, email: user.email, role: user.role, name: user.name }, process.env.JWT_SECRET, { expiresIn: '7d' });
    res.redirect(`${process.env.APP_URL}/?token=${token}&role=${user.role}`);
  } catch (e) { res.redirect(`${process.env.APP_URL}/?error=google_auth_failed`); }
});

// Facebook OAuth
app.get('/auth/facebook/:role', (req, res) => {
  const role = ['customer', 'shopkeeper'].includes(req.params.role) ? req.params.role : 'customer';
  const url = `https://www.facebook.com/v18.0/dialog/oauth?client_id=${process.env.FACEBOOK_APP_ID}&redirect_uri=${process.env.APP_URL}/auth/facebook/callback&scope=email&state=${role}`;
  res.redirect(url);
});

app.get('/auth/facebook/callback', async (req, res) => {
  try {
    const { code, state } = req.query;
    const role = state || 'customer';
    const tokenRes = await axios.get('https://graph.facebook.com/v18.0/oauth/access_token', {
      params: {
        client_id: process.env.FACEBOOK_APP_ID,
        client_secret: process.env.FACEBOOK_APP_SECRET,
        code,
        redirect_uri: `${process.env.APP_URL}/auth/facebook/callback`
      }
    });
    const userRes = await axios.get('https://graph.facebook.com/me', {
      params: { fields: 'id,name,email', access_token: tokenRes.data.access_token }
    });
    const { email, name, id } = userRes.data;
    let user = await User.findOne({ email });
    if (!user) {
      user = await User.create({ email, name, role, authProvider: 'facebook', providerId: id });
    }
    const token = jwt.sign({ id: user._id, email: user.email, role: user.role, name: user.name }, process.env.JWT_SECRET, { expiresIn: '7d' });
    res.redirect(`${process.env.APP_URL}/?token=${token}&role=${user.role}`);
  } catch (e) { res.redirect(`${process.env.APP_URL}/?error=facebook_auth_failed`); }
});

// ==================== PRODUCTS ====================
app.get('/api/products', async (req, res) => {
  const products = await Product.find({ inStock: true });
  res.json({ success: true, products });
});

app.post('/api/products', verifyToken, verifyShopkeeper, async (req, res) => {
  try {
    const product = await Product.create({ ...req.body, shopkeeperId: req.user.id });
    res.status(201).json({ success: true, product });
  } catch (e) { res.status(400).json({ message: e.message }); }
});

app.put('/api/products/:id', verifyToken, verifyShopkeeper, async (req, res) => {
  try {
    const product = await Product.findOneAndUpdate({ _id: req.params.id, shopkeeperId: req.user.id }, req.body, { new: true });
    if (!product) return res.status(404).json({ message: 'Not found' });
    res.json({ success: true, product });
  } catch (e) { res.status(400).json({ message: e.message }); }
});

app.delete('/api/products/:id', verifyToken, verifyShopkeeper, async (req, res) => {
  await Product.findOneAndDelete({ _id: req.params.id, shopkeeperId: req.user.id });
  res.json({ success: true });
});

app.post('/api/products/seed', verifyToken, verifyAdmin, async (req, res) => {
  const count = await Product.countDocuments();
  if (count > 0) return res.json({ message: 'Already seeded' });
  await Product.insertMany([
    { name: 'Organic Tomatoes', price: 120, category: 'Fresh', icon: 'fa-carrot' },
    { name: 'Handwoven Basket', price: 450, category: 'Home', icon: 'fa-basket-shopping' },
    { name: 'Spice Box Set', price: 899, category: 'Spices', icon: 'fa-mortar-pestle' },
    { name: 'Cotton Kurti', price: 650, category: 'Fashion', icon: 'fa-shirt' },
    { name: 'Fresh Mangoes', price: 300, category: 'Fresh', icon: 'fa-apple-whole' },
    { name: 'Wooden Decor', price: 1200, category: 'Home', icon: 'fa-couch' },
    { name: 'Local Honey', price: 250, category: 'Spices', icon: 'fa-jar' },
    { name: 'Traditional Lamp', price: 550, category: 'Home', icon: 'fa-lightbulb' }
  ]);
  res.json({ message: 'Products added!' });
});

// ==================== COUPONS ====================
app.get('/api/coupons', verifyToken, verifyAdmin, async (req, res) => {
  const coupons = await Coupon.find().sort({ createdAt: -1 });
  res.json({ success: true, coupons });
});

app.post('/api/coupons', verifyToken, verifyAdmin, async (req, res) => {
  try {
    const coupon = await Coupon.create(req.body);
    res.status(201).json({ success: true, coupon });
  } catch (e) { res.status(400).json({ message: e.message }); }
});

app.delete('/api/coupons/:id', verifyToken, verifyAdmin, async (req, res) => {
  await Coupon.findByIdAndDelete(req.params.id);
  res.json({ success: true });
});

app.post('/api/coupons/validate', async (req, res) => {
  try {
    const { code, orderAmount } = req.body;
    const coupon = await Coupon.findOne({ code: code.toUpperCase(), isActive: true });
    if (!coupon) return res.status(400).json({ message: 'Invalid coupon' });
    if (new Date() > new Date(coupon.expiryDate)) return res.status(400).json({ message: 'Expired' });
    if (orderAmount < coupon.minOrderAmount) return res.status(400).json({ message: `Min order ₹${coupon.minOrderAmount}` });
    let discount = coupon.discountType === 'percentage' ? Math.round((orderAmount * coupon.discountValue) / 100) : coupon.discountValue;
    if (discount > orderAmount) discount = orderAmount;
    res.json({ valid: true, discount, coupon: coupon.code });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

// ==================== UPI/FAMPAY PAYMENT ====================
app.post('/api/payment/create-order', async (req, res) => {
  try {
    const { items, customer, couponCode, paymentMethod } = req.body;
    const subtotal = items.reduce((s, i) => s + (i.price * (i.quantity || 1)), 0);
    let discount = 0;
    if (couponCode) {
      const c = await Coupon.findOne({ code: couponCode.toUpperCase(), isActive: true });
      if (c) discount = c.discountType === 'percentage' ? Math.round((subtotal * c.discountValue) / 100) : c.discountValue;
    }
    const total = subtotal - discount;
    const orderId = `SK${Date.now()}`;
    const upiLink = `upi://pay?pa=${encodeURIComponent(process.env.UPI_ID)}&pn=${encodeURIComponent(process.env.UPI_NAME)}&am=${total}&cu=INR&tn=Order_${orderId}`;
    const qrDataUrl = await QRCode.toDataURL(upiLink);
    const order = await Order.create({ orderId, customer, items, subtotal, discount, totalAmount: total, paymentMethod, paymentStatus: 'pending' });
    res.json({ success: true, orderId, upiLink, qrCode: qrDataUrl, amount: total, upiId: process.env.UPI_ID, customerEmail: customer.email });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

app.post('/api/payment/confirm', async (req, res) => {
  try {
    const { orderId, upiTransactionId } = req.body;
    const order = await Order.findOneAndUpdate({ orderId }, { upiTransactionId, paymentStatus: 'success', deliveryStatus: 'confirmed', trackingId: `TRACK${Date.now()}`, estimatedDelivery: new Date(Date.now() + 3*24*60*60*1000) }, { new: true });
    res.json({ success: true, order: { orderId: order.orderId, trackingId: order.trackingId, totalAmount: order.totalAmount, estimatedDelivery: order.estimatedDelivery } });
  } catch (e) { res.status(500).json({ message: e.message }); }
});

app.get('/api/payment/orders', verifyToken, verifyAdmin, async (req, res) => {
  const orders = await Order.find().sort({ createdAt: -1 }).limit(100);
  res.json({ success: true, orders });
});

app.put('/api/payment/order/:orderId/status', verifyToken, verifyAdmin, async (req, res) => {
  const order = await Order.findOneAndUpdate({ orderId: req.params.orderId }, { deliveryStatus: req.body.deliveryStatus }, { new: true });
  res.json({ success: true, order });
});

// ==================== SERVE ====================
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.get('/shopkeeper', (req, res) => res.sendFile(path.join(__dirname, 'public', 'shopkeeper.html')));

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`✅ Skay running on http://localhost:${PORT}`));