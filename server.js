require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');
const catalogueProducts = require('./products');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const app = express();
const appRoot = __dirname;
const dataDir = path.join(appRoot, 'data');
const storagePath = path.join(dataDir, 'marketplace.json');

const defaultStore = {
  users: [],
  sellers: [],
  products: [],
  orders: [],
  commissions: [],
  payouts: [],
  paymentEvents: [],
  sellerApplications: [],
  approvals: []
};

const dbConfig = {
  host: process.env.DB_HOST || process.env.MYSQL_HOST || 'localhost',
  port: Number(process.env.DB_PORT || process.env.MYSQL_PORT || 3306),
  user: process.env.DB_USER || process.env.MYSQL_USER || 'root',
  password: process.env.DB_PASSWORD || process.env.MYSQL_PASSWORD || '',
  database: process.env.DB_NAME || process.env.MYSQL_DATABASE || 'alfalak_db',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4'
};

let mysqlPool = null;
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const SESSION_SECRET = process.env.SESSION_SECRET || (process.env.NODE_ENV === 'production' ? '' : crypto.randomBytes(32).toString('hex'));
function readCookie(req, name) {
  const entry = String(req.headers.cookie || '').split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : '';
}
function signSession(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${signature}`;
}
function verifySession(token) {
  try {
    if (!SESSION_SECRET || !token) return null;
    const [body, signature] = token.split('.');
    if (!body || !signature) return null;
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest();
    const supplied = Buffer.from(signature, 'base64url');
    if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) return null;
    const session = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return session.exp > Date.now() ? session : null;
  } catch (_) { return null; }
}
function requireAuth(req, res, next) {
  const session = verifySession(readCookie(req, 'alfalak_session'));
  if (!session) return res.status(401).json({ success: false, message: 'Please sign in to continue.' });
  req.auth = session;
  next();
}
function requireRole(...roles) {
  return (req, res, next) => requireAuth(req, res, () => {
    if (!roles.includes(req.auth.role)) return res.status(403).json({ success: false, message: 'You do not have permission to perform this action.' });
    next();
  });
}


function ensureDataDir() {
  fs.mkdirSync(dataDir, { recursive: true });
}

function readStore() {
  try {
   ensureDataDir();
   if (!fs.existsSync(storagePath)) {
     fs.writeFileSync(storagePath, JSON.stringify(defaultStore, null, 2));
     return JSON.parse(JSON.stringify(defaultStore));
   }

   const raw = fs.readFileSync(storagePath, 'utf8');
   const parsed = JSON.parse(raw);
   return parsed && typeof parsed === 'object' ? { ...defaultStore, ...parsed } : JSON.parse(JSON.stringify(defaultStore));
  } catch (error) {
   return JSON.parse(JSON.stringify(defaultStore));
  }
}

function writeStore(store) {
  ensureDataDir();
  fs.writeFileSync(storagePath, JSON.stringify(store, null, 2));
}

async function ensureSeedAccounts() {
  // Never ship predictable demo credentials. Provision the first administrator through deployment secrets.
  const email = String(process.env.ALFALAK_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.ALFALAK_ADMIN_PASSWORD || '');
  if (!email || password.length < 12) {
    if (process.env.NODE_ENV === 'production') throw new Error('Set ALFALAK_ADMIN_EMAIL and an ALFALAK_ADMIN_PASSWORD of at least 12 characters.');
    return;
  }
  const [rows] = mysqlPool
    ? await mysqlPool.query('SELECT id FROM users WHERE email = ? LIMIT 1', [email])
    : [readStore().users.filter((user) => String(user.email || '').toLowerCase() === email)];
  if (rows.length) return;
  const passwordHash = await bcrypt.hash(password, 12);
  const user = { name: 'Alfalak Administrator', email, phone: '', passwordHash, role: 'admin', status: 'active', createdAt: new Date().toISOString() };
  if (mysqlPool) {
    await mysqlPool.execute('INSERT INTO users (name, email, phone, passwordHash, role, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, NOW())', [user.name, user.email, user.phone, user.passwordHash, user.role, user.status]);
  } else {
    const store = readStore();
    store.users = [{ ...user, id: 'admin-' + crypto.randomUUID() }, ...(store.users || [])];
    writeStore(store);
  }
}

function toNumber(value, fallback = 0) {
  const result = Number(value);
  return Number.isFinite(result) ? result : fallback;
}

function computeCommission(amount) {
  return Number((toNumber(amount) * 0.1).toFixed(2));
}

async function initDatabase() {
  const shouldUseMysql = Boolean(process.env.MYSQL_ENABLE || process.env.DB_NAME || process.env.MYSQL_DATABASE);
  if (!shouldUseMysql) {
   console.log('MySQL not configured; using JSON marketplace store.');
   return null;
  }

  try {
   mysqlPool = mysql.createPool(dbConfig);
   const connection = await mysqlPool.getConnection();

   const schema = `
     CREATE TABLE IF NOT EXISTS users (
       id INT AUTO_INCREMENT PRIMARY KEY,
       name VARCHAR(255) NOT NULL,
       email VARCHAR(255) UNIQUE NOT NULL,
       phone VARCHAR(50),
       passwordHash VARCHAR(255) NOT NULL,
       role VARCHAR(40) DEFAULT 'customer',
       status VARCHAR(40) DEFAULT 'active',
       sellerId INT NULL,
       createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

     CREATE TABLE IF NOT EXISTS seller_applications (
       id INT AUTO_INCREMENT PRIMARY KEY,
       name VARCHAR(255) NOT NULL,
       email VARCHAR(255) NOT NULL,
       phone VARCHAR(50),
       country VARCHAR(100),
       businessType VARCHAR(80),
       status VARCHAR(40) DEFAULT 'pending',
       approved BOOLEAN DEFAULT FALSE,
       createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

     CREATE TABLE IF NOT EXISTS sellers (
       id INT AUTO_INCREMENT PRIMARY KEY,
       name VARCHAR(255) NOT NULL,
       email VARCHAR(255) UNIQUE NOT NULL,
       phone VARCHAR(50),
       status VARCHAR(40) DEFAULT 'active',
       commissionRate DECIMAL(5,2) DEFAULT 10.00,
       country VARCHAR(100),
       businessType VARCHAR(80) DEFAULT 'general',
       createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
 
     CREATE TABLE IF NOT EXISTS products (
       id INT AUTO_INCREMENT PRIMARY KEY,
       sellerId INT NOT NULL,
       name VARCHAR(255) NOT NULL,
       sku VARCHAR(100) UNIQUE,
       category VARCHAR(80),
       price DECIMAL(10,2) NOT NULL,
       stock INT DEFAULT 0,
       image VARCHAR(500),
       status VARCHAR(40) DEFAULT 'published',
       createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
       FOREIGN KEY (sellerId) REFERENCES sellers(id) ON DELETE CASCADE
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

     CREATE TABLE IF NOT EXISTS orders (
       id INT AUTO_INCREMENT PRIMARY KEY,
       orderCode VARCHAR(32) UNIQUE,
       userId VARCHAR(64),
       trackingHistory JSON,
       customerName VARCHAR(255),
       customerPhone VARCHAR(50),
       customerAddress VARCHAR(500),
       paymentMethod VARCHAR(80) DEFAULT 'Moyasar',
       items JSON NOT NULL,
       subtotal DECIMAL(10,2) NOT NULL,
       commissionAmount DECIMAL(10,2) NOT NULL,
       sellerPayout DECIMAL(10,2) NOT NULL,
       status VARCHAR(50) DEFAULT 'pending',
       createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

     CREATE TABLE IF NOT EXISTS commissions (
       id INT AUTO_INCREMENT PRIMARY KEY,
       sellerId INT NOT NULL,
       orderId INT,
       amount DECIMAL(10,2) NOT NULL,
       rate DECIMAL(5,2) DEFAULT 10.00,
       status VARCHAR(40) DEFAULT 'pending',
       createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
       FOREIGN KEY (sellerId) REFERENCES sellers(id) ON DELETE CASCADE
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

     CREATE TABLE IF NOT EXISTS payouts (
       id INT AUTO_INCREMENT PRIMARY KEY,
       sellerId INT NOT NULL,
       amount DECIMAL(10,2) NOT NULL,
       status VARCHAR(40) DEFAULT 'pending',
       createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
       FOREIGN KEY (sellerId) REFERENCES sellers(id) ON DELETE CASCADE
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

     CREATE TABLE IF NOT EXISTS payment_events (
       id INT AUTO_INCREMENT PRIMARY KEY,
       provider VARCHAR(50) DEFAULT 'moyasar',
       paymentId VARCHAR(120),
       eventType VARCHAR(80),
       payload JSON,
       status VARCHAR(40) DEFAULT 'received',
       createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

     CREATE TABLE IF NOT EXISTS catalogue_inventory (
       productId VARCHAR(64) PRIMARY KEY,
       stock INT NOT NULL DEFAULT 0,
       updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
   `;

   await connection.query(schema);
   // Backward-compatible migration for databases created before seller account linking.
   try { await connection.query('ALTER TABLE users ADD COLUMN sellerId INT NULL'); }
   catch (migrationError) {
     if (!/duplicate column|already exists/i.test(String(migrationError.message || ''))) throw migrationError;
   }
   for (const [column, definition] of [['userId', 'VARCHAR(64) NULL'], ['trackingHistory', 'JSON NULL']]) {
     try { await connection.query(`ALTER TABLE orders ADD COLUMN ${column} ${definition}`); }
     catch (migrationError) {
       if (!/duplicate column|already exists/i.test(String(migrationError.message || ''))) throw migrationError;
     }
   }
   for (const [column, definition] of [['country', 'VARCHAR(100) NULL'], ['businessType', "VARCHAR(80) DEFAULT 'general'"]]) {
     try { await connection.query(`ALTER TABLE sellers ADD COLUMN ${column} ${definition}`); }
     catch (migrationError) {
       if (!/duplicate column|already exists/i.test(String(migrationError.message || ''))) throw migrationError;
     }
   }
   for (const product of catalogueProducts) {
     await connection.execute(
       'INSERT IGNORE INTO catalogue_inventory (productId, stock) VALUES (?, ?)',
       [String(product.id), Math.max(0, toNumber(product.stock, 0))]
     );
   }
   connection.release();
   console.log('MySQL marketplace tables ready.');
   return mysqlPool;
  } catch (error) {
   console.error('MySQL initialization failed:', error.message);
   if (process.env.NODE_ENV === 'production') throw error;
   console.warn('Using local JSON storage for development only.');
   return null;
  }
}

function serializeOrderPayload(order) {
  return {
   id: order.id || `ord-${Date.now()}`,
   userId: order.userId || '',
   orderCode: order.orderCode || `ALF-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
   customerName: order.customerName || 'Guest Customer',
   customerPhone: order.customerPhone || '',
   customerAddress: order.customerAddress || '',
  latitude: order.latitude || order.deliveryLatitude || '',
  longitude: order.longitude || order.deliveryLongitude || '',
   paymentMethod: order.paymentMethod || 'Moyasar',
   items: Array.isArray(order.items) ? order.items : [],
   subtotal: toNumber(order.subtotal, 0),
   commissionAmount: toNumber(order.commissionAmount, 0),
   sellerPayout: toNumber(order.sellerPayout, 0),
   status: order.status || 'pending',
   createdAt: order.createdAt || new Date().toISOString()
  };
}

function getSeedSellerRecordFromUser(user) {
  if (!user) return null;
  return {
   id: user.sellerId || user.id || 'seller-demo',
   name: user.name || 'Seller Store',
   email: user.email || '',
   phone: user.phone || '',
   status: user.status || 'active',
   businessType: 'general',
   country: 'Saudi Arabia',
   commissionRate: 10,
   createdAt: user.createdAt || new Date().toISOString()
  };
}

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, ...safeUser } = user;
  return safeUser;
}

function normalizeOrderStatus(value) {
  const mapping = {
    pending: 'pending',
    confirmed: 'confirmed',
    processing: 'processing',
    packed: 'processing',
    shipped: 'out_for_delivery',
    'out for delivery': 'out_for_delivery',
    out_for_delivery: 'out_for_delivery',
    delivered: 'delivered',
    cancelled: 'cancelled',
    completed: 'delivered'
  };
  const normalized = String(value || 'pending').trim().toLowerCase().replace(/\s+/g, '_');
  return mapping[normalized] || normalized || 'pending';
}

function getUserSearchValue(payload) {
  return String(payload?.identifier || payload?.email || payload?.phone || payload?.username || '').trim().toLowerCase();
}

const allowedOrigins = String(process.env.ALLOWED_ORIGINS || '').split(',').map((value) => value.trim()).filter(Boolean);
if (allowedOrigins.length) app.use(cors({ origin: (origin, callback) => callback(null, !origin || allowedOrigins.includes(origin)), credentials: true }));
app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : false);
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false, crossOriginResourcePolicy: false }));
app.use(express.json({ limit: '2mb', verify: (req, res, buffer) => {
  if (req.originalUrl.startsWith('/api/payments/webhook')) req.rawBody = Buffer.from(buffer);
} }));
const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false });
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false });
app.use('/api/', apiLimiter);
app.use('/api/login', authLimiter);
app.use('/api/register', authLimiter);
app.use('/api/users', requireRole('admin'));
app.use('/api/admin', requireRole('admin'));
app.use('/api/dashboard/summary', requireRole('admin'));
app.use('/api/seller/applications', requireRole('admin'));
app.use('/api/sellers', requireRole('admin'));
app.use('/api/order-tracking', requireRole('admin'));
app.use('/api/products', (req, res, next) => {
  if (req.method === 'GET') return next();
  return requireRole('admin', 'seller')(req, res, next);
});
app.use('/api/orders', (req, res, next) => {
  if (req.method === 'GET' && req.path.startsWith('/history/')) return requireAuth(req, res, () => {
    const requested = decodeURIComponent(req.path.slice('/history/'.length)).toLowerCase();
    if (requested !== String(req.auth.userId).toLowerCase() && requested !== String(req.auth.phone || '').toLowerCase()) return res.status(403).json({ success: false, message: 'You can only view your own orders.' });
    next();
  });
  if (req.method === 'POST') return requireRole('customer')(req, res, next);
  return requireRole('admin')(req, res, next);
});
app.use('/api/seller/:sellerId/profile', (req, res, next) => requireAuth(req, res, () => {
  if (req.auth.role === 'admin' || String(req.auth.sellerId || '') === String(req.params.sellerId) || String(req.auth.email || '').toLowerCase() === String(req.params.sellerId).toLowerCase()) return next();
  return res.status(403).json({ success: false, message: 'You can only manage your own seller profile.' });
}));
app.use('/api/seller/:sellerId/dashboard', (req, res, next) => requireAuth(req, res, () => {
  if (req.auth.role === 'admin' || (req.auth.role === 'seller' && String(req.auth.sellerId || '') === String(req.params.sellerId))) return next();
  return res.status(403).json({ success: false, message: 'You can only view your own seller dashboard.' });
}));
app.use('/api/payments/webhook', express.raw({ type: 'application/json' }));
app.use(express.static(path.join(__dirname)));

