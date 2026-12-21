require("dotenv").config();
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const bcrypt = require("bcryptjs");
const DB = require("better-sqlite3");
const path = require("path");

const app = express();
const db = new DB("sabores2f.sqlite");
db.pragma("journal_mode=WAL");

// Tabelas base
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
  price INTEGER,
  cost INTEGER DEFAULT 0,
  active INTEGER DEFAULT 1,
  track INTEGER DEFAULT 0,
  stock INTEGER DEFAULT 0,
  minstock INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sales(
  id INTEGER PRIMARY KEY,
  total INTEGER,
  payment TEXT,
  status TEXT DEFAULT 'paid',
  customer_name TEXT,
  customer_phone TEXT,
  note TEXT,
  paid_at TEXT,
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
  category TEXT,
  created TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS moves(
  id INTEGER PRIMARY KEY,
  product_id INTEGER,
  kind TEXT,
  qty INTEGER,
  unit_cost INTEGER DEFAULT 0,
  source TEXT DEFAULT 'cash',
  note TEXT,
  created TEXT DEFAULT CURRENT_TIMESTAMP
);
`);

// Migrações seguras caso já exista um sabores2f.sqlite antigo
const safeAlter = (sql) => {
  try { db.exec(sql); } catch (_) {}
};
safeAlter("ALTER TABLE products ADD COLUMN cost INTEGER DEFAULT 0");
safeAlter("ALTER TABLE sales ADD COLUMN status TEXT DEFAULT 'paid'");
safeAlter("ALTER TABLE sales ADD COLUMN customer_name TEXT");
safeAlter("ALTER TABLE sales ADD COLUMN customer_phone TEXT");
safeAlter("ALTER TABLE sales ADD COLUMN note TEXT");
safeAlter("ALTER TABLE sales ADD COLUMN paid_at TEXT");
safeAlter("ALTER TABLE moves ADD COLUMN unit_cost INTEGER DEFAULT 0");
safeAlter("ALTER TABLE moves ADD COLUMN source TEXT DEFAULT 'cash'");

// Menu oficial Sabores da 2ªF
const menu = [
  ["Hambúrguer Simples", "Hambúrgueres", 100],
  ["Hambúrguer com Queijo", "Hambúrgueres", 130],
  ["Hambúrguer Completo", "Hambúrgueres", 160],
  ["Completo com Batata", "Hambúrgueres", 200],
  ["Hambúrguer Duplo com Batata", "Hambúrgueres", 250],
  ["Hambúrguer da Casa (Especial)", "Hambúrgueres", 280],
  ["Tosta de Queijo", "Tostas", 60],
  ["Tosta de Fiambre (Palone)", "Tostas", 65],
  ["Tosta de Queijo e Fiambre", "Tostas", 70],
  ["Tosta de Rachel e Queijo", "Tostas", 80],
  ["Tosta Completa", "Tostas", 100],
  ["Tosta Completa com Batata", "Tostas", 130],
  ["Prego Tradicional", "Prego no Pão", 200],
  ["Prego com Batata", "Prego no Pão", 250],
  ["Prego Especial", "Prego no Pão", 280],
  ["Sandes Simples", "Sandes", 50],
  ["Sandes com Queijo", "Sandes", 70],
  ["Sandes Completa", "Sandes", 85],
  ["Sandes Especial", "Sandes", 90],
  ["Batata Frita Pequena", "Batata Frita", 75],
  ["Batata Frita Grande", "Batata Frita", 100],
  ["Asinhas 4 unidades com Batata", "Asinhas de Frango", 150],
  ["Asinhas 6 unidades com Batata", "Asinhas de Frango", 180],
  ["Asinhas 10 unidades com Batata e Refresco", "Asinhas de Frango", 250],
  ["Feijoada com Arroz", "Refeições", 180],
  ["Lasanha", "Refeições", 500],
  ["Guisado de Vaca com Arroz", "Refeições", 200],
  ["Dose de Frango com Batata e Salada", "Refeições", 200],
  ["Carne de Porco com Batata e Salada", "Refeições", 250],
  ["Sopa de Feijão", "Sopas", 50],
  ["Sopa de Legumes", "Sopas", 50],
  ["Refresco Pequeno", "Bebidas", 25],
  ["Refresco em Lata (330 ml)", "Bebidas", 60],
  ["Sumo Cappy (350 ml)", "Bebidas", 35],
  ["Sumo Cappy em Lata", "Bebidas", 80],
  ["Sumo Compal (500 ml)", "Bebidas", 60],
  ["Água (500 ml)", "Bebidas", 25],
  ["Água (1,5 L)", "Bebidas", 50],
  ["2 L de Refresco", "Bebidas", 120],
  ["Sumo Compal 1 L", "Bebidas", 120]
];

if (!db.prepare("SELECT COUNT(*) n FROM products").get().n) {
  const ins = db.prepare("INSERT INTO products(name,category,price) VALUES(?,?,?)");
  db.transaction(() => menu.forEach((x) => ins.run(...x)))();
}

if (!db.prepare("SELECT COUNT(*) n FROM users").get().n) {
  db.prepare("INSERT INTO users(name,username,password,role) VALUES(?,?,?,'owner')").run(
    process.env.OWNER_NAME || "Proprietário",
    process.env.OWNER_USERNAME || "admin",
    bcrypt.hashSync(process.env.OWNER_PASSWORD || "MudeEstaSenha123!", 12)
  );
}

app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json());
app.use(
  session({
    secret: process.env.SESSION_SECRET || "change-me-in-env",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: "auto",
      maxAge: 28800000
    }
  })
);
app.use(express.static(path.join(__dirname, "public")));

const auth = (req, res, next) =>
  req.session.u ? next() : res.status(401).json({ error: "Inicie sessão." });
const owner = (req, res, next) =>
  req.session.u.role === "owner"
    ? next()
    : res.status(403).json({ error: "Acesso reservado ao proprietário." });

// Autenticação
app.post("/api/login", (req, res) => {
  const u = db
    .prepare("SELECT * FROM users WHERE username=? AND active=1")
    .get(req.body.username);
  if (!u || !bcrypt.compareSync(req.body.password || "", u.password)) {
    return res.status(401).json({ error: "Credenciais inválidas." });
  }
  req.session.u = { id: u.id, name: u.name, role: u.role };
  res.json(req.session.u);
});
app.post("/api/logout", (req, res) => req.session.destroy(() => res.json({ ok: true })));
app.get("/api/me", auth, (req, res) => res.json(req.session.u));

// Produtos
app.get("/api/products", auth, (req, res) => {
  res.json(db.prepare("SELECT * FROM products WHERE active=1 ORDER BY category,name").all());
});
app.patch("/api/products/:id", auth, owner, (req, res) => {
  const p = db.prepare("SELECT * FROM products WHERE id=?").get(req.params.id);
  if (!p) return res.status(404).json({ error: "Produto não encontrado" });
  const b = req.body;
  db.prepare("UPDATE products SET price=?,track=?,stock=?,minstock=? WHERE id=?").run(
    b.price ?? p.price,
    b.track === undefined ? p.track : b.track ? 1 : 0,
    b.stock ?? p.stock,
    b.minstock ?? p.minstock,
    p.id
  );
  res.json({ ok: true });
});

// Vendas (Pago na Hora ou Fiado / Pagar Depois)
app.post("/api/sales", auth, (req, res) => {
  const a = req.body.items || [];
  const mode = req.body.mode === "credit" ? "credit" : "paid";
  const pay = mode === "credit" ? "credit" : req.body.payment || "cash";
  const status = mode === "credit" ? "pending" : "paid";
  const customer_name = (req.body.customer_name || "").trim();
  const customer_phone = (req.body.customer_phone || "").trim();
  const note = (req.body.note || "").trim();

  if (!a.length) return res.status(400).json({ error: "Venda vazia" });
  if (mode === "credit" && !customer_name) {
    return res.status(400).json({ error: "Indique o nome do cliente para pedidos em Fiado." });
  }

  const lines = [];
  for (const x of a) {
    const p = db.prepare("SELECT * FROM products WHERE id=? AND active=1").get(x.id);
    const qty = Number(x.qty);
    if (!p || !Number.isInteger(qty) || qty < 1) {
      return res.status(400).json({ error: "Produto ou quantidade inválida" });
    }
    if (p.track && p.stock < qty) {
      return res.status(400).json({ error: "Stock insuficiente: " + p.name });
    }
    lines.push({ p, qty, total: p.price * qty });
  }

  const total = lines.reduce((v, x) => v + x.total, 0);
  const id = db.transaction(() => {
    const paidAt = status === "paid" ? new Date().toISOString() : null;
    const z = db
      .prepare(
        "INSERT INTO sales(total,payment,status,customer_name,customer_phone,note,paid_at,user_id) VALUES(?,?,?,?,?,?,?,?)"
      )
      .run(total, pay, status, customer_name || null, customer_phone || null, note || null, paidAt, req.session.u.id);

    for (const x of lines) {
      db.prepare(
        "INSERT INTO items(sale_id,product_id,name,qty,price,total) VALUES(?,?,?,?,?,?)"
      ).run(z.lastInsertRowid, x.p.id, x.p.name, x.qty, x.p.price, x.total);

      if (x.p.track) {
        db.prepare("UPDATE products SET stock=stock-? WHERE id=?").run(x.qty, x.p.id);
        db.prepare("INSERT INTO moves(product_id,kind,qty,note) VALUES(?,?,?,?)").run(
          x.p.id,
          "venda",
          -x.qty,
          "Venda #" + z.lastInsertRowid
        );
      }
    }
    return z.lastInsertRowid;
  })();

  res.json({ id, total, status });
});

app.get("/api/sales", auth, (req, res) => {
  const statusFilter = req.query.status;
  if (statusFilter === "pending" || statusFilter === "paid") {
    return res.json(
      db
        .prepare(
          "SELECT sales.*,users.name operator FROM sales JOIN users ON users.id=sales.user_id WHERE sales.status=? ORDER BY sales.id DESC LIMIT 200"
        )
        .all(statusFilter)
    );
  }
  res.json(
    db
      .prepare(
        "SELECT sales.*,users.name operator FROM sales JOIN users ON users.id=sales.user_id ORDER BY sales.id DESC LIMIT 200"
      )
      .all()
  );
});

app.get("/api/sales/:id/items", auth, (req, res) => {
  res.json(db.prepare("SELECT * FROM items WHERE sale_id=?").all(req.params.id));
});

app.post("/api/sales/:id/settle", auth, (req, res) => {
  const s = db.prepare("SELECT * FROM sales WHERE id=?").get(req.params.id);
  if (!s) return res.status(404).json({ error: "Pedido não encontrado." });
  if (s.status !== "pending") return res.status(400).json({ error: "Este pedido já está pago." });

  const allowed = ["cash", "mpesa", "emola", "card", "other"];
  const pay = allowed.includes(req.body.payment) ? req.body.payment : "cash";
  db.prepare(
    "UPDATE sales SET status='paid', payment=?, paid_at=CURRENT_TIMESTAMP WHERE id=?"
  ).run(pay, s.id);
  res.json({ ok: true });
});

// Painel & Lucros
app.get("/api/dashboard", auth, (req, res) => {
  const d = new Date().toISOString().slice(0, 10);
  const v = db
    .prepare(
      "SELECT COUNT(*) n, COALESCE(SUM(total),0) total FROM sales WHERE status='paid' AND date(COALESCE(paid_at,created))=date(?)"
    )
    .get(d);
  const pend = db
    .prepare(
      "SELECT COUNT(*) count, COALESCE(SUM(total),0) total FROM sales WHERE status='pending'"
    )
    .get();

  const isOwner = req.session.u.role === "owner";
  const exp = isOwner
    ? db
        .prepare(
          "SELECT COALESCE(SUM(amount),0) n FROM expenses WHERE source='cash' AND date(created)=date(?)"
        )
        .get(d).n
    : 0;
  const purchases_cash = isOwner
    ? db
        .prepare(
          "SELECT COALESCE(SUM(unit_cost),0) n FROM moves WHERE kind='compra' AND source='cash' AND date(created)=date(?)"
        )
        .get(d).n
    : 0;
  const low = isOwner
    ? db
        .prepare(
          "SELECT name,stock,minstock FROM products WHERE track=1 AND stock<=minstock"
        )
        .all()
    : [];

  res.json({
    ...v,
    pending_total: pend.total,
    pending_count: pend.count,
    expenses: exp,
    purchases_cash,
    profit: v.total - exp - purchases_cash,
    low
  });
});

// Despesas
app.post("/api/expenses", auth, owner, (req, res) => {
  const b = req.body;
  if (!b.description || Number(b.amount) <= 0) {
    return res.status(400).json({ error: "Descrição e valor obrigatórios" });
  }
  db.prepare(
    "INSERT INTO expenses(description,amount,source,category) VALUES(?,?,?,?)"
  ).run(b.description, Number(b.amount), b.source || "cash", b.category || "Operacional");
  res.json({ ok: true });
});
app.get("/api/expenses", auth, owner, (req, res) => {
  res.json(db.prepare("SELECT * FROM expenses ORDER BY id DESC LIMIT 100").all());
});

// Compras & Stock
app.post("/api/stock", auth, owner, (req, res) => {
  const b = req.body;
  const p = db.prepare("SELECT * FROM products WHERE id=?").get(b.id);
  const qty = Number(b.qty);
  if (!p || !Number.isInteger(qty) || qty < 1) {
    return res.status(400).json({ error: "Dados inválidos" });
  }
  const delta = b.kind === "perda" ? -qty : qty;
  if (p.stock + delta < 0) {
    return res.status(400).json({ error: "Stock não pode ficar negativo" });
  }
  const costTotal = b.kind === "compra" ? Number(b.unit_cost) || 0 : 0;
  const source = b.source === "owner" ? "owner" : "cash";

  db.prepare("UPDATE products SET track=1,stock=stock+? WHERE id=?").run(delta, p.id);
  db.prepare(
    "INSERT INTO moves(product_id,kind,qty,unit_cost,source,note) VALUES(?,?,?,?,?,?)"
  ).run(p.id, b.kind, delta, costTotal, source, b.note || "");
  res.json({ ok: true });
});

// Utilizadores
app.get("/api/users", auth, owner, (req, res) => {
  res.json(db.prepare("SELECT id,name,username,role,active FROM users").all());
});
app.post("/api/users", auth, owner, (req, res) => {
  const b = req.body;
  if (!b.name || !b.username || !b.password || b.password.length < 8) {
    return res
      .status(400)
      .json({ error: "Preencha os dados; senha mínima de 8 caracteres" });
  }
  try {
    db.prepare(
      "INSERT INTO users(name,username,password,role) VALUES(?,?,?,'staff')"
    ).run(b.name, b.username, bcrypt.hashSync(b.password, 12));
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: "Utilizador já existe" });
  }
});

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, () => console.log("Sabores da 2F a correr na porta " + PORT));
