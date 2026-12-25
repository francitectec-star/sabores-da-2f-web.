require("dotenv").config();
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const bcrypt = require("bcryptjs");
const DB = require("better-sqlite3");
const path = require("path");
const fs = require("fs");

const app = express();

const DATA_DIR = process.env.DATA_DIR || __dirname;
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, "sabores2f.sqlite");
const db = new DB(DB_PATH);
db.pragma("journal_mode=WAL");
db.pragma("synchronous=FULL");
db.pragma("busy_timeout=5000");
db.pragma("foreign_keys=ON");

const BACKUP_DIR = path.join(DATA_DIR, "backups");
fs.mkdirSync(BACKUP_DIR, { recursive: true });

console.log("[DB] Caminho ativo:", DB_PATH);

db.exec(`
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY,
  name TEXT,
  username TEXT UNIQUE,
  password TEXT,
  role TEXT,
  active INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS products(
  id INTEGER PRIMARY KEY,
  name TEXT,
  category TEXT,
  packaging TEXT DEFAULT '',
  price INTEGER,
  cost INTEGER DEFAULT 0,
  avg_cost REAL DEFAULT 0,
  image TEXT DEFAULT '',
  active INTEGER DEFAULT 1,
  track INTEGER DEFAULT 0,
  stock INTEGER DEFAULT 0,
  minstock INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS supplies(
  id INTEGER PRIMARY KEY,
  name TEXT UNIQUE,
  unit TEXT DEFAULT 'un',
  stock REAL DEFAULT 0,
  minstock REAL DEFAULT 0,
  avg_cost REAL DEFAULT 0,
  shared_pool INTEGER DEFAULT 0,
  active INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS product_recipes(
  product_id INTEGER,
  supply_id INTEGER,
  qty_per_unit REAL DEFAULT 1,
  optional INTEGER DEFAULT 0,
  note TEXT DEFAULT '',
  PRIMARY KEY (product_id, supply_id)
);
CREATE TABLE IF NOT EXISTS funders(
  id INTEGER PRIMARY KEY,
  name TEXT UNIQUE,
  kind TEXT DEFAULT 'pessoa',
  phone TEXT DEFAULT '',
  default_rate REAL DEFAULT 0,
  principal_balance REAL DEFAULT 0,
  interest_balance REAL DEFAULT 0,
  active INTEGER DEFAULT 1,
  created TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS debt_entries(
  id INTEGER PRIMARY KEY,
  funder_id INTEGER,
  entry_type TEXT,
  principal_delta REAL DEFAULT 0,
  interest_delta REAL DEFAULT 0,
  rate_percent REAL DEFAULT 0,
  due_date TEXT DEFAULT '',
  payment_method TEXT DEFAULT '',
  ref_table TEXT DEFAULT '',
  ref_id INTEGER,
  note TEXT DEFAULT '',
  user_name TEXT DEFAULT '',
  created TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS obligations(
  id INTEGER PRIMARY KEY,
  title TEXT,
  category TEXT DEFAULT 'Outros',
  amount REAL DEFAULT 0,
  frequency TEXT DEFAULT 'monthly',
  due_date TEXT,
  source TEXT DEFAULT 'cash',
  funder_id INTEGER,
  beneficiary TEXT DEFAULT '',
  status TEXT DEFAULT 'pending',
  last_paid_at TEXT,
  notes TEXT DEFAULT '',
  created TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sales(
  id INTEGER PRIMARY KEY,
  total INTEGER,
  cogs_amount REAL DEFAULT 0,
  payment TEXT,
  amount_paid INTEGER DEFAULT 0,
  change_amount INTEGER DEFAULT 0,
  status TEXT DEFAULT 'paid',
  customer_name TEXT,
  customer_phone TEXT,
  note TEXT,
  paid_at TEXT,
  voided_at TEXT,
  void_reason TEXT,
  user_id INTEGER,
  created TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS items(
  id INTEGER PRIMARY KEY,
  sale_id INTEGER,
  product_id INTEGER,
  name TEXT,
  qty INTEGER,
  price INTEGER,
  total INTEGER
);
CREATE TABLE IF NOT EXISTS expenses(
  id INTEGER PRIMARY KEY,
  description TEXT,
  amount INTEGER,
  source TEXT,
  funder_id INTEGER,
  interest_rate REAL DEFAULT 0,
  category TEXT,
  status TEXT DEFAULT 'active',
  voided_at TEXT,
  created TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions(sid TEXT PRIMARY KEY,sess TEXT NOT NULL,expired INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_sessions_expired ON sessions(expired);
CREATE TABLE IF NOT EXISTS sale_consumptions(id INTEGER PRIMARY KEY,sale_id INTEGER NOT NULL,item_id INTEGER NOT NULL,supply_id INTEGER NOT NULL,supply_name TEXT NOT NULL,qty REAL NOT NULL,unit_cost REAL NOT NULL DEFAULT 0,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS obligation_payments(id INTEGER PRIMARY KEY,obligation_id INTEGER NOT NULL,due_date TEXT NOT NULL DEFAULT '',amount REAL NOT NULL,payment_method TEXT NOT NULL,user_name TEXT NOT NULL,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS moves(
  id INTEGER PRIMARY KEY,
  product_id INTEGER,
  supply_id INTEGER,
  kind TEXT,
  qty REAL,
  unit_cost REAL DEFAULT 0,
  source TEXT DEFAULT 'cash',
  funder_id INTEGER,
  interest_rate REAL DEFAULT 0,
  note TEXT,
  status TEXT DEFAULT 'active',
  voided_at TEXT,
  void_reason TEXT,
  user_name TEXT,
  created TEXT DEFAULT CURRENT_TIMESTAMP
);
`);

const safeAlter = (sql) => {
  try { db.exec(sql); } catch (_) {}
};
safeAlter("ALTER TABLE products ADD COLUMN packaging TEXT DEFAULT ''");
safeAlter("ALTER TABLE products ADD COLUMN cost INTEGER DEFAULT 0");
safeAlter("ALTER TABLE products ADD COLUMN avg_cost REAL DEFAULT 0");
safeAlter("ALTER TABLE products ADD COLUMN image TEXT DEFAULT ''");
safeAlter("ALTER TABLE supplies ADD COLUMN avg_cost REAL DEFAULT 0");
safeAlter("ALTER TABLE supplies ADD COLUMN shared_pool INTEGER DEFAULT 0");
safeAlter("ALTER TABLE product_recipes ADD COLUMN optional INTEGER DEFAULT 0");
safeAlter("ALTER TABLE product_recipes ADD COLUMN note TEXT DEFAULT ''");
safeAlter("ALTER TABLE debt_entries ADD COLUMN due_date TEXT DEFAULT ''");
safeAlter("ALTER TABLE sales ADD COLUMN cogs_amount REAL DEFAULT 0");
safeAlter("ALTER TABLE sales ADD COLUMN amount_paid INTEGER DEFAULT 0");
safeAlter("ALTER TABLE sales ADD COLUMN change_amount INTEGER DEFAULT 0");
safeAlter("ALTER TABLE sales ADD COLUMN status TEXT DEFAULT 'paid'");
safeAlter("ALTER TABLE sales ADD COLUMN customer_name TEXT");
safeAlter("ALTER TABLE sales ADD COLUMN customer_phone TEXT");
safeAlter("ALTER TABLE sales ADD COLUMN note TEXT");
safeAlter("ALTER TABLE sales ADD COLUMN paid_at TEXT");
safeAlter("ALTER TABLE sales ADD COLUMN voided_at TEXT");
safeAlter("ALTER TABLE sales ADD COLUMN void_reason TEXT");
safeAlter("ALTER TABLE obligations ADD COLUMN paid_amount REAL NOT NULL DEFAULT 0");
safeAlter("ALTER TABLE obligations ADD COLUMN funding_rate REAL DEFAULT 0");
safeAlter("ALTER TABLE obligation_payments ADD COLUMN due_date TEXT NOT NULL DEFAULT ''");
safeAlter("ALTER TABLE expenses ADD COLUMN funder_id INTEGER");
safeAlter("ALTER TABLE expenses ADD COLUMN interest_rate REAL DEFAULT 0");
safeAlter("ALTER TABLE expenses ADD COLUMN status TEXT DEFAULT 'active'");
safeAlter("ALTER TABLE expenses ADD COLUMN voided_at TEXT");
safeAlter("ALTER TABLE moves ADD COLUMN supply_id INTEGER");
safeAlter("ALTER TABLE moves ADD COLUMN unit_cost REAL DEFAULT 0");
safeAlter("ALTER TABLE moves ADD COLUMN source TEXT DEFAULT 'cash'");
safeAlter("ALTER TABLE moves ADD COLUMN funder_id INTEGER");
safeAlter("ALTER TABLE moves ADD COLUMN interest_rate REAL DEFAULT 0");
safeAlter("ALTER TABLE moves ADD COLUMN status TEXT DEFAULT 'active'");
safeAlter("ALTER TABLE moves ADD COLUMN voided_at TEXT");
safeAlter("ALTER TABLE moves ADD COLUMN void_reason TEXT");
safeAlter("ALTER TABLE moves ADD COLUMN user_name TEXT");

const ownerName = process.env.OWNER_NAME || "Proprietário";
db.prepare(`
  INSERT OR IGNORE INTO funders(name, kind, phone, default_rate, principal_balance, interest_balance, active)
  VALUES(?, 'socio', '', 0, 0, 0, 1)
`).run(ownerName);

const drinkBrands = [
  "Coca-Cola", "Fanta Laranja", "Fanta Uva", "Fanta Ananás", "Fanta Maçã", "Sprite", "Sparletta"
];
const drinkPacks = [
  ["Garrafa de vidro", 50],
  ["Garrafa plástica pequena", 40],
  ["Lata", 60],
  ["1,5 L", 100],
  ["2 L", 120]
];

const drinkCatalog = [];
for (const brand of drinkBrands) {
  for (const [pack, price] of drinkPacks) {
    drinkCatalog.push([`${brand} (${pack})`, "Refresco", pack, price, 1]);
  }
}
drinkCatalog.push(
  ["Água (Pequena)", "Água", "Pequena", 25, 1],
  ["Água (1,5 L)", "Água", "1,5 L", 50, 1],
  ["Água (2 L)", "Água", "2 L", 65, 1],
  ["Compal (Pequeno)", "Sumo", "Pequeno", 60, 1],
  ["Compal (Grande)", "Sumo", "Grande", 120, 1],
  ["Cappy Manga (Pequeno)", "Sumo", "Pequeno", 35, 1],
  ["Cappy Manga (1 L)", "Sumo", "1 L", 90, 1],
  ["Cappy Goiaba (Pequeno)", "Sumo", "Pequeno", 35, 1],
  ["Cappy Goiaba (1 L)", "Sumo", "1 L", 90, 1]
);

const dishMenu = [
  ["Hambúrguer Simples", "Hambúrgueres", "", 100],
  ["Hambúrguer com Queijo", "Hambúrgueres", "", 130],
  ["Hambúrguer Completo", "Hambúrgueres", "", 160],
  ["Completo com Batata", "Hambúrgueres", "", 200],
  ["Hambúrguer Duplo com Batata", "Hambúrgueres", "", 250],
  ["Hambúrguer da Casa (Especial)", "Hambúrgueres", "", 280],
  ["Tosta de Queijo", "Tostas", "", 60],
  ["Tosta de Fiambre (Palone)", "Tostas", "", 65],
  ["Tosta de Queijo e Fiambre", "Tostas", "", 70],
  ["Tosta de Rachel e Queijo", "Tostas", "", 80],
  ["Tosta Completa", "Tostas", "", 100],
  ["Tosta Completa com Batata", "Tostas", "", 130],
  ["Prego Tradicional", "Prego no Pão", "", 200],
  ["Prego com Batata", "Prego no Pão", "", 250],
  ["Prego Especial", "Prego no Pão", "", 280],
  ["Sandes Simples", "Sandes", "", 50],
  ["Sandes com Queijo", "Sandes", "", 70],
  ["Sandes Completa", "Sandes", "", 85],
  ["Sandes Especial", "Sandes", "", 90],
  ["Batata Frita Pequena", "Batata Frita", "", 75],
  ["Batata Frita Grande", "Batata Frita", "", 100],
  ["Asinhas 4 unidades com Batata", "Asinhas de Frango", "", 150],
  ["Asinhas 6 unidades com Batata", "Asinhas de Frango", "", 180],
  ["Asinhas 10 unidades com Batata e Refresco", "Asinhas de Frango", "", 250],
  ["Feijoada com Arroz", "Refeições", "", 180],
  ["Lasanha", "Refeições", "", 500],
  ["Guisado de Vaca com Arroz", "Refeições", "", 200],
  ["Dose de Frango com Batata e Salada", "Refeições", "", 200],
  ["Carne de Porco com Batata e Salada", "Refeições", "", 250],
  ["Sopa de Feijão", "Sopas", "", 50],
  ["Sopa de Legumes", "Sopas", "", 50]
];

