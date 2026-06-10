# Skay - Fresh & Local Marketplace

⚡ A full-stack e-commerce platform for selling fresh and local products with UPI/FamPay integration.

## 🎯 Features

✅ **User Authentication**
- Local login, Google OAuth, Facebook OAuth
- Role-based access (Admin, Customer, Shopkeeper)

✅ **Product Management**
- Browse products by category
- Shopkeepers can manage their products
- Stock management

✅ **Shopping Cart**
- Add/remove items
- Quantity management
- Real-time calculations

✅ **Payment Integration**
- UPI/FamPay payment gateway
- QR code generation for easy scanning
- Transaction ID tracking

✅ **Coupon System**
- Percentage and flat discounts
- Minimum order validation
- Expiry date management

✅ **Order Management**
- Real-time order tracking
- Delivery status updates
- Admin dashboard

✅ **Responsive Design**
- Mobile-first approach
- Works on all devices

## 📦 Tech Stack

- **Backend**: Node.js + Express
- **Database**: MongoDB
- **Frontend**: HTML5, CSS3, JavaScript (Vanilla)
- **Authentication**: JWT, OAuth 2.0
- **Payment**: UPI Integration
- **QR Code**: qrcode.js

## ⚙️ Installation

1. **Install dependencies**
```bash
npm install
```

2. **Configure .env**
```env
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/skay
JWT_SECRET=your_secret_key
UPI_ID=your_upi_id
GOOGLE_CLIENT_ID=your_google_client_id
FACEBOOK_APP_ID=your_facebook_app_id
```

3. **Start MongoDB**
```bash
mongod
```

4. **Run the server**
```bash
npm start
```

5. **Access the app**
- Customer: http://localhost:5000
- Admin: http://localhost:5000/admin
- Shopkeeper: http://localhost:5000/shopkeeper

## 🔐 Admin Login
- Email: deadpool543poll@gmail.com
- Password: @ks#4023

## 📱 UPI Payment
- Customers can pay via UPI/FamPay
- Scan QR code or tap UPI link
- Automatic order confirmation on payment

## 📞 Contact
- Email: deadpool543poll@gmail.com
- Phone: +91-9876-543-210

---

**Made with ❤️ by Aksh Gupta**