app.get('/health', (req, res) => {
  res.json({
   status: 'ok',
   mode: process.env.MOYASAR_MODE || 'test',
   database: mysqlPool ? 'mysql' : 'json',
   timestamp: new Date().toISOString()
  });
});

app.post('/api/register', async (req, res) => {
 try {
   const payload = req.body || {};
   const name = String(payload.name || '').trim();
   let email = String(payload.email || '').trim().toLowerCase();
   const phone = String(payload.phone || '').trim();
   const password = String(payload.password || '');
   // Public registration is customer-only. Seller accounts require approval; admin accounts are provisioned privately.
   const role = 'customer';

   if (!name || (!email && !phone) || !password) {
     return res.status(400).json({ success: false, message: 'Name, email or phone, and password are required.' });
   }

   if (!email && phone) {
     email = `${phone.replace(/\D+/g, '') || 'customer'}@alfalak.local`;
   }

   if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !email.endsWith('@alfalak.local')) {
     return res.status(400).json({ success: false, message: 'Enter a valid email address.' });
   }

   if (mysqlPool) {
     const [existingRows] = await mysqlPool.query('SELECT id FROM users WHERE email = ? OR phone = ? LIMIT 1', [email, phone || null]);
     if (existingRows.length) {
       return res.status(409).json({ success: false, message: 'A user with this email or phone already exists.' });
     }
     const passwordHash = await bcrypt.hash(password, 10);
     const [result] = await mysqlPool.execute(
       'INSERT INTO users (name, email, phone, passwordHash, role, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, NOW())',
       [name, email, phone, passwordHash, role, 'active']
     );

     const user = {
       id: result.insertId, name, email, phone, role, sellerId: '',
       status: 'active', createdAt: new Date().toISOString()
     };
     const token = signSession({ userId: user.id, role: user.role, sellerId: '', email: user.email, phone: user.phone, exp: Date.now() + SESSION_TTL_MS });
     const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
     res.setHeader('Set-Cookie', `alfalak_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secure}`);
     return res.status(201).json({ success: true, user: sanitizeUser(user), message: 'Registration successful.' });
   }

   const store = readStore();
   const existingUser = (store.users || []).find((user) => user.email === email || (phone && user.phone === phone));
   if (existingUser) {
     return res.status(409).json({ success: false, message: 'A user with this email or phone already exists.' });
   }

   const user = {
     id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
     name,
     email,
     phone,
     passwordHash: await bcrypt.hash(password, 10),
     role,
     sellerId: payload.sellerId || (role === 'seller' ? `seller-${Date.now()}` : ''),
     status: 'active',
     createdAt: new Date().toISOString()
   };
   store.users = [user, ...(store.users || [])];
   writeStore(store);
   const token = signSession({ userId: user.id, role: user.role, sellerId: '', email: user.email, phone: user.phone, exp: Date.now() + SESSION_TTL_MS });
   const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
   res.setHeader('Set-Cookie', `alfalak_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secure}`);
   return res.status(201).json({ success: true, user: sanitizeUser(user), message: 'Registration successful.' });
 } catch (error) {
   return res.status(500).json({ success: false, message: 'Unable to complete registration.', error: error.message });
 }
});

