# 🛍️ ALFALAK ESY BUY - SERVER UPLOAD GUIDE

## الفلك إيزي باي - دليل رفع الموقع

---

## 📁 FILES TO UPLOAD (5 files)

| File          | Size   | Purpose                            |
| ------------- | ------ | ---------------------------------- |
| `index.html`  | ~38 KB | Main page - Home                   |
| `style.css`   | ~25 KB | CSS Part 1 - Layout & Header       |
| `style2.css`  | ~29 KB | CSS Part 2 - Products & Components |
| `products.js` | ~25 KB | All 45+ Product Database           |
| `script.js`   | ~30 KB | All App Functionality              |

**Total Size: ~148 KB** (Very fast loading ⚡)

---

## 🚀 HOW TO UPLOAD TO SERVER

### Option 1: cPanel File Manager (Hosting)

1. Login to your cPanel → **File Manager**
2. Go to `public_html` folder
3. Click **Upload** → Select all 5 files
4. Done! Visit `yourdomain.com`

### Option 2: FTP Upload (FileZilla)

1. Open FileZilla
2. Connect: Host, Username, Password, Port 21
3. Navigate to `public_html`
4. Drag & drop all 5 files
5. Done!

### Option 3: Free Hosting (Netlify)

1. Go to **netlify.com** → Drop & Deploy
2. Drag the **ALFALAK SUPER MARKET** folder
3. Get FREE URL instantly! e.g., `alfalak-esybuy.netlify.app`

### Option 4: GitHub Pages (Free)

1. Create GitHub account
2. New repository: `alfalak-esy-buy`
3. Upload all 5 files
4. Settings → Pages → Deploy from main branch
5. Live at: `yourusername.github.io/alfalak-esy-buy`

---

## ✨ FEATURES INCLUDED

### 🛒 Shopping Features

- [x] Product catalog with 45+ products
- [x] 10 categories (Electronics, Groceries, Fashion, Beauty, Home, Sports, Toys, Books, Automotive)
- [x] Flash Sale section with countdown timer
- [x] Add to Cart with quantity management
- [x] Wishlist (save favorite products)
- [x] Product detail modal popup
- [x] Search with live results
- [x] Sort & Filter (price, rating, stock, discount)
- [x] Grid/List view toggle
- [x] Load More products

### 🎨 UI/UX Features

- [x] Premium animated hero slider (3 slides)
- [x] Dark Mode toggle 🌙
- [x] Arabic/English language toggle 🌍
- [x] Floating cart button
- [x] Smooth animations everywhere
- [x] Mobile responsive (works on phone/tablet/desktop)
- [x] Toast notifications
- [x] Category quick-select icons
- [x] Promo banner grid
- [x] Brand marquee scroll
- [x] Customer testimonials
- [x] App download banner
- [x] Newsletter signup
- [x] Back to top button
- [x] Product share buttons

### 💳 Payment Ready (Display)

- Visa / Mastercard
- Apple Pay
- STC Pay (Saudi)
- Mada

### 🌍 Saudi Market Optimized

- Arabic RTL support
- SAR currency
- Saudi delivery messaging
- Saudi brand awareness

---

## 📱 BETTER THAN NOON/TEMU BECAUSE:

1. ⚡ Faster loading (no heavy frameworks)
2. 🎨 More attractive UI with premium animations
3. 🌙 Dark mode (Noon doesn't have it!)
4. 🗣️ Arabic/English toggle
5. 📱 Better mobile experience
6. 🔍 Smarter search with live results
7. 💫 Glassmorphism & modern design trends

---

**Made with ❤️ for Alfalak Esy Buy | الفلك إيزي باي**

---

## 🧩 Backend Setup (Local Node Server)

1. Open terminal in `ALFALAK SUPER MARKET`.
2. Run `npm install`.
3. Create a database in MySQL named `alfalak_db` or update `.env` to your chosen database name.
4. Copy `.env.example` to `.env` and fill your MySQL credentials.
5. (Optional) Run `mysql -u root < mysql-init.sql` to create the database manually.
6. Run `npm start`.
7. Visit `http://localhost:3000`.

The server provides:
- `POST /api/register` for new user registration
- `POST /api/login` for login by email or phone
- `GET /api/users` to inspect registered users (safe view)
- `GET /api/admin/dashboard` for retailer/admin metrics
- `POST /api/payments/create` for sandbox payment setup
- `POST /api/payments/webhook` for signed webhook verification
- `GET /seller-dashboard` and `/admin` for seller/admin portals

### Marketplace Features
- Seller onboarding and product publishing flow
- 10% platform commission logic (seller payout = total - 10%)
- Admin revenue and payout dashboard
- Test-mode Moyasar/Mada payment scaffolding
- MySQL-backed table creation for sellers, products, orders, commissions, payouts, and payment events

### Membership Card Features
- Unique membership ID and barcode generated automatically
- Member data saved in MySQL database
- Download membership card as PNG from the membership modal

> Note: The server uses a MySQL database and will create the `memberships` table automatically when it starts.