if (!db.prepare("SELECT COUNT(*) n FROM products").get().n) {
  const ins = db.prepare("INSERT INTO products(name,category,packaging,price,track) VALUES(?,?,?,?,?)");
  db.transaction(() => {
    drinkCatalog.forEach((row) => ins.run(...row));
    dishMenu.forEach(([name, cat, pack, price]) => ins.run(name, cat, pack, price, 0));
  })();
} else {
  db.prepare("UPDATE products SET track=0 WHERE category NOT IN ('Refresco','Água','Sumo','Bebidas')").run();
}

const initialSupplies = [
  ["Ovos", "un", 0, 30, 1],
  ["Saco de Batatas", "saco", 0, 2, 1],
  ["Óleo", "litro", 0, 5, 1],
  ["Maionese", "pote", 0, 2, 1],
  ["Caldos", "caixa", 0, 2, 1]
];
const insS = db.prepare("INSERT OR IGNORE INTO supplies(name,unit,stock,minstock,shared_pool) VALUES(?,?,?,?,?)");
db.transaction(() => initialSupplies.forEach((s) => insS.run(...s)))();

if (!db.prepare("SELECT COUNT(*) n FROM product_recipes").get().n) {
  const egg = db.prepare("SELECT id FROM supplies WHERE name='Ovos'").get();
  if (egg) {
    const eggDishes = db.prepare("SELECT id FROM products WHERE category IN ('Tostas','Hambúrgueres','Sandes','Prego no Pão')").all();
    const insR = db.prepare("INSERT OR IGNORE INTO product_recipes(product_id,supply_id,qty_per_unit,optional,note) VALUES(?,?,1,0,'')");
    db.transaction(() => eggDishes.forEach((d) => insR.run(d.id, egg.id)))();
  }
}

if (!db.prepare("SELECT COUNT(*) n FROM users").get().n) {
  if (process.env.NODE_ENV === "production" && (!process.env.OWNER_PASSWORD || process.env.OWNER_PASSWORD.length < 12)) {
    throw new Error("Defina OWNER_PASSWORD (mínimo 12 caracteres) antes do primeiro arranque em produção.");
  }
  const initialPassword = process.env.OWNER_PASSWORD || "MudeEstaSenha123!";
  db.prepare("INSERT INTO users(name,username,password,role) VALUES(?,?,?,'owner')").run(
    ownerName, process.env.OWNER_USERNAME || "admin", bcrypt.hashSync(initialPassword, 12)
  );
}

app.set("trust proxy", 1);
if (process.env.NODE_ENV === "production" && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)) {
  throw new Error("Defina SESSION_SECRET com pelo menos 32 caracteres em produção.");
}
const sessionSecret = process.env.SESSION_SECRET || "development-only-secret-change-before-deploy";
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(express.json({ limit: "2mb" }));
class SQLiteSessionStore extends session.Store {
  get(sid, cb) {
    try {
      const row = db.prepare("SELECT sess,expired FROM sessions WHERE sid=?").get(sid);
      if (!row || row.expired <= Date.now()) {
        if (row) db.prepare("DELETE FROM sessions WHERE sid=?").run(sid);
        return cb(null, null);
      }
      cb(null, JSON.parse(row.sess));
    } catch (e) { cb(e); }
  }
  set(sid, sess, cb = () => {}) {
    try {
      const expiry = sess.cookie && sess.cookie.expires ? new Date(sess.cookie.expires).getTime() : Date.now()+28800000;
      db.prepare("INSERT INTO sessions(sid,sess,expired) VALUES(?,?,?) ON CONFLICT(sid) DO UPDATE SET sess=excluded.sess,expired=excluded.expired")
        .run(sid, JSON.stringify(sess), expiry);
      cb(null);
    } catch (e) { cb(e); }
  }
  destroy(sid, cb = () => {}) {
    try { db.prepare("DELETE FROM sessions WHERE sid=?").run(sid); cb(null); } catch (e) { cb(e); }
  }
  touch(sid, sess, cb = () => {}) { this.set(sid, sess, cb); }
}
app.use(session({
  store: new SQLiteSessionStore(), secret: sessionSecret, resave: false, saveUninitialized: false,
  name: "sabores2f.sid",
  cookie: { httpOnly: true, sameSite: "lax", secure: "auto", maxAge: 28800000 }
}));
const sessionCleanup = setInterval(() => {
  try { db.prepare("DELETE FROM sessions WHERE expired<=?").run(Date.now()); } catch (_) {}
}, 3600000);
sessionCleanup.unref();
// Bloqueia pedidos de escrita iniciados por origens externas no navegador.
app.use((req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const fetchSite = String(req.get("sec-fetch-site") || "").toLowerCase();
  if (fetchSite === "cross-site") return res.status(403).json({ error: "Pedido de origem externa bloqueado." });
  const origin = req.get("origin");
  if (origin) {
    try {
      if (new URL(origin).host !== req.get("host")) {
        return res.status(403).json({ error: "Origem do pedido não autorizada." });
      }
    } catch (_) {
      return res.status(403).json({ error: "Origem do pedido inválida." });
    }
  }
  next();
});
app.use(express.static(path.join(__dirname, "public")));

const auth = (req, res, next) => req.session.u ? next() : res.status(401).json({ error: "Inicie sessão." });
const owner = (req, res, next) => req.session.u.role === "owner" ? next() : res.status(403).json({ error: "Acesso reservado ao proprietário." });