app.post('/api/login', async (req, res) => {
 try {
   const payload = req.body || {};
   const credential = getUserSearchValue(payload);
   const password = String(payload.password || '');

   if (!credential || !password) {
     return res.status(400).json({ success: false, message: 'Email/phone and password are required.' });
   }

   let user = null;
   if (mysqlPool) {
     const [rows] = await mysqlPool.query(
       'SELECT * FROM users WHERE email = ? OR phone = ? LIMIT 1',
       [credential, credential]
     );
     user = rows && rows[0] ? rows[0] : null;
   } else {
     const store = readStore();
     user = (store.users || []).find((entry) => entry.email === credential || entry.phone === credential || entry.phone === payload.phone);
   }

   if (!user || !user.passwordHash) {
     return res.status(401).json({ success: false, message: 'Invalid credentials.' });
   }

   const isValid = await bcrypt.compare(password, user.passwordHash);
   if (!isValid) {
     return res.status(401).json({ success: false, message: 'Invalid credentials.' });
   }

   if (String(user.status || 'active').toLowerCase() !== 'active') return res.status(403).json({ success: false, message: 'This account is not active.' });
   const safeUser = sanitizeUser(user);
   const token = signSession({ userId: safeUser.id, role: safeUser.role || 'customer', sellerId: safeUser.sellerId || '', email: safeUser.email || '', phone: safeUser.phone || '', exp: Date.now() + SESSION_TTL_MS });
   const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
   res.setHeader('Set-Cookie', `alfalak_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secure}`);
   return res.json({ success: true, user: safeUser, message: 'Login successful.' });
 } catch (error) {
   return res.status(500).json({ success: false, message: 'Unable to complete login.', error: error.message });
 }
});