function normalizeDateInput(val) {
  const s = String(val || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s} 12:00:00`;
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/.test(s)) return s.replace("T", " ").slice(0, 19);
  return null;
}

function calcWeightedAverageFromTotalCost(prevStock, prevAvg, addedQty, purchaseTotalCost) {
  const qty = Number(addedQty);
  const totalCost = Number(purchaseTotalCost);
  if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(totalCost) || totalCost < 0) throw new Error("Quantidade e custo total da compra inválidos.");
  const safePrevStock = Math.max(0, Number(prevStock) || 0);
  const safePrevAvg = Math.max(0, Number(prevAvg) || 0);
  return ((safePrevStock * safePrevAvg) + totalCost) / (safePrevStock + qty);
}

function addDaysIso(dateStr, days) {
  const base = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return new Date().toISOString().slice(0, 10);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

function addMonthsKeepDay(dateStr, months) {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return new Date().toISOString().slice(0, 10);
  const targetMonthIndex = (y * 12 + (m - 1)) + months;
  const ny = Math.floor(targetMonthIndex / 12);
  const nm = (targetMonthIndex % 12) + 1;
  const maxDay = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  const nd = Math.min(d, maxDay);
  return `${ny}-${String(nm).padStart(2, "0")}-${String(nd).padStart(2, "0")}`;
}

function registerFundingDebt({ funder_id, amount, rate_percent = 0, due_date = "", ref_table = "", ref_id = null, note = "", user_name = "", created = null }) {
  const fid = Number(funder_id);
  const amt = Number(amount) || 0;
  const rate = Math.max(0, Number(rate_percent) || 0);
  const due = /^\d{4}-\d{2}-\d{2}$/.test(String(due_date || "").trim()) ? String(due_date).trim() : "";
  if (!fid || amt <= 0) throw new Error("Selecione o financiador e um valor válido.");
  const f = db.prepare("SELECT * FROM funders WHERE id=? AND active=1").get(fid);
  if (!f) throw new Error("Financiador inválido ou inativo.");

  const interestAmt = amt * (rate / 100);
  db.prepare("UPDATE funders SET principal_balance = principal_balance + ?, interest_balance = interest_balance + ? WHERE id=?")
    .run(amt, interestAmt, fid);

  const createdAt = created || new Date().toISOString().replace("T", " ").slice(0, 19);
  const fundingResult = db.prepare(`
    INSERT INTO debt_entries(funder_id,entry_type,principal_delta,interest_delta,rate_percent,due_date,ref_table,ref_id,note,user_name,created)
    VALUES(?,'funding',?,?,?,?, ?,?,?,?,?)
  `).run(fid, amt, 0, rate, due, ref_table, ref_table === "loan" ? null : ref_id, note, user_name, createdAt);
  // Empréstimos directos usam o ID do próprio lançamento como chave de associação.
  const linkedRefId = ref_table === "loan" ? Number(fundingResult.lastInsertRowid) : ref_id;
  if (ref_table === "loan") {
    db.prepare("UPDATE debt_entries SET ref_id=? WHERE id=?").run(linkedRefId, linkedRefId);
  }

  if (interestAmt > 0) {
    db.prepare(`
      INSERT INTO debt_entries(funder_id,entry_type,principal_delta,interest_delta,rate_percent,due_date,ref_table,ref_id,note,user_name,created)
      VALUES(?,'interest',0,?,?,?, ?,?,?,?,?)
    `).run(fid, interestAmt, rate, due, ref_table, linkedRefId, `Juro (${rate}%) · ${note}`, user_name, createdAt);
  }
}

function voidFundingDebt({ ref_table, ref_id, reason = "Estorno", user_name = "" }) {
  const entries = db.prepare("SELECT * FROM debt_entries WHERE ref_table=? AND ref_id=? AND entry_type IN ('funding','interest')").all(ref_table, ref_id);
  for (const e of entries) {
    const pRev = -(Number(e.principal_delta) || 0);
    const iRev = -(Number(e.interest_delta) || 0);
    db.prepare("UPDATE funders SET principal_balance = MAX(0, principal_balance + ?), interest_balance = MAX(0, interest_balance + ?) WHERE id=?")
      .run(pRev, iRev, e.funder_id);
    db.prepare(`
      INSERT INTO debt_entries(funder_id,entry_type,principal_delta,interest_delta,rate_percent,due_date,ref_table,ref_id,note,user_name)
      VALUES(?,'void',?,?,?,'', ?,?,?,?)
    `).run(e.funder_id, pRev, iRev, e.rate_percent || 0, ref_table, ref_id, `Estorno: ${reason}`, user_name);
  }
}

function buildBackupPayload() {
  return {
    exported_at: new Date().toISOString(),
    app: "Sabores da 2F",
    products: db.prepare("SELECT * FROM products").all(),
    supplies: db.prepare("SELECT * FROM supplies").all(),
    product_recipes: db.prepare("SELECT * FROM product_recipes").all(),
    funders: db.prepare("SELECT * FROM funders").all(),
    debt_entries: db.prepare("SELECT * FROM debt_entries").all(),
    obligations: db.prepare("SELECT * FROM obligations").all(),
    sales: db.prepare("SELECT * FROM sales").all(),
    items: db.prepare("SELECT * FROM items").all(),
    expenses: db.prepare("SELECT * FROM expenses").all(),
    moves: db.prepare("SELECT * FROM moves").all(),
    users: db.prepare("SELECT id,name,username,password,role,active FROM users").all(),
    sale_consumptions: db.prepare("SELECT * FROM sale_consumptions").all(),
    obligation_payments: db.prepare("SELECT * FROM obligation_payments").all()
  };
}

function maputoDateKey(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Maputo", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}
function maputoDateTimeKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Maputo", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
  }).formatToParts(date).reduce((out, part) => (out[part.type] = part.value, out), {});
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
}
function writeDailyBackup() {
  const day = maputoDateKey();
  const file = path.join(BACKUP_DIR, `sabores2f-${day}.json`);
  const temp = `${file}.tmp`;
  const payload = JSON.stringify(buildBackupPayload(), null, 2);
  fs.writeFileSync(temp, payload, { mode: 0o600 });
  fs.renameSync(temp, file);
}
try { writeDailyBackup(); } catch (_) {}
setInterval(() => { try { writeDailyBackup(); } catch (_) {} }, 6 * 60 * 60 * 1000);

const loginAttempts = new Map();
app.post("/api/login", (req, res, next) => {
  const now = Date.now();
  const key = req.ip || req.socket.remoteAddress || "unknown";
  const entry = loginAttempts.get(key) || { count: 0, resetAt: now + 15 * 60 * 1000 };
  if (entry.resetAt <= now) { entry.count = 0; entry.resetAt = now + 15 * 60 * 1000; }
  if (entry.count >= 10) return res.status(429).json({ error: "Demasiadas tentativas. Aguarde 15 minutos e tente novamente." });
  const u = db.prepare("SELECT * FROM users WHERE username=? AND active=1").get(String(req.body.username || "").trim());
  if (!u || !bcrypt.compareSync(req.body.password || "", u.password)) {
    entry.count += 1; loginAttempts.set(key, entry);
    return res.status(401).json({ error: "Credenciais inválidas." });
  }
  loginAttempts.delete(key);
  req.session.regenerate((err) => {
    if (err) return next(err);
    req.session.u = { id: u.id, name: u.name, role: u.role };
    req.session.save((saveErr) => saveErr ? next(saveErr) : res.json(req.session.u));
  });
});
app.post("/api/logout", (req, res) => req.session.destroy(() => res.json({ ok: true })));
app.get("/api/me", auth, (req, res) => res.json(req.session.u));

app.get("/api/backup", auth, owner, (req, res) => {
  const payload = buildBackupPayload();
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  res.setHeader("Content-Disposition", `attachment; filename="sabores2f-backup-${stamp}.json"`);
  res.json(payload);
});

app.post("/api/restore", auth, owner, (req, res) => {
  const b = req.body;
  const arrayFields = ["products", "sales", "items", "supplies", "product_recipes", "funders", "debt_entries", "obligations", "expenses", "moves", "sale_consumptions", "obligation_payments", "users"];
  if (!b || typeof b !== "object" || Array.isArray(b) ||
      !Array.isArray(b.products) || !Array.isArray(b.sales) ||
      arrayFields.some((key) => b[key] !== undefined && !Array.isArray(b[key]))) {
    return res.status(400).json({ error: "Ficheiro de backup inválido ou com estrutura incompatível." });
  }
  const requiredRows = [
    ["products", ["id", "name", "category", "price"]],
    ["sales", ["id", "total", "payment", "status", "created"]]
  ];
  for (const [key, fields] of requiredRows) {
    if (b[key].some((row) => !row || typeof row !== "object" || fields.some((field) => row[field] === undefined || row[field] === null))) {
      return res.status(400).json({ error: `Backup inválido: existem registos incompletos em ${key}.` });
    }
  }
  if (JSON.stringify(b).length > 20 * 1024 * 1024) {
    return res.status(413).json({ error: "Backup demasiado grande para restauro por esta interface." });
  }

  const safetyFile = path.join(
    BACKUP_DIR,
    `pre-restore-${maputoDateTimeKey().replace(/[ :]/g, "-")}.json`
  );
  fs.writeFileSync(safetyFile, JSON.stringify(buildBackupPayload(), null, 2));

  try {
  db.transaction(() => {
    db.exec("DELETE FROM sale_consumptions; DELETE FROM obligation_payments; DELETE FROM items; DELETE FROM sales; DELETE FROM expenses; DELETE FROM moves; DELETE FROM product_recipes; DELETE FROM supplies; DELETE FROM products; DELETE FROM debt_entries; DELETE FROM funders; DELETE FROM obligations;");
    const insP = db.prepare("INSERT INTO products(id,name,category,packaging,price,cost,avg_cost,image,active,track,stock,minstock) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)");
    for (const p of b.products) insP.run(p.id, p.name, p.category, p.packaging || "", p.price, p.cost || 0, p.avg_cost || 0, p.image || "", p.active ?? 1, p.track ?? 0, p.stock ?? 0, p.minstock ?? 0);
    const insSup = db.prepare("INSERT INTO supplies(id,name,unit,stock,minstock,avg_cost,shared_pool,active) VALUES(?,?,?,?,?,?,?,?)");
    for (const s of b.supplies || []) insSup.run(s.id, s.name, s.unit || "un", s.stock ?? 0, s.minstock ?? 0, s.avg_cost ?? 0, s.shared_pool ?? 0, s.active ?? 1);
    const insR = db.prepare("INSERT INTO product_recipes(product_id,supply_id,qty_per_unit,optional,note) VALUES(?,?,?,?,?)");
    for (const r of b.product_recipes || []) insR.run(r.product_id, r.supply_id, r.qty_per_unit ?? 1, r.optional ?? 0, r.note || "");
    const insF = db.prepare("INSERT INTO funders(id,name,kind,phone,default_rate,principal_balance,interest_balance,active,created) VALUES(?,?,?,?,?,?,?,?,?)");
    for (const f of b.funders || []) insF.run(f.id, f.name, f.kind || "pessoa", f.phone || "", f.default_rate || 0, f.principal_balance || 0, f.interest_balance || 0, f.active ?? 1, f.created);
    const insD = db.prepare("INSERT INTO debt_entries(id,funder_id,entry_type,principal_delta,interest_delta,rate_percent,due_date,payment_method,ref_table,ref_id,note,user_name,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)");
    for (const d of b.debt_entries || []) insD.run(d.id, d.funder_id, d.entry_type, d.principal_delta || 0, d.interest_delta || 0, d.rate_percent || 0, d.due_date || "", d.payment_method || "", d.ref_table || "", d.ref_id || null, d.note || "", d.user_name || "", d.created);
    const insO = db.prepare("INSERT INTO obligations(id,title,category,amount,frequency,due_date,source,funder_id,beneficiary,status,last_paid_at,notes,created,paid_amount) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    for (const o of b.obligations || []) insO.run(o.id, o.title, o.category || "Outros", o.amount || 0, o.frequency || "monthly", o.due_date, o.source || "cash", o.funder_id || null, o.beneficiary || "", o.status || "pending", o.last_paid_at || null, o.notes || "", o.created, o.paid_amount || 0);
    const insSa = db.prepare("INSERT INTO sales(id,total,cogs_amount,payment,amount_paid,change_amount,status,customer_name,customer_phone,note,paid_at,voided_at,void_reason,user_id,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    for (const s of b.sales || []) insSa.run(s.id, s.total, s.cogs_amount ?? 0, s.payment, s.amount_paid ?? 0, s.change_amount ?? 0, s.status, s.customer_name, s.customer_phone, s.note, s.paid_at, s.voided_at || null, s.void_reason || null, s.user_id, s.created);
    const insIt = db.prepare("INSERT INTO items(id,sale_id,product_id,name,qty,price,total) VALUES(?,?,?,?,?,?,?)");
    for (const i of b.items || []) insIt.run(i.id, i.sale_id, i.product_id, i.name, i.qty, i.price, i.total);
    const insEx = db.prepare("INSERT INTO expenses(id,description,amount,source,funder_id,interest_rate,category,status,voided_at,created) VALUES(?,?,?,?,?,?,?,?,?,?)");
    for (const e of b.expenses || []) insEx.run(e.id, e.description, e.amount, e.source, e.funder_id || null, e.interest_rate || 0, e.category, e.status || "active", e.voided_at || null, e.created);
    const insMv = db.prepare("INSERT INTO moves(id,product_id,supply_id,kind,qty,unit_cost,source,funder_id,interest_rate,note,status,voided_at,void_reason,user_name,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    for (const m of b.moves || []) insMv.run(m.id, m.product_id, m.supply_id, m.kind, m.qty, m.unit_cost ?? 0, m.source || "cash", m.funder_id || null, m.interest_rate || 0, m.note || "", m.status || "active", m.voided_at || null, m.void_reason || null, m.user_name || "", m.created);
    const insC = db.prepare("INSERT INTO sale_consumptions(id,sale_id,item_id,supply_id,supply_name,qty,unit_cost,created) VALUES(?,?,?,?,?,?,?,?)");
    for (const c of b.sale_consumptions || []) insC.run(c.id,c.sale_id,c.item_id,c.supply_id,c.supply_name,c.qty,c.unit_cost||0,c.created);
    const insOP = db.prepare("INSERT INTO obligation_payments(id,obligation_id,due_date,amount,payment_method,user_name,created) VALUES(?,?,?,?,?,?,?)");
    for (const p of b.obligation_payments || []) insOP.run(p.id,p.obligation_id,p.due_date || "",p.amount,p.payment_method,p.user_name,p.created);
    if (Array.isArray(b.users) && b.users.length) {
      db.prepare("DELETE FROM users").run();
      const insU = db.prepare("INSERT INTO users(id,name,username,password,role,active) VALUES(?,?,?,?,?,?)");
      for (const u of b.users) insU.run(u.id,u.name,u.username,u.password,u.role,u.active ?? 1);
    }
  })();
  const fkProblems = db.pragma("foreign_key_check");
  if (fkProblems.length) throw new Error("Restauro bloqueado: foram detectadas referências inválidas entre registos.");
  db.pragma("wal_checkpoint(TRUNCATE)");
  res.json({ ok: true, safety_backup: path.basename(safetyFile) });
  } catch (e) {
    console.error("[RESTORE] Falha; transacção revertida:", e.message);
    return res.status(400).json({ error: "Não foi possível restaurar este backup. A base de dados anterior foi preservada." });
  }
});

app.get("/api/obligations", auth, owner, (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const rows = db.prepare(`
    SELECT o.*, f.name funder_name
    FROM obligations o LEFT JOIN funders f ON f.id=o.funder_id
    ORDER BY CASE WHEN o.status='pending' THEN 0 ELSE 1 END, o.due_date ASC, o.id DESC
  `).all().map((o) => {
    let urgency = "ok";
    if (o.status === "pending" && o.due_date) {
      if (o.due_date < today) urgency = "overdue";
      else if (o.due_date === today) urgency = "today";
      else if (o.due_date <= addDaysIso(today, 7)) urgency = "soon";
    }
    return { ...o, urgency };
  });
  res.json(rows);
});

app.post("/api/obligations", auth, owner, (req, res) => {
  const title = (req.body.title || "").trim();
  const category = ["Salários", "Renda", "Água", "Energia", "Financiamento", "Outros"].includes(req.body.category) ? req.body.category : "Outros";
  const amount = Number(req.body.amount) || 0;
  const frequency = ["monthly", "weekly", "once"].includes(req.body.frequency) ? req.body.frequency : "monthly";
  const due_date = (req.body.due_date || "").trim();
  const source = req.body.source === "funder" ? "funder" : "cash";
  const funder_id = source === "funder" ? Number(req.body.funder_id) || null : null;
  const funding_rate = source === "funder" ? Math.max(0, Number(req.body.funding_rate) || 0) : 0;
  const beneficiary = (req.body.beneficiary || "").trim();
  const notes = (req.body.notes || "").trim();
  if (!title || amount <= 0 || (frequency !== "once" && !/^\d{4}-\d{2}-\d{2}$/.test(due_date))) {
    return res.status(400).json({ error: frequency === "once" ? "Indique descrição e valor válidos." : "Indique descrição, valor e data de vencimento válida (AAAA-MM-DD)." });
  }
  const r = db.prepare(`
    INSERT INTO obligations(title,category,amount,frequency,due_date,source,funder_id,funding_rate,beneficiary,status,notes)
    VALUES(?,?,?,?,?,?,?,?,?, 'pending', ?)
  `).run(title, category, amount, frequency, due_date, source, funder_id, funding_rate, beneficiary, notes);
  res.json({ ok: true, id: r.lastInsertRowid });
});

app.post("/api/obligations/:id/pay", auth, owner, (req, res) => {
  const id = Number(req.params.id);
  const amount = Number(req.body.amount);
  const method = ["cash", "mpesa", "emola", "bank", "card", "other"].includes(req.body.payment_method) ? req.body.payment_method : "cash";
  const fundingDueDate = String(req.body.funding_due_date || "").trim();
  if (fundingDueDate && !/^\d{4}-\d{2}-\d{2}$/.test(fundingDueDate)) return res.status(400).json({ error: "Data prevista de reembolso inválida." });
  if (!Number.isFinite(id) || id < 1 || !Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: "Indique um valor de pagamento válido." });
  try {
    const result = db.transaction(() => {
      const o = db.prepare("SELECT * FROM obligations WHERE id=?").get(id);
      if (!o) throw new Error("Obrigação não encontrada.");
      if (o.status === "paid") throw new Error("Esta obrigação já está totalmente paga.");
      const paidBefore = Number(o.paid_amount) || 0;
      const outstanding = Math.max(0, Number(o.amount) - paidBefore);
      if (amount > outstanding + 0.001) throw new Error("O pagamento excede o saldo em falta.");
      const payment = db.prepare("INSERT INTO obligation_payments(obligation_id,due_date,amount,payment_method,user_name) VALUES(?,?,?,?,?)").run(o.id, o.due_date, amount, method, req.session.u.name);
      if (o.source === "funder") {
        const f = db.prepare("SELECT * FROM funders WHERE id=? AND active=1").get(o.funder_id);
        if (!f) throw new Error("Financiador associado não encontrado. Verifique a obrigação.");
        const rate = Math.max(0, Number(o.funding_rate) || Number(f.default_rate) || 0);
        registerFundingDebt({ funder_id: f.id, amount, rate_percent: rate, due_date: fundingDueDate, ref_table: "obligation_payments", ref_id: payment.lastInsertRowid, note: "Obrigação paga pelo financiador: " + o.category + " · " + o.title, user_name: req.session.u.name });
      } else {
        db.prepare("INSERT INTO expenses(description,amount,source,category,status,created) VALUES(?,?,?,?, 'active',CURRENT_TIMESTAMP)").run(o.category + ": " + o.title + (o.beneficiary ? " (" + o.beneficiary + ")" : ""), Math.round(amount), method === "cash" ? "cash" : "digital", o.category);
      }
      const paidAfter = paidBefore + amount;
      const fullyPaid = paidAfter >= Number(o.amount) - 0.001;
      if (fullyPaid && o.frequency !== "once") {
        const nextDue = o.frequency === "monthly" ? addMonthsKeepDay(o.due_date, 1) : addDaysIso(o.due_date, 7);
        db.prepare("UPDATE obligations SET paid_amount=0,due_date=?,last_paid_at=CURRENT_TIMESTAMP,status='pending' WHERE id=?").run(nextDue, o.id);
      } else {
        db.prepare("UPDATE obligations SET paid_amount=?,last_paid_at=CURRENT_TIMESTAMP,status=? WHERE id=?").run(paidAfter, fullyPaid ? "paid" : "pending", o.id);
      }
      return { paid_amount: fullyPaid && o.frequency !== "once" ? 0 : paidAfter, outstanding: fullyPaid ? 0 : Math.max(0, Number(o.amount)-paidAfter), fully_paid: fullyPaid, funding_registered: o.source === "funder" };
    })();
    res.json({ ok: true, ...result });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.delete("/api/obligations/:id", auth, owner, (req, res) => {
  db.prepare("DELETE FROM obligations WHERE id=?").run(req.params.id);
  res.json({ ok: true });
});

app.get("/api/reminders", auth, (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const in7 = addDaysIso(today, 7);
  const isOwner = req.session.u.role === "owner";

  const obligations = isOwner
    ? db.prepare("SELECT id,title,category,amount,due_date,frequency,beneficiary FROM obligations WHERE status='pending' AND due_date!='' AND due_date<=? ORDER BY due_date ASC").all(in7)
    : [];
  const loanReminders = isOwner
    ? db.prepare(`
        SELECT d.id, d.due_date, d.principal_delta, d.interest_delta, d.note, f.name funder_name
        FROM debt_entries d JOIN funders f ON f.id=d.funder_id
        WHERE d.entry_type='funding' AND d.due_date!='' AND d.due_date<=?
        ORDER BY d.due_date ASC LIMIT 30
      `).all(in7)
    : [];
  const pendingSales = db.prepare("SELECT id,customer_name,total,created FROM sales WHERE status='pending' ORDER BY id DESC LIMIT 30").all();
  const lowProducts = db.prepare("SELECT name,stock,minstock FROM products WHERE active=1 AND track=1 AND stock<=minstock").all();
  const lowSupplies = db.prepare("SELECT name,stock,minstock,unit FROM supplies WHERE active=1 AND stock<=minstock").all();

  const items = [];
  for (const o of obligations) {
    const level = o.due_date < today ? "overdue" : (o.due_date === today ? "today" : "soon");
    items.push({ type: "obligation", level, date: o.due_date, title: `${o.category}: ${o.title}`, detail: `${o.beneficiary ? o.beneficiary + " · " : ""}${Math.round(o.amount)} MT (${o.frequency})` });
  }
  for (const l of loanReminders) {
    const level = l.due_date < today ? "overdue" : (l.due_date === today ? "today" : "soon");
    items.push({ type: "loan", level, date: l.due_date, title: `Empréstimo · ${l.funder_name}`, detail: `${l.note || "Dívida"} · ${Math.round((l.principal_delta || 0) + (l.interest_delta || 0))} MT` });
  }
  for (const s of pendingSales) {
    items.push({ type: "credit", level: "soon", date: (s.created || "").slice(0, 10), title: `Fiado #${s.id} · ${s.customer_name || "Cliente"}`, detail: `Em aberto: ${Math.round(s.total)} MT` });
  }
  for (const p of lowProducts) {
    items.push({ type: "stock", level: p.stock <= 0 ? "overdue" : "today", date: today, title: `Bebida em baixo: ${p.name}`, detail: `Stock ${p.stock} / mín. ${p.minstock}` });
  }
  for (const s of lowSupplies) {
    items.push({ type: "stock", level: s.stock <= 0 ? "overdue" : "today", date: today, title: `Insumo em baixo: ${s.name}`, detail: `Stock ${s.stock} ${s.unit} / mín. ${s.minstock}` });
  }

  res.json({ today, items });
});

app.get("/api/business-health", auth, owner, (req, res) => {
  const days = Math.max(7, Math.min(90, Number(req.query.days) || 30));
  const sinceExpr = `-${days} days`;

  const rev = db.prepare("SELECT COALESCE(SUM(total),0) n, COALESCE(SUM(cogs_amount),0) cogs FROM sales WHERE status='paid' AND date(COALESCE(paid_at,created))>=date('now',?)").get(sinceExpr);
  const expAll = db.prepare("SELECT COALESCE(SUM(amount),0) n FROM expenses WHERE status='active' AND date(created)>=date('now',?)").get(sinceExpr).n;
  const buyAll = db.prepare("SELECT COALESCE(SUM(unit_cost),0) n FROM moves WHERE status='active' AND kind='compra' AND date(created)>=date('now',?)").get(sinceExpr).n;
  const debtTotal = db.prepare("SELECT COALESCE(SUM(principal_balance+interest_balance),0) n FROM funders WHERE active=1").get().n;
  const creditOpen = db.prepare("SELECT COALESCE(SUM(total),0) n FROM sales WHERE status='pending'").get().n;
  const monthlyObligations = db.prepare("SELECT COALESCE(SUM(amount),0) n FROM obligations WHERE status='pending' AND frequency='monthly'").get().n;

  const salesAllTime = db.prepare("SELECT COALESCE(SUM(total),0) n FROM sales WHERE status='paid'").get().n;
  const expAllTime = db.prepare("SELECT COALESCE(SUM(amount),0) n FROM expenses WHERE status='active' AND source='cash'").get().n;
  const buyAllTime = db.prepare("SELECT COALESCE(SUM(unit_cost),0) n FROM moves WHERE status='active' AND kind='compra' AND source='cash'").get().n;
  const cashEstimate = salesAllTime - expAllTime - buyAllTime;

  const grossMarginPct = rev.n > 0 ? ((rev.n - rev.cogs) / rev.n) * 100 : 0;
  const debtRatio = rev.n > 0 ? (debtTotal / rev.n) * 100 : (debtTotal > 0 ? 999 : 0);

  let status = "Saudável";
  const reasons = [];
  if (cashEstimate < 0) { status = "Crítico"; reasons.push("Estimativa de caixa acumulada negativa."); }
  if (debtTotal > rev.n * 1.5 && debtTotal > 0) { status = "Crítico"; reasons.push("Dívida muito superior à receita do período."); }
  if (status === "Saudável" && (monthlyObligations > rev.n * 0.45 || creditOpen > rev.n * 0.25)) {
    status = "Atenção";
    if (monthlyObligations > rev.n * 0.45) reasons.push("Custos fixos mensais pesam mais de 45% da receita.");
    if (creditOpen > rev.n * 0.25) reasons.push("Volume elevado de fiado em aberto.");
  }
  if (!reasons.length) reasons.push("Margem e cobertura de obrigações dentro dos parâmetros.");

  const dailySales = db.prepare(`
    SELECT date(COALESCE(paid_at,created)) day, COALESCE(SUM(total),0) revenue
    FROM sales WHERE status='paid' AND date(COALESCE(paid_at,created))>=date('now',?)
    GROUP BY day ORDER BY day ASC
  `).all(sinceExpr);
  const dailyOut = db.prepare(`
    SELECT day, SUM(amt) outflows FROM (
      SELECT date(created) day, amount amt FROM expenses WHERE status='active' AND date(created)>=date('now',?)
      UNION ALL
      SELECT date(created) day, unit_cost amt FROM moves WHERE status='active' AND kind='compra' AND date(created)>=date('now',?)
    ) GROUP BY day ORDER BY day ASC
  `).all(sinceExpr, sinceExpr);

  const outMap = new Map(dailyOut.map((r) => [r.day, r.outflows]));
  const saleMap = new Map(dailySales.map((r) => [r.day, r.revenue]));
  const daysSet = new Set([...dailySales.map((r) => r.day), ...dailyOut.map((r) => r.day)]);
  const series = Array.from(daysSet).sort().map((day) => ({ day, revenue: saleMap.get(day) || 0, outflows: outMap.get(day) || 0 }));

  const expenseBreakdown = db.prepare(`
    SELECT category, COALESCE(SUM(amount),0) total
    FROM expenses WHERE status='active' AND date(created)>=date('now',?)
    GROUP BY category ORDER BY total DESC
  `).all(sinceExpr);

  res.json({
    days, status, reasons, revenue: rev.n, cogs: rev.cogs,
    gross_margin_pct: Number(grossMarginPct.toFixed(1)), expenses_period: expAll, purchases_period: buyAll,
    debt_total: debtTotal, debt_ratio_pct: Number(debtRatio.toFixed(1)), credit_open: creditOpen,
    monthly_obligations: monthlyObligations, cash_estimate: cashEstimate, series, expense_breakdown: expenseBreakdown
  });
});

app.get("/api/funders", auth, owner, (req, res) => {
  const funders = db.prepare("SELECT * FROM funders WHERE active=1 ORDER BY name").all();
  const totals = funders.reduce((acc, f) => {
    acc.principal += Number(f.principal_balance) || 0;
    acc.interest += Number(f.interest_balance) || 0;
    return acc;
  }, { principal: 0, interest: 0 });
  res.json({
    funders,
    total_principal: totals.principal,
    total_interest: totals.interest,
    total_debt: totals.principal + totals.interest,
    entries: db.prepare(`
      SELECT d.*, f.name funder_name, f.kind funder_kind
      FROM debt_entries d JOIN funders f ON f.id=d.funder_id
      ORDER BY d.id DESC LIMIT 200
    `).all()
  });
});