app.post('/api/logout', (req, res) => {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `alfalak_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
  return res.json({ success: true, message: 'Signed out.' });
});

app.get('/api/users', async (req, res) => {
 try {
   if (mysqlPool) {
     const [rows] = await mysqlPool.query('SELECT id, name, email, phone, role, status, createdAt FROM users ORDER BY createdAt DESC');
     return res.json(rows);
   }

   const store = readStore();
   return res.json((store.users || []).map((user) => sanitizeUser(user)));
 } catch (error) {
   return res.status(500).json({ success: false, message: 'Unable to load users.', error: error.message });
 }
});

app.post('/api/seller/apply', requireAuth, async (req, res) => {
 try {
   if (req.auth.role !== 'customer') return res.status(403).json({ success: false, message: 'Only customer accounts can apply to become sellers.' });
   const name = String(req.body?.name || req.body?.storeName || '').trim();
   const email = String(req.auth.email || '').trim().toLowerCase();
   const phone = String(req.body?.phone || req.auth.phone || '').trim();
   const country = String(req.body?.country || 'Saudi Arabia').trim();
   const businessType = String(req.body?.businessType || 'general').trim();
   if (!name || !email) return res.status(400).json({ success: false, message: 'Store name and a verified account email are required.' });

   if (mysqlPool) {
     const [existing] = await mysqlPool.execute(
       "SELECT id FROM seller_applications WHERE email = ? AND status IN ('pending', 'approved') LIMIT 1", [email]
     );
     if (existing.length) return res.status(409).json({ success: false, message: 'A seller application already exists for this account.' });
     const [result] = await mysqlPool.execute(
       'INSERT INTO seller_applications (name, email, phone, country, businessType, status, approved, createdAt) VALUES (?, ?, ?, ?, ?, ?, FALSE, NOW())',
       [name, email, phone, country, businessType, 'pending']
     );
     return res.status(201).json({ success: true, application: { id: result.insertId, name, email, phone, country, businessType, status: 'pending', approved: false }, message: 'Seller application submitted successfully.' });
   }

   const store = readStore();
   const duplicate = (store.sellerApplications || []).some((item) => String(item.email).toLowerCase() === email && ['pending', 'approved'].includes(String(item.status).toLowerCase()));
   if (duplicate) return res.status(409).json({ success: false, message: 'A seller application already exists for this account.' });
   const application = { id: `seller-app-${crypto.randomUUID()}`, name, email, phone, country, businessType, status: 'pending', approved: false, createdAt: new Date().toISOString() };
   store.sellerApplications = [application, ...(store.sellerApplications || [])];
   writeStore(store);
   return res.status(201).json({ success: true, application, message: 'Seller application submitted successfully.' });
 } catch (error) {
   return res.status(500).json({ success: false, message: 'Unable to submit seller application.', error: error.message });
 }
});

app.get('/api/seller/applications', async (req, res) => {
 try {
   if (mysqlPool) {
     const [rows] = await mysqlPool.query('SELECT * FROM seller_applications ORDER BY createdAt DESC');
     return res.json(rows);
   }
   return res.json(readStore().sellerApplications || []);
 } catch (error) {
   return res.status(500).json({ success: false, message: 'Unable to load seller applications.', error: error.message });
 }
});

app.post('/api/seller/applications/:id/approve', async (req, res) => {
 try {
   const { id } = req.params;
   if (mysqlPool) {
     const connection = await mysqlPool.getConnection();
     try {
       await connection.beginTransaction();
       const [apps] = await connection.execute('SELECT * FROM seller_applications WHERE id = ? FOR UPDATE', [id]);
       if (!apps.length) { await connection.rollback(); return res.status(404).json({ success: false, message: 'Seller application not found.' }); }
       const application = apps[0];
       if (String(application.status).toLowerCase() === 'approved') { await connection.rollback(); return res.status(409).json({ success: false, message: 'Seller application is already approved.' }); }
       const [users] = await connection.execute('SELECT id, role FROM users WHERE email = ? LIMIT 1 FOR UPDATE', [String(application.email).toLowerCase()]);
       if (!users.length) { await connection.rollback(); return res.status(409).json({ success: false, message: 'The applicant must create a customer account before approval.' }); }
       const [existingSeller] = await connection.execute('SELECT id FROM sellers WHERE email = ? LIMIT 1', [application.email]);
       let sellerId;
       if (existingSeller.length) sellerId = existingSeller[0].id;
       else {
         const [created] = await connection.execute(
           'INSERT INTO sellers (name, email, phone, status, commissionRate, createdAt) VALUES (?, ?, ?, ?, ?, NOW())',
           [application.name, application.email, application.phone || '', 'active', 10]
         );
         sellerId = created.insertId;
       }
       await connection.execute("UPDATE users SET role = 'seller', sellerId = ? WHERE id = ?", [sellerId, users[0].id]);
       await connection.execute("UPDATE seller_applications SET status = 'approved', approved = TRUE WHERE id = ?", [id]);
       await connection.commit();
       return res.json({ success: true, seller: { id: sellerId, name: application.name, email: application.email, phone: application.phone, status: 'active', commissionRate: 10 }, message: 'Seller approved. Ask the seller to sign in again to refresh their permissions.' });
     } catch (error) { await connection.rollback(); throw error; }
     finally { connection.release(); }
   }
   const store = readStore();
   const application = (store.sellerApplications || []).find((item) => String(item.id) === String(id));
   if (!application) return res.status(404).json({ success: false, message: 'Seller application not found.' });
   const user = (store.users || []).find((item) => String(item.email || '').toLowerCase() === String(application.email).toLowerCase());
   if (!user) return res.status(409).json({ success: false, message: 'The applicant must create a customer account before approval.' });
   let seller = (store.sellers || []).find((item) => String(item.email || '').toLowerCase() === String(application.email).toLowerCase());
   if (!seller) {
     seller = { id: `seller-${crypto.randomUUID()}`, name: application.name, email: application.email, phone: application.phone, status: 'active', commissionRate: 10, createdAt: new Date().toISOString() };
     store.sellers = [seller, ...(store.sellers || [])];
   }
   user.role = 'seller'; user.sellerId = seller.id;
   application.status = 'approved'; application.approved = true; application.approvedAt = new Date().toISOString();
   writeStore(store);
   return res.json({ success: true, seller, application, message: 'Seller approved. Ask the seller to sign in again to refresh their permissions.' });
 } catch (error) {
   return res.status(500).json({ success: false, message: 'Unable to approve seller.', error: error.message });
 }
});

app.patch('/api/products/:id/approve', async (req, res) => {
 try {
   const { id } = req.params;
   const store = readStore();
   const product = (store.products || []).find((item) => String(item.id) === String(id));

   if (!product) {
     return res.status(404).json({ success: false, message: 'Product not found.' });
   }

   product.status = 'approved';
   product.approvedAt = new Date().toISOString();
   product.approvedBy = req.body?.adminName || 'admin';
   store.products = (store.products || []).map((item) => String(item.id) === String(id) ? product : item);
   writeStore(store);

   return res.json({ success: true, product, message: 'Product approved successfully.' });
 } catch (error) {
   return res.status(500).json({ success: false, message: 'Unable to approve product.', error: error.message });
 }
});

app.get('/api/orders', async (req, res) => {
  try {
   if (mysqlPool) {
     const [rows] = await mysqlPool.query('SELECT * FROM orders ORDER BY createdAt DESC');
     return res.json(rows);
   }

   const store = readStore();
   return res.json(store.orders || []);
  } catch (error) {
   res.status(500).json({ success: false, message: 'Unable to load orders', error: error.message });
  }
});

app.get('/api/orders/history/:userId', async (req, res) => {
 try {
   const { userId } = req.params;
   if (mysqlPool) {
     const [rows] = await mysqlPool.execute(
       'SELECT * FROM orders WHERE userId = ? OR customerPhone = ? ORDER BY createdAt DESC',
       [userId, req.auth.phone || '']
     );
     return res.json(rows.map((row) => ({ ...row, items: typeof row.items === 'string' ? JSON.parse(row.items) : row.items, trackingHistory: typeof row.trackingHistory === 'string' ? JSON.parse(row.trackingHistory) : (row.trackingHistory || []) })));
   }
   const store = readStore();
   const orders = (store.orders || []).filter((order) =>
     String(order.userId || '').toLowerCase() === String(userId).toLowerCase() ||
     String(order.customerPhone || '').toLowerCase() === String(req.auth.phone || '').toLowerCase()
   );
   return res.json(orders);
 } catch (error) {
   return res.status(500).json({ success: false, message: 'Unable to load order history.', error: error.message });
 }
});

app.patch('/api/orders/:id/status', async (req, res) => {
  try {
   const { id } = req.params;
   const newStatus = normalizeOrderStatus(req.body?.status || 'pending');
   if (mysqlPool) {
     const [rows] = await mysqlPool.execute('SELECT * FROM orders WHERE id = ? OR orderCode = ? LIMIT 1', [id, id]);
     if (!rows.length) return res.status(404).json({ success: false, message: 'Order not found.' });
     const order = rows[0];
     let history = order.trackingHistory;
     if (typeof history === 'string') { try { history = JSON.parse(history); } catch (_) { history = []; } }
     history = Array.isArray(history) ? history : [];
     history.unshift({ status: newStatus, label: newStatus.replace(/_/g, ' '), timestamp: new Date().toISOString() });
     await mysqlPool.execute('UPDATE orders SET status = ?, trackingHistory = ? WHERE id = ?', [newStatus, JSON.stringify(history), order.id]);
     return res.json({ success: true, order: { ...order, status: newStatus, trackingHistory: history }, message: 'Order status updated successfully.' });
   }
   const store = readStore();
   const index = (store.orders || []).findIndex((order) => String(order.id) === String(id) || String(order.orderCode || '') === String(id));

   if (index < 0) {
     return res.status(404).json({ success: false, message: 'Order not found.' });
   }

   const order = store.orders[index];
   order.status = newStatus;
   order.lastUpdated = new Date().toISOString();
   order.trackingHistory = Array.isArray(order.trackingHistory) ? order.trackingHistory : [];
   order.trackingHistory.unshift({
     status: newStatus,
     label: newStatus.replace(/_/g, ' '),
     timestamp: new Date().toISOString()
   });
   store.orders = (store.orders || []).map((entry) => String(entry.id) === String(id) || String(entry.orderCode || '') === String(id) ? order : entry);
   writeStore(store);
   return res.json({ success: true, order, message: 'Order status updated successfully.' });
  } catch (error) {
   return res.status(500).json({ success: false, message: 'Unable to update order status.', error: error.message });
  }
});

app.get('/api/orders/:id/tracking', async (req, res) => {
  try {
   const { id } = req.params;
   let order;
   if (mysqlPool) {
     const [rows] = await mysqlPool.execute('SELECT * FROM orders WHERE id = ? OR orderCode = ? LIMIT 1', [id, id]);
     order = rows[0];
     if (order) {
       if (typeof order.items === 'string') { try { order.items = JSON.parse(order.items); } catch (_) { order.items = []; } }
       if (typeof order.trackingHistory === 'string') { try { order.trackingHistory = JSON.parse(order.trackingHistory); } catch (_) { order.trackingHistory = []; } }
     }
   } else {
     const store = readStore();
     order = (store.orders || []).find((entry) => String(entry.id) === String(id) || String(entry.orderCode || '') === String(id));
   }
   if (!order) {
     return res.status(404).json({ success: false, message: 'Order not found.' });
   }

   const steps = [
     { key: 'pending', label: 'Order placed' },
     { key: 'confirmed', label: 'Confirmed' },
     { key: 'processing', label: 'Processing' },
     { key: 'out_for_delivery', label: 'Out for delivery' },
     { key: 'delivered', label: 'Delivered' }
   ];

   const currentIndex = steps.findIndex((step) => step.key === normalizeOrderStatus(order.status || 'pending'));
   const safeIndex = currentIndex >= 0 ? currentIndex : 0;

   return res.json({
     success: true,
     order,
     steps,
     currentStep: steps[safeIndex]?.key || 'pending',
     progress: Math.max(20, ((safeIndex + 1) / steps.length) * 100)
   });
  } catch (error) {
   return res.status(500).json({ success: false, message: 'Unable to load order tracking.', error: error.message });
  }
});

app.post('/api/orders', async (req, res) => {
  try {
    const payload = req.body || {};
    const requestedItems = Array.isArray(payload.items) ? payload.items : [];
    if (!requestedItems.length || requestedItems.length > 50) return res.status(400).json({ success: false, message: 'Your cart is empty or contains too many items.' });
    if (String(payload.paymentMethod || '').toLowerCase() !== 'cash on delivery') return res.status(400).json({ success: false, message: 'Only Cash on Delivery is currently available.' });

    const items = [];
    const commissionBySeller = new Map();
    for (const requested of requestedItems) {
      const qty = Number(requested.qty || 1);
      if (!Number.isInteger(qty) || qty < 1 || qty > 50) return res.status(400).json({ success: false, message: 'Invalid product quantity.' });
      const sellerRequested = requested.sellerId !== undefined && String(requested.sellerId) !== 'alfalak';
      if (!sellerRequested) {
        const product = catalogueProducts.find((entry) => String(entry.id) === String(requested.id));
        if (!product) return res.status(400).json({ success: false, message: 'An Alfalak product is unavailable. Refresh the catalogue and try again.' });
        if (!mysqlPool && Number.isFinite(Number(product.stock)) && Number(product.stock) < qty) return res.status(409).json({ success: false, message: `Not enough stock for ${product.name}.` });
        items.push({ id: product.id, name: product.name, price: toNumber(product.price), qty, category: product.category, sellerId: 'alfalak', selectedOptions: requested.selectedOptions || {} });
      } else {
        if (!mysqlPool) {
          const store = readStore();
          const product = (store.products || []).find((entry) => String(entry.id) === String(requested.id) && String(entry.sellerId) === String(requested.sellerId) && String(entry.status).toLowerCase() === 'published');
          if (!product) return res.status(400).json({ success: false, message: 'A marketplace seller product is unavailable.' });
          if (Number(product.stock) < qty) return res.status(409).json({ success: false, message: `Not enough stock for ${product.name}.` });
          const seller = (store.sellers || []).find((entry) => String(entry.id) === String(product.sellerId));
          const rate = Math.max(0, Math.min(100, toNumber(seller?.commissionRate, 10)));
          items.push({ id: product.id, name: product.name, price: toNumber(product.price), qty, category: product.category, sellerId: String(product.sellerId), selectedOptions: requested.selectedOptions || {} });
          const amount = Number((toNumber(product.price) * qty * rate / 100).toFixed(2));
          const current = commissionBySeller.get(String(product.sellerId)) || { amount: 0, rate };
          current.amount = Number((current.amount + amount).toFixed(2));
          commissionBySeller.set(String(product.sellerId), current);
        } else {
          const [rows] = await mysqlPool.execute(
            "SELECT p.id, p.sellerId, p.name, p.category, p.price, p.stock, s.commissionRate FROM products p JOIN sellers s ON s.id = p.sellerId WHERE p.id = ? AND p.sellerId = ? AND p.status = 'published' AND s.status = 'active' LIMIT 1",
            [requested.id, requested.sellerId]
          );
          if (!rows.length) return res.status(400).json({ success: false, message: 'A marketplace seller product is unavailable.' });
          const product = rows[0];
          items.push({ id: product.id, name: product.name, price: toNumber(product.price), qty, category: product.category, sellerId: String(product.sellerId), selectedOptions: requested.selectedOptions || {} });
          const rate = Math.max(0, Math.min(100, toNumber(product.commissionRate, 10)));
          const amount = Number((toNumber(product.price) * qty * rate / 100).toFixed(2));
          const current = commissionBySeller.get(String(product.sellerId)) || { amount: 0, rate };
          current.amount = Number((current.amount + amount).toFixed(2));
          commissionBySeller.set(String(product.sellerId), current);
        }
      }
    }

    const subtotal = Number(items.reduce((sum, item) => sum + item.price * item.qty, 0).toFixed(2));
    const commissionAmount = Number(Array.from(commissionBySeller.values()).reduce((sum, entry) => sum + entry.amount, 0).toFixed(2));
    const sellerPayout = Number((subtotal - commissionAmount).toFixed(2));
    const order = serializeOrderPayload({
      ...payload, userId: req.auth.userId, paymentMethod: 'Cash on Delivery', status: 'pending',
      items, subtotal, commissionAmount, sellerPayout,
      orderCode: `ALF-${Date.now().toString().slice(-6)}`,
      trackingHistory: [{ status: 'pending', label: 'pending', timestamp: new Date().toISOString() }],
      createdAt: new Date().toISOString()
    });

    if (mysqlPool) {
      const connection = await mysqlPool.getConnection();
      try {
        await connection.beginTransaction();
        for (const item of items) {
          if (item.sellerId === 'alfalak') {
            const [stockRows] = await connection.execute('SELECT stock FROM catalogue_inventory WHERE productId = ? FOR UPDATE', [String(item.id)]);
            if (!stockRows.length || Number(stockRows[0].stock) < item.qty) {
              await connection.rollback();
              return res.status(409).json({ success: false, message: `Not enough stock for ${item.name}.` });
            }
            await connection.execute('UPDATE catalogue_inventory SET stock = stock - ? WHERE productId = ?', [item.qty, String(item.id)]);
          } else {
            const [stockRows] = await connection.execute(
              "SELECT stock FROM products WHERE id = ? AND sellerId = ? AND status = 'published' FOR UPDATE",
              [item.id, item.sellerId]
            );
            if (!stockRows.length || Number(stockRows[0].stock) < item.qty) {
              await connection.rollback();
              return res.status(409).json({ success: false, message: `Not enough stock for ${item.name}.` });
            }
            await connection.execute('UPDATE products SET stock = stock - ? WHERE id = ? AND sellerId = ?', [item.qty, item.id, item.sellerId]);
          }
        }
        const [inserted] = await connection.execute(
          'INSERT INTO orders (orderCode, userId, trackingHistory, customerName, customerPhone, customerAddress, paymentMethod, items, subtotal, commissionAmount, sellerPayout, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())',
          [order.orderCode, String(order.userId), JSON.stringify(order.trackingHistory || []), order.customerName, order.customerPhone, order.customerAddress, order.paymentMethod, JSON.stringify(order.items), order.subtotal, order.commissionAmount, order.sellerPayout, order.status]
        );
        for (const [sellerId, commission] of commissionBySeller.entries()) {
          await connection.execute(
            "INSERT INTO commissions (sellerId, orderId, amount, rate, status, createdAt) VALUES (?, ?, ?, ?, 'pending', NOW())",
            [sellerId, inserted.insertId, commission.amount, commission.rate]
          );
        }
        await connection.commit();
        order.id = inserted.insertId;
        return res.status(201).json({ success: true, order });
      } catch (databaseError) {
        await connection.rollback();
        throw databaseError;
      } finally {
        connection.release();
      }
    }

    const store = readStore();
    for (const item of items) {
      if (item.sellerId !== 'alfalak') {
        const product = (store.products || []).find((entry) => String(entry.id) === String(item.id));
        if (product) product.stock = Math.max(0, Number(product.stock) - item.qty);
      }
    }
    store.orders = [order, ...(store.orders || [])].slice(0, 100);
    for (const [sellerId, commission] of commissionBySeller.entries()) {
      store.commissions = [{ id: `comm-${Date.now()}-${sellerId}`, sellerId, orderId: order.id, amount: commission.amount, rate: commission.rate, status: 'pending', createdAt: new Date().toISOString() }, ...(store.commissions || [])];
    }
    writeStore(store);
    return res.status(201).json({ success: true, order });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Unable to save order', error: error.message });
  }
});

app.get('/api/seller/:sellerId/profile', async (req, res) => {
  try {
    const { sellerId } = req.params;
    let seller;
    if (mysqlPool) {
      const [rows] = await mysqlPool.execute(
        'SELECT id, name, email, phone, status, commissionRate, country, businessType, createdAt FROM sellers WHERE id = ? OR LOWER(email) = LOWER(?) LIMIT 1',
        [sellerId, sellerId]
      );
      seller = rows[0];
    } else {
      const store = readStore();
      seller = (store.sellers || []).find((entry) => String(entry.id) === String(sellerId) || String(entry.email || '').toLowerCase() === String(sellerId).toLowerCase());
      if (!seller) {
        const user = (store.users || []).find((entry) => String(entry.sellerId || '') === String(sellerId) || String(entry.email || '').toLowerCase() === String(sellerId).toLowerCase());
        if (user && user.role === 'seller') {
          seller = getSeedSellerRecordFromUser(user);
          store.sellers = [seller, ...(store.sellers || [])];
          writeStore(store);
        }
      }
    }
    if (!seller) return res.status(404).json({ success: false, message: 'Seller profile not found.' });
    return res.json({ success: true, seller });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Unable to load seller profile.', error: error.message });
  }
});

app.put('/api/seller/:sellerId/profile', async (req, res) => {
  try {
    const { sellerId } = req.params;
    const payload = req.body || {};
    const fields = {
      name: String(payload.name || '').trim(),
      phone: String(payload.phone || '').trim(),
      country: String(payload.country || '').trim(),
      businessType: String(payload.businessType || 'general').trim()
    };
    if (!fields.name) return res.status(400).json({ success: false, message: 'Seller name is required.' });
    if (mysqlPool) {
      const [result] = await mysqlPool.execute(
        'UPDATE sellers SET name = ?, phone = ?, country = ?, businessType = ? WHERE id = ?',
        [fields.name, fields.phone, fields.country, fields.businessType, sellerId]
      );
      if (!result.affectedRows) return res.status(404).json({ success: false, message: 'Seller profile not found.' });
      await mysqlPool.execute('UPDATE users SET name = ?, phone = ? WHERE sellerId = ?', [fields.name, fields.phone, sellerId]);
      const [rows] = await mysqlPool.execute('SELECT id, name, email, phone, status, commissionRate, country, businessType, createdAt FROM sellers WHERE id = ?', [sellerId]);
      return res.json({ success: true, seller: rows[0], message: 'Seller profile updated successfully.' });
    }
    const store = readStore();
    const index = (store.sellers || []).findIndex((entry) => String(entry.id) === String(sellerId));
    if (index < 0) return res.status(404).json({ success: false, message: 'Seller profile not found.' });
    store.sellers[index] = { ...store.sellers[index], ...fields };
    store.users = (store.users || []).map((user) => String(user.sellerId) === String(sellerId) ? { ...user, name: fields.name, phone: fields.phone } : user);
    writeStore(store);
    return res.json({ success: true, seller: store.sellers[index], message: 'Seller profile updated successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Unable to update seller profile.', error: error.message });
  }
});

app.get('/api/sellers', async (req, res) => {
  try {
   if (mysqlPool) {
     const [rows] = await mysqlPool.query('SELECT * FROM sellers ORDER BY createdAt DESC');
     return res.json(rows);
   }

   return res.json((readStore().sellers || []).map((seller) => ({ ...seller, commissionRate: seller.commissionRate || 10 })));
  } catch (error) {
   res.status(500).json({ success: false, message: 'Unable to load sellers', error: error.message });
  }
});

app.post('/api/sellers', async (req, res) => {
  try {
   const payload = req.body || {};
   const name = (payload.name || '').trim();
   const email = (payload.email || '').trim();
   if (!name || !email) {
     return res.status(400).json({ success: false, message: 'Seller name and email are required.' });
   }

   const seller = {
     id: `seller-${Date.now()}`,
     name,
     email,
     phone: payload.phone || '',
     status: payload.status || 'active',
     commissionRate: toNumber(payload.commissionRate, 10),
     createdAt: new Date().toISOString()
   };

   if (mysqlPool) {
     const [result] = await mysqlPool.execute(
       'INSERT INTO sellers (name, email, phone, status, commissionRate, createdAt) VALUES (?, ?, ?, ?, ?, NOW())',
       [seller.name, seller.email, seller.phone, seller.status, seller.commissionRate]
     );
     seller.id = result.insertId;
     return res.status(201).json({ success: true, seller });
   }

   const store = readStore();
   store.sellers = [seller, ...(store.sellers || [])];
   writeStore(store);
   return res.status(201).json({ success: true, seller });
  } catch (error) {
   res.status(500).json({ success: false, message: 'Unable to create seller', error: error.message });
  }
});

app.get('/api/products', async (req, res) => {
  try {
   if (mysqlPool) {
     const [rows] = await mysqlPool.query("SELECT * FROM products WHERE status = 'published' ORDER BY createdAt DESC");
     return res.json(rows);
   }
   return res.json((readStore().products || []).filter((product) => String(product.status || '').toLowerCase() === 'published'));
  } catch (error) {
   res.status(500).json({ success: false, message: 'Unable to load products', error: error.message });
  }
});

app.get('/api/order-tracking', async (req, res) => {
  try {
   const store = readStore();
   return res.json({ success: true, orders: store.orders || [] });
  } catch (error) {
   return res.status(500).json({ success: false, message: 'Unable to load tracking information.', error: error.message });
  }
});

app.delete('/api/products/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (mysqlPool) {
      const [rows] = await mysqlPool.execute('SELECT id, sellerId FROM products WHERE id = ? LIMIT 1', [id]);
      if (!rows.length) return res.status(404).json({ success: false, message: 'Product not found.' });
      if (req.auth.role !== 'admin' && String(rows[0].sellerId) !== String(req.auth.sellerId)) {
        return res.status(403).json({ success: false, message: 'You can only delete your own products.' });
      }
      await mysqlPool.execute('DELETE FROM products WHERE id = ?', [id]);
      return res.json({ success: true, message: 'Product deleted successfully.' });
    }
    const store = readStore();
    const product = (store.products || []).find((item) => String(item.id) === String(id));
    if (!product) return res.status(404).json({ success: false, message: 'Product not found.' });
    if (req.auth.role !== 'admin' && String(product.sellerId) !== String(req.auth.sellerId)) {
      return res.status(403).json({ success: false, message: 'You can only delete your own products.' });
    }
    store.products = (store.products || []).filter((item) => String(item.id) !== String(id));
    writeStore(store);
    return res.json({ success: true, message: 'Product deleted successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Unable to delete product.', error: error.message });
  }
});

app.post('/api/products', async (req, res) => {
  try {
    const payload = req.body || {};
    const name = String(payload.name || '').trim();
    const price = toNumber(payload.price, -1);
    const stock = toNumber(payload.stock, -1);
    if (!name) return res.status(400).json({ success: false, message: 'Product name is required.' });
    if (!Number.isFinite(price) || price <= 0 || !Number.isInteger(stock) || stock < 0) {
      return res.status(400).json({ success: false, message: 'Enter a valid positive price and non-negative whole-number stock.' });
    }
    if (req.auth.role === 'seller' && !req.auth.sellerId) {
      return res.status(403).json({ success: false, message: 'Your seller account is not linked to an active seller profile.' });
    }
    const sellerId = req.auth.role === 'admin' ? String(payload.sellerId || 'alfalak') : String(req.auth.sellerId);
    const product = {
      sellerId, name, sku: String(payload.sku || `SKU-${crypto.randomUUID().slice(0, 8).toUpperCase()}`),
      category: String(payload.category || 'general'), price, stock,
      image: String(payload.image || ''), status: req.auth.role === 'admin' ? 'published' : 'pending',
      createdAt: new Date().toISOString()
    };
    if (mysqlPool) {
      const [result] = await mysqlPool.execute(
        'INSERT INTO products (sellerId, name, sku, category, price, stock, image, status, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())',
        [sellerId, product.name, product.sku, product.category, product.price, product.stock, product.image, product.status]
      );
      product.id = result.insertId;
    } else {
      product.id = `prod-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`;
      const store = readStore();
      store.products = [product, ...(store.products || [])];
      writeStore(store);
    }
    return res.status(201).json({ success: true, product });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Unable to create product', error: error.message });
  }
});

app.get('/api/commission/rates', (req, res) => {
  res.json({ platformCommissionRate: 10, sellerShareRate: 90, currency: 'SAR', mode: process.env.MOYASAR_MODE || 'test' });
});

app.get('/api/dashboard/summary', async (req, res) => {
  try {
   const store = readStore();
   const orders = mysqlPool ? await (async () => {
     const [rows] = await mysqlPool.query('SELECT * FROM orders');
     return rows;
   })() : (store.orders || []);

   const totalRevenue = orders.reduce((sum, order) => sum + toNumber(order.subtotal || order.totalAmount || order.amount || 0), 0);
   const totalCommission = orders.reduce((sum, order) => sum + toNumber(order.commissionAmount || 0), 0);
   const payouts = mysqlPool ? await (async () => {
     const [rows] = await mysqlPool.query('SELECT * FROM payouts');
     return rows;
   })() : (store.payouts || []);

   const data = {
     totalRevenue: Number(totalRevenue.toFixed(2)),
     totalCommission: Number(totalCommission.toFixed(2)),
     totalPayouts: Number(payouts.reduce((sum, item) => sum + toNumber(item.amount || 0), 0).toFixed(2)),
     activeOrders: orders.filter((order) => (order.status || '').toLowerCase() !== 'cancelled').length,
     gmv: Number(totalRevenue.toFixed(2)),
     liveMode: (process.env.MOYASAR_MODE || 'test').toLowerCase()
   };

   return res.json(data);
  } catch (error) {
   res.status(500).json({ success: false, message: 'Unable to compute dashboard summary', error: error.message });
  }
});

app.get('/api/admin/dashboard', async (req, res) => {
  try {
   const store = readStore();
   const orders = mysqlPool ? await (async () => {
     const [rows] = await mysqlPool.query('SELECT * FROM orders ORDER BY createdAt DESC');
     return rows;
   })() : (store.orders || []);
   const sellers = mysqlPool ? await (async () => {
     const [rows] = await mysqlPool.query('SELECT * FROM sellers ORDER BY createdAt DESC');
     return rows;
   })() : (store.sellers || []);
   const payouts = mysqlPool ? await (async () => {
     const [rows] = await mysqlPool.query('SELECT * FROM payouts ORDER BY createdAt DESC');
     return rows;
   })() : (store.payouts || []);
   const products = mysqlPool ? await (async () => {
     const [rows] = await mysqlPool.query('SELECT * FROM products ORDER BY createdAt DESC');
     return rows;
   })() : (store.products || []);
   const pendingSellerApplications = (store.sellerApplications || []).filter((item) => String(item.status || '').toLowerCase() === 'pending');
   const pendingProducts = products.filter((product) => ['pending', 'submitted'].includes(String(product.status || '').toLowerCase()));

   const totalRevenue = orders.reduce((sum, order) => sum + toNumber(order.subtotal || order.totalAmount || order.amount || 0), 0);
   const totalCommission = orders.reduce((sum, order) => sum + toNumber(order.commissionAmount || 0), 0);
   const totalPayouts = payouts.reduce((sum, item) => sum + toNumber(item.amount || 0), 0);
   const summary = {
     totalRevenue: Number(totalRevenue.toFixed(2)),
     totalCommission: Number(totalCommission.toFixed(2)),
     totalPayouts: Number(totalPayouts.toFixed(2)),
     totalSellers: sellers.length,
     totalOrders: orders.length,
     totalProducts: products.length,
     pendingSellers: pendingSellerApplications.length,
     pendingProducts: pendingProducts.length,
     gmv: Number(totalRevenue.toFixed(2)),
     liveMode: (process.env.MOYASAR_MODE || 'test').toLowerCase()
   };
 
   return res.json({
     summary,
     orders: orders.slice(0, 20),
     sellers,
     payouts,
     products: products.slice(0, 20),
     pendingSellerApplications: pendingSellerApplications.slice(0, 20),
     pendingProducts: pendingProducts.slice(0, 20)
   });
  } catch (error) {
   res.status(500).json({ success: false, message: 'Unable to load admin dashboard', error: error.message });
  }
});

app.get('/api/seller/:sellerId/dashboard', async (req, res) => {
  try {
    const { sellerId } = req.params;
    let products = [];
    let orders = [];
    let commissionRate = 10;
    if (mysqlPool) {
      const [sellerRows] = await mysqlPool.execute('SELECT id, commissionRate FROM sellers WHERE id = ? LIMIT 1', [sellerId]);
      if (!sellerRows.length) return res.status(404).json({ success: false, message: 'Seller profile not found.' });
      commissionRate = toNumber(sellerRows[0].commissionRate, 10);
      const [productRows] = await mysqlPool.execute('SELECT * FROM products WHERE sellerId = ? ORDER BY createdAt DESC', [sellerId]);
      products = productRows;
      const [orderRows] = await mysqlPool.query('SELECT id, orderCode, items, status, createdAt FROM orders ORDER BY createdAt DESC LIMIT 500');
      orders = orderRows.map((order) => {
        let items = order.items;
        if (typeof items === 'string') { try { items = JSON.parse(items); } catch (_) { items = []; } }
        const sellerItems = (Array.isArray(items) ? items : []).filter((item) => String(item.sellerId) === String(sellerId));
        return sellerItems.length ? { ...order, items: sellerItems, subtotal: sellerItems.reduce((sum, item) => sum + toNumber(item.price) * toNumber(item.qty), 0) } : null;
      }).filter(Boolean);
    } else {
      const store = readStore();
      orders = (store.orders || []).filter((order) => String(order.sellerId || '') === String(sellerId));
      products = (store.products || []).filter((product) => String(product.sellerId || '') === String(sellerId));
    }
    const sales = orders.reduce((sum, order) => sum + toNumber(order.subtotal || 0), 0);
    const payout = Number((sales * (1 - commissionRate / 100)).toFixed(2));
    return res.json({ sellerId, sales, payout, orders: orders.slice(0, 10), products, commissionRate, lastUpdated: new Date().toISOString() });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Unable to load seller dashboard', error: error.message });
  }
});

app.post('/api/payments/create', (req, res) => {
  const mode = (process.env.MOYASAR_MODE || 'test').toLowerCase();
  if (mode === 'live') return res.status(503).json({ success: false, message: 'Live card payments are disabled until a verified Moyasar checkout integration is configured.' });
  const payload = req.body || {};
  const amount = toNumber(payload.amount || 0, 0);
  const currency = 'SAR';
  const paymentReference = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const response = {
   success: true,
   mode,
   provider: process.env.PAYMENT_PROVIDER || 'moyasar',
   currency,
   amount: Number(amount.toFixed(2)),
   paymentReference,
   status: mode === 'live' ? 'pending' : 'sandbox_pending',
   redirectUrl: payload.redirectUrl || '/account-dashboard.html',
   instructions: mode === 'live'
     ? 'Live payment is ready via configured keys from the environment.'
     : 'Sandbox mode is active. Use mock payment approval for local testing.'
  };

  return res.json(response);
});

app.post('/api/payments/webhook', (req, res) => {
  try {
   const rawBody = req.rawBody ? req.rawBody.toString('utf8') : (typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));
   const signature = req.get('x-moyasar-signature') || req.get('X-Moyasar-Signature') || req.get('x-signature') || '';
   const webhookSecret = process.env.MOYASAR_WEBHOOK_SECRET || '';
   if (!signature || !webhookSecret) return res.status(401).json({ success: false, message: 'Webhook signature and secret are required.' });
   const expectedSignature = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
   const supplied = Buffer.from(signature);
   const expected = Buffer.from(expectedSignature);
   const isValidSignature = supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);

   const payload = req.body && typeof req.body === 'object' ? req.body : JSON.parse(rawBody || '{}');
   const store = readStore();
   store.paymentEvents = [{
     provider: 'moyasar',
     paymentId: payload?.paymentId || payload?.id || `evt-${Date.now()}`,
     eventType: payload?.eventType || 'payment.updated',
     payload,
     status: isValidSignature ? 'verified' : 'rejected',
     createdAt: new Date().toISOString()
   }, ...(store.paymentEvents || [])].slice(0, 50);
   writeStore(store);

   if (!isValidSignature) {
     return res.status(401).json({ success: false, message: 'Signature verification failed.' });
   }

   return res.json({ success: true, message: 'Webhook received and verified.', verified: true });
  } catch (error) {
   return res.status(500).json({ success: false, message: 'Webhook processing failed', error: error.message });
  }
});

app.get('/admin/orders', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin-orders.html'));
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin-dashboard.html'));
});

app.get('/seller-dashboard', (req, res) => {
  res.sendFile(path.join(__dirname, 'seller-dashboard.html'));
});

app.get('/order-tracking', (req, res) => {
  res.sendFile(path.join(__dirname, 'order-tracking.html'));
});

const port = process.env.PORT || 3000;
(async () => {
  await initDatabase();
  if (process.env.NODE_ENV === 'production' && !mysqlPool) throw new Error('A persistent MySQL database is required in production.');
  if (process.env.NODE_ENV === 'production' && SESSION_SECRET.length < 32) throw new Error('Set SESSION_SECRET to a random value of at least 32 characters.');
  await ensureSeedAccounts();
  app.listen(port, () => {
   console.log(`Alfalak marketplace server running at http://localhost:${port}`);
   console.log(`Payment mode: ${process.env.MOYASAR_MODE || 'test'}`);
  });
})();