app.post("/api/funders", auth, owner, (req, res) => {
  const name = (req.body.name || "").trim();
  const kind = ["banco", "pessoa", "socio"].includes(req.body.kind) ? req.body.kind : "pessoa";
  const phone = (req.body.phone || "").trim();
  const default_rate = Math.max(0, Number(req.body.default_rate) || 0);
  if (!name) return res.status(400).json({ error: "Indique o nome do financiador." });
  try {
    const r = db.prepare("INSERT INTO funders(name,kind,phone,default_rate) VALUES(?,?,?,?)").run(name, kind, phone, default_rate);
    res.json({ ok: true, id: r.lastInsertRowid });
  } catch (_) {
    res.status(400).json({ error: "Já existe um financiador com esse nome." });
  }
});

app.patch("/api/funders/:id", auth, owner, (req, res) => {
  const id = Number(req.params.id);
  const f = db.prepare("SELECT * FROM funders WHERE id=? AND active=1").get(id);
  if (!f) return res.status(404).json({ error: "Financiador não encontrado." });

  const name = req.body.name !== undefined ? String(req.body.name).trim() : f.name;
  const kind = ["banco", "pessoa", "socio"].includes(req.body.kind) ? req.body.kind : f.kind;
  const phone = req.body.phone !== undefined ? String(req.body.phone).trim() : f.phone;
  const default_rate = req.body.default_rate !== undefined ? Math.max(0, Number(req.body.default_rate) || 0) : f.default_rate;
  if (!name) return res.status(400).json({ error: "Nome obrigatório." });

  db.prepare("UPDATE funders SET name=?, kind=?, phone=?, default_rate=? WHERE id=?")
    .run(name, kind, phone, default_rate, id);
  res.json({ ok: true });
});

app.patch("/api/funders/entries/:id", auth, owner, (req, res) => {
  const id = Number(req.params.id);
  const amount = Number(req.body.amount);
  const rate = Number(req.body.rate_percent);
  const due_date = String(req.body.due_date || "").trim();
  const note = String(req.body.note || "").trim();
  const created = normalizeDateInput(req.body.date);
  if (!Number.isInteger(id) || id <= 0 || !Number.isFinite(amount) || amount <= 0 || !Number.isFinite(rate) || rate < 0) {
    return res.status(400).json({ error: "Indique um valor e uma taxa válidos." });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due_date)) return res.status(400).json({ error: "Indique uma data de pagamento válida." });
  try {
    db.transaction(() => {
      const entry = db.prepare("SELECT * FROM debt_entries WHERE id=? AND entry_type='funding' AND ref_table='loan'").get(id);
      if (!entry) throw new Error("Só é possível editar empréstimos registados directamente nesta área.");
      const payments = db.prepare("SELECT COUNT(*) n FROM debt_entries WHERE funder_id=? AND entry_type='payment'").get(entry.funder_id).n;
      if (payments > 0) throw new Error("Este financiador já tem pagamentos registados. Para proteger o histórico, não é possível editar este empréstimo.");
      const interestRows = entry.ref_id != null
        ? db.prepare("SELECT * FROM debt_entries WHERE funder_id=? AND entry_type='interest' AND ref_table='loan' AND ref_id=?").all(entry.funder_id, entry.ref_id)
        : db.prepare("SELECT * FROM debt_entries WHERE funder_id=? AND entry_type='interest' AND ref_table='loan' AND ref_id IS NULL AND created=? AND rate_percent=? AND ABS(interest_delta - (? * ? / 100.0)) < 0.001").all(entry.funder_id, entry.created, Number(entry.rate_percent) || 0, Number(entry.principal_delta) || 0, Number(entry.rate_percent) || 0);
      const oldInterest = interestRows.reduce((sum, row) => sum + (Number(row.interest_delta) || 0), 0);
      const oldPrincipal = Number(entry.principal_delta) || 0;
      const newInterest = amount * rate / 100;
      const f = db.prepare("SELECT * FROM funders WHERE id=?").get(entry.funder_id);
      if (!f || Number(f.principal_balance) - oldPrincipal + amount < -0.001 || Number(f.interest_balance) - oldInterest + newInterest < -0.001) {
        throw new Error("O saldo do financiador não permite esta alteração.");
      }
      db.prepare("UPDATE funders SET principal_balance=principal_balance+?, interest_balance=interest_balance+? WHERE id=?")
        .run(amount - oldPrincipal, newInterest - oldInterest, entry.funder_id);
      db.prepare("UPDATE debt_entries SET principal_delta=?, interest_delta=0, rate_percent=?, due_date=?, note=?, created=?, user_name=?, ref_id=COALESCE(ref_id,id) WHERE id=?")
        .run(amount, rate, due_date, note, created, req.session.u.name, id);
      if (newInterest > 0) {
        const interestNote = `Juro (${rate}%) · ${note}`;
        if (interestRows.length) {
          db.prepare("UPDATE debt_entries SET interest_delta=?, rate_percent=?, due_date=?, note=?, created=?, user_name=? WHERE id=?")
            .run(newInterest, rate, due_date, interestNote, created, req.session.u.name, interestRows[0].id);
          if (interestRows.length > 1) db.prepare("DELETE FROM debt_entries WHERE id IN (" + interestRows.slice(1).map(() => "?").join(",") + ")").run(...interestRows.slice(1).map(row => row.id));
        } else {
          db.prepare("INSERT INTO debt_entries(funder_id,entry_type,principal_delta,interest_delta,rate_percent,due_date,ref_table,ref_id,note,user_name,created) VALUES(?,'interest',0,?,?,?,'loan',?,?,?,?)")
            .run(entry.funder_id, newInterest, rate, due_date, entry.ref_id, interestNote, req.session.u.name, created);
        }
      } else if (interestRows.length) {
        db.prepare("DELETE FROM debt_entries WHERE id IN (" + interestRows.map(() => "?").join(",") + ")").run(...interestRows.map(row => row.id));
      }
    })();
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.delete("/api/funders/entries/:id", auth, owner, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Registo inválido." });
  try {
    db.transaction(() => {
      const entry = db.prepare("SELECT * FROM debt_entries WHERE id=? AND entry_type='funding' AND ref_table='loan'").get(id);
      if (!entry) throw new Error("Só é possível apagar empréstimos registados directamente nesta área.");
      const payments = db.prepare("SELECT COUNT(*) n FROM debt_entries WHERE funder_id=? AND entry_type='payment'").get(entry.funder_id).n;
      if (payments > 0) throw new Error("Este financiador já tem pagamentos registados. Não é possível apagar o empréstimo sem comprometer o histórico.");
      const interestRows = entry.ref_id != null
        ? db.prepare("SELECT * FROM debt_entries WHERE funder_id=? AND entry_type='interest' AND ref_table='loan' AND ref_id=?").all(entry.funder_id, entry.ref_id)
        : db.prepare("SELECT * FROM debt_entries WHERE funder_id=? AND entry_type='interest' AND ref_table='loan' AND ref_id IS NULL AND created=? AND rate_percent=? AND ABS(interest_delta - (? * ? / 100.0)) < 0.001").all(entry.funder_id, entry.created, Number(entry.rate_percent) || 0, Number(entry.principal_delta) || 0, Number(entry.rate_percent) || 0);
      const principal = Number(entry.principal_delta) || 0;
      const interest = interestRows.reduce((sum, row) => sum + (Number(row.interest_delta) || 0), 0);
      const f = db.prepare("SELECT * FROM funders WHERE id=?").get(entry.funder_id);
      if (!f || Number(f.principal_balance) + 0.001 < principal || Number(f.interest_balance) + 0.001 < interest) {
        throw new Error("O saldo actual não permite apagar este registo com segurança.");
      }
      db.prepare("UPDATE funders SET principal_balance=principal_balance-?, interest_balance=interest_balance-? WHERE id=?")
        .run(principal, interest, entry.funder_id);
      db.prepare("DELETE FROM debt_entries WHERE funder_id=? AND ref_table='loan' AND ref_id=?").run(entry.funder_id, entry.ref_id);
    })();
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.post("/api/funders/entries/:id/rate", auth, owner, (req, res) => {
  const id = Number(req.params.id);
  const newRate = Math.max(0, Number(req.body.rate_percent));
  if (Number.isNaN(newRate)) return res.status(400).json({ error: "Percentagem inválida." });

  try {
    db.transaction(() => {
      const entry = db.prepare("SELECT * FROM debt_entries WHERE id=? AND entry_type='funding'").get(id);
      if (!entry) throw new Error("Lançamento de empréstimo/compra financiada não encontrado.");

      const principal = Number(entry.principal_delta) || 0;
      const oldRate = Number(entry.rate_percent) || 0;
      const oldInterest = principal * (oldRate / 100);
      const newInterest = principal * (newRate / 100);
      const diffInterest = newInterest - oldInterest;

      db.prepare("UPDATE debt_entries SET rate_percent=? WHERE id=?").run(newRate, id);
      db.prepare("UPDATE funders SET interest_balance = MAX(0, interest_balance + ?) WHERE id=?")
        .run(diffInterest, entry.funder_id);

      db.prepare(`
        INSERT INTO debt_entries(funder_id,entry_type,principal_delta,interest_delta,rate_percent,due_date,note,user_name)
        VALUES(?, 'interest', 0, ?, ?, ?, ?, ?)
      `).run(
        entry.funder_id,
        diffInterest,
        newRate,
        entry.due_date || "",
        `Ajuste de taxa (${oldRate}% → ${newRate}%) no lançamento #${id}`,
        req.session.u.name
      );
    })();
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post("/api/funders/loan", auth, owner, (req, res) => {
  const funder_id = Number(req.body.funder_id);
  const amount = Number(req.body.amount) || 0;
  const rate_percent = Math.max(0, Number(req.body.rate_percent) || 0);
  const due_date = (req.body.due_date || "").trim();
  const note = (req.body.note || "Empréstimo externo").trim();
  const created = normalizeDateInput(req.body.date);
  if (!funder_id || amount <= 0) return res.status(400).json({ error: "Financiador e valor são obrigatórios." });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due_date)) return res.status(400).json({ error: "Indique a data de pagamento do empréstimo." });
  try {
    db.transaction(() => {
      registerFundingDebt({ funder_id, amount, rate_percent, due_date, ref_table: "loan", note, user_name: req.session.u.name, created });
    })();
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post("/api/funders/pay", auth, owner, (req, res) => {
  const funder_id = Number(req.body.funder_id);
  const amount = Number(req.body.amount) || 0;
  const payment_method = (req.body.payment_method || "cash").trim();
  const note = (req.body.note || "Abatimento de dívida").trim();
  if (!funder_id || amount <= 0) return res.status(400).json({ error: "Financiador e valor de pagamento são obrigatórios." });

  try {
    db.transaction(() => {
      const f = db.prepare("SELECT * FROM funders WHERE id=? AND active=1").get(funder_id);
      if (!f) throw new Error("Financiador não encontrado.");
      const totalDue = (f.principal_balance || 0) + (f.interest_balance || 0);
      if (amount > totalDue + 0.001) throw new Error("Valor excede a dívida atual deste financiador.");
      const payInterest = Math.min(f.interest_balance || 0, amount);
      const payPrincipal = amount - payInterest;
      db.prepare("UPDATE funders SET interest_balance=interest_balance-?, principal_balance=principal_balance-? WHERE id=?")
        .run(payInterest, payPrincipal, funder_id);
      db.prepare(`
        INSERT INTO debt_entries(funder_id,entry_type,principal_delta,interest_delta,due_date,payment_method,note,user_name)
        VALUES(?,'payment',?,?,'', ?,?,?)
      `).run(funder_id, -payPrincipal, -payInterest, payment_method, note, req.session.u.name);
    })();
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/products", auth, (req, res) => res.json(db.prepare("SELECT * FROM products WHERE active=1 ORDER BY category,name").all()));

app.post("/api/products", auth, owner, (req, res) => {
  const b = req.body;
  const name = (b.name || "").trim();
  const category = (b.category || "Refeições").trim();
  const packaging = (b.packaging || "").trim();
  const price = Number(b.price);
  if (!name || !price || price < 1) return res.status(400).json({ error: "Nome e preço válido são obrigatórios." });
  const isDrink = ["Refresco", "Água", "Sumo", "Bebidas"].includes(category);
  const track = isDrink || b.track ? 1 : 0;
  const r = db.prepare("INSERT INTO products(name,category,packaging,price,cost,avg_cost,image,track,stock,minstock) VALUES(?,?,?,?,?,?,?,?,?,?)")
    .run(name, category, packaging, price, Number(b.cost) || 0, Number(b.cost) || 0, b.image || "", track, Number(b.stock) || 0, Number(b.minstock) || 0);
  res.json({ ok: true, id: r.lastInsertRowid });
});

app.patch("/api/products/:id", auth, owner, (req, res) => {
  const p = db.prepare("SELECT * FROM products WHERE id=?").get(req.params.id);
  if (!p) return res.status(404).json({ error: "Produto não encontrado" });
  const b = req.body;
  db.prepare("UPDATE products SET name=?,category=?,packaging=?,price=?,image=?,track=?,stock=?,minstock=? WHERE id=?")
    .run(b.name ?? p.name, b.category ?? p.category, b.packaging ?? p.packaging, b.price ?? p.price,
      b.image === undefined ? p.image : b.image, b.track === undefined ? p.track : b.track ? 1 : 0,
      b.stock ?? p.stock, b.minstock ?? p.minstock, p.id);
  res.json({ ok: true });
});

app.get("/api/recipes", auth, (req, res) => {
  res.json(db.prepare(`
    SELECT r.product_id, r.supply_id, r.qty_per_unit, r.optional, r.note,
           p.name product_name, p.category, s.name supply_name, s.unit, s.avg_cost
    FROM product_recipes r JOIN products p ON p.id=r.product_id JOIN supplies s ON s.id=r.supply_id
    ORDER BY p.category, p.name, s.name
  `).all());
});

app.post("/api/recipes", auth, owner, (req, res) => {
  const product_id = Number(req.body.product_id);
  const supply_id = Number(req.body.supply_id);
  const qty_per_unit = Number(req.body.qty_per_unit);
  const optional = req.body.optional ? 1 : 0;
  const note = (req.body.note || "").trim();
  if (!product_id || !supply_id || !qty_per_unit || qty_per_unit <= 0) return res.status(400).json({ error: "Dados da receita inválidos." });
  db.prepare(`
    INSERT INTO product_recipes(product_id,supply_id,qty_per_unit,optional,note) VALUES(?,?,?,?,?)
    ON CONFLICT(product_id,supply_id) DO UPDATE SET qty_per_unit=excluded.qty_per_unit, optional=excluded.optional, note=excluded.note
  `).run(product_id, supply_id, qty_per_unit, optional, note);
  res.json({ ok: true });
});

app.post("/api/recipes/bulk", auth, owner, (req, res) => {
  const category = (req.body.category || "").trim();
  const supply_id = Number(req.body.supply_id);
  const qty_per_unit = Number(req.body.qty_per_unit);
  const optional = req.body.optional ? 1 : 0;
  const note = (req.body.note || "").trim();
  if (!category || !supply_id || !qty_per_unit || qty_per_unit <= 0) return res.status(400).json({ error: "Categoria, insumo e quantidade são obrigatórios." });
  const targets = db.prepare("SELECT id FROM products WHERE active=1 AND category=?").all(category);
  const stmt = db.prepare(`
    INSERT INTO product_recipes(product_id,supply_id,qty_per_unit,optional,note) VALUES(?,?,?,?,?)
    ON CONFLICT(product_id,supply_id) DO UPDATE SET qty_per_unit=excluded.qty_per_unit, optional=excluded.optional, note=excluded.note
  `);
  db.transaction(() => { for (const t of targets) stmt.run(t.id, supply_id, qty_per_unit, optional, note); })();
  res.json({ ok: true, updated: targets.length });
});

app.delete("/api/recipes/:productId/:supplyId", auth, owner, (req, res) => {
  db.prepare("DELETE FROM product_recipes WHERE product_id=? AND supply_id=?").run(req.params.productId, req.params.supplyId);
  res.json({ ok: true });
});

app.post("/api/sales", auth, (req, res) => {
  const a = req.body.items || [];
  const mode = req.body.mode === "credit" ? "credit" : "paid";
  const pay = mode === "credit" ? "credit" : req.body.payment || "cash";
  const status = mode === "credit" ? "pending" : "paid";
  const customer_name = (req.body.customer_name || "").trim();
  const customer_phone = (req.body.customer_phone || "").trim();
  const note = (req.body.note || "").trim();
  const createdAt = normalizeDateInput(req.body.date) || new Date().toISOString().replace("T", " ").slice(0, 19);

  if (!a.length) return res.status(400).json({ error: "Venda vazia" });
  if (mode === "credit" && !customer_name) return res.status(400).json({ error: "Indique o nome do cliente para pedidos em Fiado." });

  const grouped = new Map();
  for (const x of a) {
    const id = Number(x.id), qty = Number(x.qty);
    if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(qty) || qty < 1) return res.status(400).json({ error: "Produto ou quantidade inválida." });
    grouped.set(id, (grouped.get(id) || 0) + qty);
  }
  const lines = [];
  for (const [id, qty] of grouped) {
    const p = db.prepare("SELECT * FROM products WHERE id=? AND active=1").get(id);
    if (!p) return res.status(400).json({ error: "Produto inválido ou inactivo." });
    lines.push({ p, qty, total: p.price * qty });
  }
  const total = lines.reduce((v, x) => v + x.total, 0);
  const tendered = req.body.amount_paid === undefined || req.body.amount_paid === "" ? total : Number(req.body.amount_paid);
  if (status === "paid" && pay === "cash" && (!Number.isFinite(tendered) || tendered < total)) return res.status(400).json({ error: "Valor entregue inferior ao total." });
  const amount_paid = status === "paid" && pay === "cash" ? tendered : total;
  const change_amount = status === "paid" && pay === "cash" ? Math.max(0, amount_paid - total) : 0;
  const recipeStmt = db.prepare("SELECT r.supply_id,r.qty_per_unit,s.name supply_name,s.avg_cost FROM product_recipes r JOIN supplies s ON s.id=r.supply_id WHERE r.product_id=? AND r.optional=0");

  let result;
  try {
    result = db.transaction(() => {
    const paidAt = status === "paid" ? createdAt : null;
    const z = db.prepare("INSERT INTO sales(total,cogs_amount,payment,amount_paid,change_amount,status,customer_name,customer_phone,note,paid_at,user_id,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(total, 0, pay, amount_paid, change_amount, status, customer_name || null, customer_phone || null, note || null, paidAt, req.session.u.id, createdAt);
    let cogsSum = 0;
    for (const x of lines) {
      db.prepare("INSERT INTO items(sale_id,product_id,name,qty,price,total) VALUES(?,?,?,?,?,?)").run(z.lastInsertRowid, x.p.id, x.p.name, x.qty, x.p.price, x.total);
      const product = db.prepare("SELECT * FROM products WHERE id=?").get(x.p.id);
      if (product.track && product.stock < x.qty) throw new Error("Stock insuficiente: " + product.name);
      if (product.track) {
        cogsSum += x.qty * (product.avg_cost || product.cost || 0);
        db.prepare("UPDATE products SET stock=stock-? WHERE id=?").run(x.qty, product.id);
        db.prepare("INSERT INTO moves(product_id,kind,qty,note,status,user_name,created) VALUES(?,?,?,?,'active',?,?)").run(product.id, "venda", -x.qty, "Venda #" + z.lastInsertRowid, req.session.u.name, createdAt);
      }
      const itemId = db.prepare("SELECT id FROM items WHERE sale_id=? AND product_id=?").get(z.lastInsertRowid, x.p.id).id;
      for (const r of recipeStmt.all(x.p.id)) {
        const used = r.qty_per_unit * x.qty;
        const supply = db.prepare("SELECT stock FROM supplies WHERE id=?").get(r.supply_id);
        if (!supply || supply.stock < used) throw new Error("Stock insuficiente do insumo: " + r.supply_name);
        cogsSum += used * (r.avg_cost || 0);
        db.prepare("UPDATE supplies SET stock=stock-? WHERE id=?").run(used, r.supply_id);
        db.prepare("INSERT INTO sale_consumptions(sale_id,item_id,supply_id,supply_name,qty,unit_cost,created) VALUES(?,?,?,?,?,?,?)").run(z.lastInsertRowid,itemId,r.supply_id,r.supply_name,used,r.avg_cost||0,createdAt);
        db.prepare("INSERT INTO moves(supply_id,kind,qty,note,status,user_name,created) VALUES(?,?,?,?,'active',?,?)").run(r.supply_id, "consumo_receita", -used, "Venda #" + z.lastInsertRowid, req.session.u.name, createdAt);
      }
    }
    db.prepare("UPDATE sales SET cogs_amount=? WHERE id=?").run(cogsSum, z.lastInsertRowid);
    return { id: z.lastInsertRowid, cogs_amount: cogsSum };
    })();
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }

  res.json({ id: result.id, total, cogs_amount: result.cogs_amount, amount_paid, change_amount, status });
});

app.get("/api/sales", auth, (req, res) => res.json(db.prepare("SELECT sales.*,users.name operator FROM sales JOIN users ON users.id=sales.user_id ORDER BY sales.id DESC LIMIT 200").all()));

app.post("/api/sales/:id/settle", auth, (req, res) => {
  const s = db.prepare("SELECT * FROM sales WHERE id=?").get(req.params.id);
  if (!s) return res.status(404).json({ error: "Pedido não encontrado." });
  if (s.status !== "pending") return res.status(400).json({ error: "Este pedido não está pendente." });
  const allowed = ["cash", "mpesa", "emola", "card", "other"];
  const pay = allowed.includes(req.body.payment) ? req.body.payment : "cash";
  const amount_paid = pay === "cash"
    ? (req.body.amount_paid === undefined || req.body.amount_paid === "" ? Number(s.total) : Number(req.body.amount_paid))
    : Number(s.total);
  if (!Number.isFinite(amount_paid) || amount_paid < Number(s.total)) {
    return res.status(400).json({ error: "O pagamento recebido deve cobrir o total em dívida." });
  }
  const change_amount = pay === "cash" ? Math.max(0, amount_paid - s.total) : 0;
  try {
    db.transaction(() => {
      const current = db.prepare("SELECT status FROM sales WHERE id=?").get(s.id);
      if (!current || current.status !== "pending") throw new Error("O pedido já foi liquidado.");
      db.prepare("UPDATE sales SET status='paid', payment=?, amount_paid=?, change_amount=?, paid_at=CURRENT_TIMESTAMP WHERE id=?")
        .run(pay, amount_paid, change_amount, s.id);
    })();
  } catch (e) { return res.status(409).json({ error: e.message }); }
  res.json({ ok: true, change_amount });
});

app.patch("/api/sales/:id/date", auth, owner, (req, res) => {
  const dt = normalizeDateInput(req.body.date);
  if (!dt) return res.status(400).json({ error: "Data inválida (use AAAA-MM-DD)." });
  const s = db.prepare("SELECT * FROM sales WHERE id=?").get(req.params.id);
  if (!s) return res.status(404).json({ error: "Venda não encontrada." });
  const paidAt = s.status === "paid" ? dt : null;
  db.prepare("UPDATE sales SET created=?, paid_at=? WHERE id=?").run(dt, paidAt, s.id);
  res.json({ ok: true });
});

app.post("/api/sales/:id/void", auth, owner, (req, res) => {
  const s = db.prepare("SELECT * FROM sales WHERE id=?").get(req.params.id);
  if (!s) return res.status(404).json({ error: "Venda não encontrada." });
  if (s.status === "voided") return res.status(400).json({ error: "Esta venda já foi anulada." });
  const reason = (req.body.reason || "Estorno contabilístico").trim();
  const items = db.prepare("SELECT * FROM items WHERE sale_id=?").all(s.id);
  db.transaction(() => {
    for (const it of items) {
      const p = db.prepare("SELECT * FROM products WHERE id=?").get(it.product_id);
      if (p && p.track) {
        db.prepare("UPDATE products SET stock=stock+? WHERE id=?").run(it.qty, p.id);
        db.prepare("INSERT INTO moves(product_id,kind,qty,note,status,user_name) VALUES(?,?,?,?,'active',?)")
          .run(p.id, "estorno_venda", it.qty, `Estorno Venda #${s.id} (${reason})`, req.session.u.name);
      }
      const consumed = db.prepare("SELECT * FROM sale_consumptions WHERE sale_id=? AND item_id=?").all(s.id,it.id);
      for (const r of consumed) {
        db.prepare("UPDATE supplies SET stock=stock+? WHERE id=?").run(r.qty,r.supply_id);
        db.prepare("INSERT INTO moves(supply_id,kind,qty,note,status,user_name) VALUES(?,?,?,?,'active',?)")
          .run(r.supply_id,"estorno_receita",r.qty,`Estorno Venda #${s.id} (${reason})`,req.session.u.name);
      }
    }
    db.prepare("UPDATE sales SET status='voided', voided_at=CURRENT_TIMESTAMP, void_reason=? WHERE id=?").run(reason, s.id);
  })();
  res.json({ ok: true });
});

app.get("/api/dashboard", auth, (req, res) => {
  const d = maputoDateKey();
  const v = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(total),0) total, COALESCE(SUM(cogs_amount),0) cogs FROM sales WHERE status='paid' AND date(COALESCE(paid_at,created))=date(?)").get(d);
  const cashSales = db.prepare("SELECT COALESCE(SUM(total),0) n FROM sales WHERE status='paid' AND payment='cash' AND date(COALESCE(paid_at,created))=date(?)").get(d).n;
  const pend = db.prepare("SELECT COUNT(*) count, COALESCE(SUM(total),0) total FROM sales WHERE status='pending'").get();
  const isOwner = req.session.u.role === "owner";
  const expCash = isOwner ? db.prepare("SELECT COALESCE(SUM(amount),0) n FROM expenses WHERE status='active' AND source='cash' AND date(created)=date(?)").get(d).n : 0;
  const purchasesCash = isOwner ? db.prepare("SELECT COALESCE(SUM(unit_cost),0) n FROM moves WHERE status='active' AND kind='compra' AND source='cash' AND date(created)=date(?)").get(d).n : 0;
  const purchasesTotal = db.prepare("SELECT COALESCE(SUM(unit_cost),0) n FROM moves WHERE status='active' AND kind='compra' AND date(created)=date(?)").get(d).n;
  const debtSum = isOwner ? db.prepare("SELECT COALESCE(SUM(principal_balance + interest_balance),0) n FROM funders WHERE active=1").get().n : 0;
  const lowProducts = db.prepare("SELECT name,stock,minstock FROM products WHERE active=1 AND track=1 AND stock<=minstock").all();
  const lowSupplies = db.prepare("SELECT name,stock,minstock,unit FROM supplies WHERE active=1 AND stock<=minstock").all();
  const eggsUsedToday = db.prepare("SELECT COALESCE(ABS(SUM(m.qty)),0) n FROM moves m JOIN supplies s ON s.id=m.supply_id WHERE s.name='Ovos' AND m.status='active' AND m.kind='consumo_receita' AND date(m.created)=date(?)").get(d).n;
  const stockDrinksTotal = db.prepare("SELECT COALESCE(SUM(stock),0) n FROM products WHERE active=1 AND track=1").get().n;

  res.json({
    ...v, pending_total: pend.total, pending_count: pend.count, expenses_cash: expCash,
    purchases_cash: purchasesCash, purchases_total: purchasesTotal, total_debt: debtSum,
    cash_balance_day: cashSales - expCash - purchasesCash, cash_sales_day: cashSales, eggs_used_today: eggsUsedToday,
    stock_drinks_total: stockDrinksTotal, low: [...lowProducts, ...lowSupplies]
  });
});

app.get("/api/reports/cogs", auth, (req, res) => {
  const days = Math.max(1, Math.min(365, Number(req.query.days) || 30));
  const sinceDate = addDaysIso(maputoDateKey(), -(days - 1));
  const salesSum = db.prepare("SELECT COALESCE(SUM(total),0) revenue, COALESCE(SUM(cogs_amount),0) recipe_cogs FROM sales WHERE status='paid' AND date(COALESCE(paid_at,created))>=date(?)").get(sinceDate);
  const sharedPurchases = db.prepare(`
    SELECT s.id, s.name, s.unit, COALESCE(SUM(m.unit_cost),0) spent
    FROM moves m JOIN supplies s ON s.id=m.supply_id
    WHERE m.status='active' AND m.kind='compra' AND s.shared_pool=1 AND date(m.created)>=date(?)
    GROUP BY s.id
  `).all(sinceDate);
  const totalSharedSpent = sharedPurchases.reduce((a, r) => a + r.spent, 0);
  const purchasesCash = db.prepare("SELECT COALESCE(SUM(unit_cost),0) n FROM moves WHERE status='active' AND kind='compra' AND source='cash' AND date(created)>=date(?)").get(sinceDate).n;
  const purchasesFunder = db.prepare("SELECT COALESCE(SUM(unit_cost),0) n FROM moves WHERE status='active' AND kind='compra' AND source='funder' AND date(created)>=date(?)").get(sinceDate).n;
  const expensesSum = db.prepare("SELECT COALESCE(SUM(amount),0) n FROM expenses WHERE status='active' AND date(created)>=date(?)").get(sinceDate).n;
  const byCategory = db.prepare(`
    SELECT p.category, COALESCE(SUM(i.qty),0) units, COALESCE(SUM(i.total),0) revenue
    FROM items i JOIN sales s ON s.id=i.sale_id JOIN products p ON p.id=i.product_id
    WHERE s.status='paid' AND date(COALESCE(s.paid_at,s.created))>=date(?)
    GROUP BY p.category ORDER BY revenue DESC
  `).all(sinceDate);
  const allocatedCategories = byCategory.map((c) => {
    const share = salesSum.revenue > 0 ? c.revenue / salesSum.revenue : 0;
    const allocatedRecipeCogs = salesSum.recipe_cogs * share;
    return { ...c, share, allocated_recipe_cogs: allocatedRecipeCogs, estimated_margin: c.revenue - allocatedRecipeCogs };
  });
  res.json({
    days, since_date: sinceDate, revenue: salesSum.revenue, recipe_cogs: salesSum.recipe_cogs,
    purchases_cash: purchasesCash, purchases_funder: purchasesFunder,
    shared_purchases_total: totalSharedSpent, expenses_total: expensesSum,
    estimated_net_profit: salesSum.revenue - salesSum.recipe_cogs - expensesSum,
    categories: allocatedCategories
  });
});

app.post("/api/expenses", auth, owner, (req, res) => {
  const b = req.body;
  const amount = Number(b.amount) || 0;
  if (!b.description || amount <= 0) return res.status(400).json({ error: "Descrição e valor obrigatórios" });
  const source = b.source === "funder" ? "funder" : "cash";
  const funder_id = source === "funder" ? Number(b.funder_id) || null : null;
  const interest_rate = source === "funder" ? Math.max(0, Number(b.interest_rate) || 0) : 0;
  const due_date = source === "funder" ? (b.due_date || "").trim() : "";
  const createdAt = normalizeDateInput(b.date || b.created_at) || new Date().toISOString().replace("T", " ").slice(0, 19);
  if (source === "funder" && !funder_id) return res.status(400).json({ error: "Selecione o financiador para despesas fora do caixa." });

  try {
    db.transaction(() => {
      const r = db.prepare("INSERT INTO expenses(description,amount,source,funder_id,interest_rate,category,status,created) VALUES(?,?,?,?,?,?,'active',?)")
        .run(b.description.trim(), amount, source, funder_id, interest_rate, b.category || "Operacional", createdAt);
      if (source === "funder") {
        registerFundingDebt({
          funder_id, amount, rate_percent: interest_rate, due_date, ref_table: "expenses", ref_id: r.lastInsertRowid,
          note: `Despesa: ${b.description.trim()}`, user_name: req.session.u.name, created: createdAt
        });
      }
    })();
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});
app.get("/api/expenses", auth, owner, (req, res) => res.json(db.prepare("SELECT e.*, f.name funder_name FROM expenses e LEFT JOIN funders f ON f.id=e.funder_id ORDER BY e.id DESC LIMIT 100").all()));
app.patch("/api/expenses/:id/date", auth, owner, (req, res) => {
  const dt = normalizeDateInput(req.body.date);
  if (!dt) return res.status(400).json({ error: "Data inválida (use AAAA-MM-DD)." });
  const e = db.prepare("SELECT * FROM expenses WHERE id=?").get(req.params.id);
  if (!e) return res.status(404).json({ error: "Despesa não encontrada." });
  db.prepare("UPDATE expenses SET created=? WHERE id=?").run(dt, e.id);
  res.json({ ok: true });
});
app.post("/api/expenses/:id/void", auth, owner, (req, res) => {
  const e = db.prepare("SELECT * FROM expenses WHERE id=?").get(req.params.id);
  if (!e) return res.status(404).json({ error: "Despesa não encontrada." });
  if (e.status === "voided") return res.status(400).json({ error: "Despesa já anulada." });
  db.transaction(() => {
    db.prepare("UPDATE expenses SET status='voided', voided_at=CURRENT_TIMESTAMP WHERE id=?").run(e.id);
    if (e.source === "funder") voidFundingDebt({ ref_table: "expenses", ref_id: e.id, reason: "Despesa anulada", user_name: req.session.u.name });
  })();
  res.json({ ok: true });
});

app.post("/api/stock", auth, (req, res) => {
  const b = req.body;
  const kind = b.kind || "compra";
  if (!["compra", "perda", "acerto"].includes(kind)) return res.status(400).json({ error: "Tipo de movimento de bebida inválido." });
  const newName = String(b.new_name || "").trim();
  const newPack = (b.new_packaging || "").trim();
  const newPrice = Number(b.new_price) || 0;
  const cat = ["Refresco", "Água", "Sumo"].includes(b.new_category) ? b.new_category : "Refresco";
  const createdAt = normalizeDateInput(b.date) || maputoDateTimeKey();

  try {
    const out = db.transaction(() => {
      let p = null;
      if (b.id === "__new__" || (kind === "compra" && newName)) {
        const fullName = newPack && !newName.includes(newPack) ? `${newName} (${newPack})` : newName;
        if (!fullName) throw new Error("Indique o nome da bebida.");
        p = db.prepare("SELECT * FROM products WHERE lower(name)=lower(?)").get(fullName);
        if (!p) {
          if (newPrice < 1) throw new Error("Indique o preço de venda da nova bebida.");
          const r = db.prepare("INSERT INTO products(name,category,packaging,price,track,stock,minstock,active) VALUES(?,?,?,?,1,0,2,1)")
            .run(fullName, cat, newPack, newPrice);
          p = db.prepare("SELECT * FROM products WHERE id=?").get(r.lastInsertRowid);
        } else {
          db.prepare("UPDATE products SET active=1, track=1 WHERE id=?").run(p.id);
        }
      } else {
        p = db.prepare("SELECT * FROM products WHERE id=?").get(b.id);
      }

      const qty = Number(b.qty);
      if (!p || !Number.isSafeInteger(qty) || qty < 1) throw new Error("Quantidade de bebida inválida.");
      const delta = kind === "perda" ? -qty : qty;
      if (p.stock + delta < 0) throw new Error("Stock não pode ficar negativo");

      const costTotal = kind === "compra" ? Number(b.unit_cost) : 0;
      if (kind === "compra" && (!Number.isFinite(costTotal) || costTotal < 0)) throw new Error("Indique um custo total de compra válido.");
      const source = b.source === "funder" ? "funder" : "cash";
      const funder_id = source === "funder" && kind === "compra" ? Number(b.funder_id) || null : null;
      const interest_rate = source === "funder" && kind === "compra" ? Math.max(0, Number(b.interest_rate) || 0) : 0;
      const due_date = source === "funder" && kind === "compra" ? (b.due_date || "").trim() : "";
      if (source === "funder" && kind === "compra" && !funder_id) throw new Error("Selecione o financiador para compra fora do caixa.");

      const newAvg = kind === "compra" ? calcWeightedAverageFromTotalCost(p.stock, p.avg_cost || p.cost || 0, qty, costTotal) : (p.avg_cost || 0);

      db.prepare("UPDATE products SET track=1, stock=stock+?, avg_cost=? WHERE id=?").run(delta, newAvg, p.id);
      const mv = db.prepare("INSERT INTO moves(product_id,kind,qty,unit_cost,source,funder_id,interest_rate,note,status,user_name,created) VALUES(?,?,?,?,?,?,?,?,'active',?,?)")
        .run(p.id, kind, delta, costTotal, source, funder_id, interest_rate, (b.note || "").trim(), req.session.u.name, createdAt);

      if (source === "funder" && kind === "compra" && costTotal > 0) {
        registerFundingDebt({
          funder_id, amount: costTotal, rate_percent: interest_rate, due_date, ref_table: "moves", ref_id: mv.lastInsertRowid,
          note: `Compra bebida: ${p.name} (${qty}x)`, user_name: req.session.u.name, created: createdAt
        });
      }
      const updated = db.prepare("SELECT stock, avg_cost FROM products WHERE id=?").get(p.id);
      return { ok: true, product_id: p.id, name: p.name, cost_total: costTotal, new_stock: updated.stock, avg_cost: updated.avg_cost };
    })();
    res.json(out);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/supplies", auth, (req, res) => res.json(db.prepare("SELECT * FROM supplies WHERE active=1 ORDER BY name").all()));

app.post("/api/supplies/move", auth, (req, res) => {
  const b = req.body;
  const kind = b.kind || "compra";
  if (!["compra", "uso", "perda"].includes(kind)) return res.status(400).json({ error: "Tipo de movimento de insumo inválido." });
  const newSupName = String(b.new_name || "").trim();
  const createdAt = normalizeDateInput(b.date) || maputoDateTimeKey();

  try {
    const out = db.transaction(() => {
      let s = null;
      if (b.id === "__new__" || (kind === "compra" && newSupName)) {
        if (!newSupName) throw new Error("Indique o nome do insumo.");
        s = db.prepare("SELECT * FROM supplies WHERE lower(name)=lower(?)").get(newSupName);
        if (!s) {
          const r = db.prepare("INSERT INTO supplies(name,unit,stock,minstock,shared_pool,active) VALUES(?,?,0,1,1,1)")
            .run(newSupName, (b.new_unit || "un").trim());
          s = db.prepare("SELECT * FROM supplies WHERE id=?").get(r.lastInsertRowid);
        } else {
          db.prepare("UPDATE supplies SET active=1 WHERE id=?").run(s.id);
        }
      } else {
        s = db.prepare("SELECT * FROM supplies WHERE id=?").get(b.id);
      }

      const qty = Number(b.qty);
      if (!s || !Number.isFinite(qty) || qty <= 0 || qty > 1000000) throw new Error("Quantidade de insumo inválida.");
      const delta = kind === "uso" || kind === "perda" ? -qty : qty;
      if (s.stock + delta < 0) throw new Error("Stock do insumo não pode ficar negativo.");

      const costTotal = kind === "compra" ? Number(b.unit_cost) : 0;
      if (kind === "compra" && (!Number.isFinite(costTotal) || costTotal < 0)) throw new Error("Indique um custo total de compra válido.");
      const source = b.source === "funder" ? "funder" : "cash";
      const funder_id = source === "funder" && kind === "compra" ? Number(b.funder_id) || null : null;
      const interest_rate = source === "funder" && kind === "compra" ? Math.max(0, Number(b.interest_rate) || 0) : 0;
      const due_date = source === "funder" && kind === "compra" ? (b.due_date || "").trim() : "";
      if (source === "funder" && kind === "compra" && !funder_id) throw new Error("Selecione o financiador para compra fora do caixa.");

      const newAvg = kind === "compra" ? calcWeightedAverageFromTotalCost(s.stock, s.avg_cost || 0, qty, costTotal) : (s.avg_cost || 0);

      db.prepare("UPDATE supplies SET stock=stock+?, avg_cost=? WHERE id=?").run(delta, newAvg, s.id);
      const mv = db.prepare("INSERT INTO moves(supply_id,kind,qty,unit_cost,source,funder_id,interest_rate,note,status,user_name,created) VALUES(?,?,?,?,?,?,?,?,'active',?,?)")
        .run(s.id, kind, delta, costTotal, source, funder_id, interest_rate, (b.note || "").trim(), req.session.u.name, createdAt);

      if (source === "funder" && kind === "compra" && costTotal > 0) {
        registerFundingDebt({
          funder_id, amount: costTotal, rate_percent: interest_rate, due_date, ref_table: "moves", ref_id: mv.lastInsertRowid,
          note: `Compra insumo: ${s.name} (${qty} ${s.unit})`, user_name: req.session.u.name, created: createdAt
        });
      }
      const updated = db.prepare("SELECT stock, avg_cost FROM supplies WHERE id=?").get(s.id);
      return { ok: true, id: s.id, name: s.name, cost_total: costTotal, new_stock: updated.stock, avg_cost: updated.avg_cost };
    })();
    res.json(out);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/moves", auth, (req, res) => {
  res.json(db.prepare(`
    SELECT m.*, COALESCE(p.name, s.name) item_name, COALESCE(p.packaging, s.unit) packaging, f.name funder_name
    FROM moves m
    LEFT JOIN products p ON p.id=m.product_id
    LEFT JOIN supplies s ON s.id=m.supply_id
    LEFT JOIN funders f ON f.id=m.funder_id
    ORDER BY m.id DESC LIMIT 200
  `).all());
});

app.patch("/api/moves/:id/date", auth, owner, (req, res) => {
  const dt = normalizeDateInput(req.body.date);
  if (!dt) return res.status(400).json({ error: "Data inválida (use AAAA-MM-DD)." });
  const m = db.prepare("SELECT * FROM moves WHERE id=?").get(req.params.id);
  if (!m) return res.status(404).json({ error: "Movimento não encontrado." });
  db.prepare("UPDATE moves SET created=? WHERE id=?").run(dt, m.id);
  res.json({ ok: true });
});

app.patch("/api/moves/:id", auth, owner, (req, res) => {
  const m = db.prepare("SELECT * FROM moves WHERE id=?").get(req.params.id);
  if (!m) return res.status(404).json({ error: "Movimento não encontrado." });
  if (m.status === "voided") return res.status(400).json({ error: "Movimento já anulado." });
  if (m.kind === "venda" || m.kind === "consumo_receita" || m.kind.startsWith("estorno_")) return res.status(400).json({ error: "Movimentos automáticos não podem ser editados aqui." });
  if (m.kind === "compra") return res.status(409).json({ error: "Compras registadas são imutáveis para proteger o custo médio. Registe um movimento correctivo separado, com observação." });

  const newAbsQty = Number(req.body.qty);
  if (!newAbsQty || newAbsQty <= 0) return res.status(400).json({ error: "Quantidade inválida." });
  const sign = m.qty < 0 ? -1 : 1;
  const newQty = sign * newAbsQty;
  const delta = newQty - m.qty;
  const newCost = m.kind === "compra" ? Number(req.body.unit_cost) || 0 : m.unit_cost;
  const newNote = req.body.note === undefined ? m.note : String(req.body.note).trim();

  try {
    db.transaction(() => {
      if (m.product_id) {
        const p = db.prepare("SELECT stock FROM products WHERE id=?").get(m.product_id);
        if (!p || p.stock + delta < 0) throw new Error("Stock ficaria negativo com este ajuste.");
        db.prepare("UPDATE products SET stock=stock+? WHERE id=?").run(delta, m.product_id);
      } else if (m.supply_id) {
        const s = db.prepare("SELECT stock FROM supplies WHERE id=?").get(m.supply_id);
        if (!s || s.stock + delta < 0) throw new Error("Stock do insumo ficaria negativo com este ajuste.");
        db.prepare("UPDATE supplies SET stock=stock+? WHERE id=?").run(delta, m.supply_id);
      }
      db.prepare("UPDATE moves SET qty=?, unit_cost=?, note=? WHERE id=?").run(newQty, newCost, newNote, m.id);
    })();
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post("/api/moves/:id/void", auth, owner, (req, res) => {
  const m = db.prepare("SELECT * FROM moves WHERE id=?").get(req.params.id);
  if (!m) return res.status(404).json({ error: "Movimento não encontrado." });
  if (m.status === "voided") return res.status(400).json({ error: "Movimento já está anulado." });
  if (m.kind === "venda" || m.kind === "consumo_receita" || m.kind.startsWith("estorno_")) return res.status(400).json({ error: "Use 'Estornar' no Histórico para vendas." });
  if (m.kind === "compra") return res.status(409).json({ error: "Compras registadas não podem ser anuladas directamente porque isso exige recalcular o custo médio histórico. Registe um movimento correctivo separado." });
  const reason = (req.body.reason || "Erro de lançamento").trim();

  try {
    db.transaction(() => {
      if (m.product_id) {
        const p = db.prepare("SELECT stock FROM products WHERE id=?").get(m.product_id);
        if (p && p.stock - m.qty < 0) throw new Error("Não é possível anular: parte deste stock já foi consumida.");
        db.prepare("UPDATE products SET stock=stock-? WHERE id=?").run(m.qty, m.product_id);
      } else if (m.supply_id) {
        const s = db.prepare("SELECT stock FROM supplies WHERE id=?").get(m.supply_id);
        if (s && s.stock - m.qty < 0) throw new Error("Não é possível anular: parte deste insumo já foi usada.");
        db.prepare("UPDATE supplies SET stock=stock-? WHERE id=?").run(m.qty, m.supply_id);
      }
      db.prepare("UPDATE moves SET status='voided', voided_at=CURRENT_TIMESTAMP, void_reason=? WHERE id=?").run(reason, m.id);
      if (m.source === "funder") voidFundingDebt({ ref_table: "moves", ref_id: m.id, reason, user_name: req.session.u.name });
    })();
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/users", auth, owner, (req, res) => res.json(db.prepare("SELECT id,name,username,role,active FROM users").all()));
app.post("/api/users", auth, owner, (req, res) => {
  const b = req.body;
  if (!b.name || !b.username || !b.password || b.password.length < 8) return res.status(400).json({ error: "Preencha os dados; senha mínima de 8 caracteres" });
  try {
    db.prepare("INSERT INTO users(name,username,password,role) VALUES(?,?,?,'staff')").run(b.name, b.username, bcrypt.hashSync(b.password, 12));
    res.json({ ok: true });
  } catch (_) {
    res.status(400).json({ error: "Utilizador já existe" });
  }
});

const PORT = Number(process.env.PORT) || 3000;
const server = app.listen(PORT, () => console.log("Sabores da 2F a correr na porta " + PORT));

function shutdown(signal) {
  console.log(`[DB] A encerrar (${signal}) com checkpoint...`);
  try {
    writeDailyBackup();
    db.pragma("wal_checkpoint(TRUNCATE)");
    db.close();
  } catch (e) {
    console.error("[DB] Erro ao encerrar:", e.message);
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000);
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
