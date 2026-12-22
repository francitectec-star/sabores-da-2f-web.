const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const DB = require("better-sqlite3");

async function freePort() {
  return await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

test("integração HTTP/SQLite: vendas, concorrência, estorno, obrigações e restore", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sabores2f-it-"));
  const port = await freePort();
  const child = spawn(process.execPath, ["server.js"], {
    cwd: process.cwd(),
    env: { ...process.env, NODE_ENV: "test", DATA_DIR: dataDir, PORT: String(port), OWNER_PASSWORD: "TesteSeguro123!", OWNER_USERNAME: "admin", SESSION_SECRET: "integration-test-secret-at-least-32-characters" },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let output = "";
  child.stdout.on("data", (b) => { output += b.toString(); });
  child.stderr.on("data", (b) => { output += b.toString(); });
  const base = "http://127.0.0.1:" + port;
  let cookie = "";
  async function request(url, options = {}) {
    const method = options.method || "GET";
    const body = options.body;
    const headers = {};
    if (body !== undefined) headers["content-type"] = "application/json";
    if (options.auth !== false && cookie) headers.cookie = cookie;
    Object.assign(headers, options.headers || {});
    const response = await fetch(base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) cookie = setCookie.split(";")[0];
    const raw = await response.text();
    let data;
    try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
    return { status: response.status, data };
  }
  let db;
  try {
    let ready = false;
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) break;
      try { const r = await fetch(base + "/api/me"); if (r.status === 401) { ready = true; break; } } catch {}
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.equal(ready, true, "Servidor não iniciou. Saída: " + output);
    const login = await request("/api/login", { method: "POST", auth: false, body: { username: "admin", password: "TesteSeguro123!" } });
    assert.equal(login.status, 200, JSON.stringify(login.data));
    db = new DB(path.join(dataDir, "sabores2f.sqlite"));

    const product = await request("/api/products", { method: "POST", body: { name: "Produto teste integração", category: "Refresco", price: 50, stock: 5, track: true } });
    assert.equal(product.status, 200, JSON.stringify(product.data));
    const productId = product.data.id;
    const costProduct = await request("/api/products", { method: "POST", body: { name: "Bebida custo médio integração", category: "Refresco", price: 50, stock: 0, track: true } });
    assert.equal(costProduct.status, 200, JSON.stringify(costProduct.data));
    const firstPurchase = await request("/api/stock", { method: "POST", body: { id: costProduct.data.id, kind: "compra", qty: 2, unit_cost: 100, source: "cash" } });
    assert.equal(firstPurchase.status, 200, JSON.stringify(firstPurchase.data));
    assert.equal(firstPurchase.data.avg_cost, 50);
    const firstPurchaseMoveId = db.prepare("SELECT id FROM moves WHERE product_id=? AND kind='compra' ORDER BY id DESC LIMIT 1").get(costProduct.data.id).id;
    const editPurchase = await request("/api/moves/" + firstPurchaseMoveId, { method: "PATCH", body: { qty: 9, unit_cost: 1 } });
    assert.equal(editPurchase.status, 409);
    const voidPurchase = await request("/api/moves/" + firstPurchaseMoveId + "/void", { method: "POST", body: { reason: "Teste" } });
    assert.equal(voidPurchase.status, 409);
    assert.equal(db.prepare("SELECT stock FROM products WHERE id=?").get(costProduct.data.id).stock, 2);
    assert.equal(db.prepare("SELECT avg_cost FROM products WHERE id=?").get(costProduct.data.id).avg_cost, 50);
    const secondPurchase = await request("/api/stock", { method: "POST", body: { id: costProduct.data.id, kind: "compra", qty: 2, unit_cost: 40, source: "cash" } });
    assert.equal(secondPurchase.status, 200, JSON.stringify(secondPurchase.data));
    assert.equal(secondPurchase.data.avg_cost, 35);
    assert.equal(db.prepare("SELECT SUM(unit_cost) n FROM moves WHERE product_id=? AND kind='compra'").get(costProduct.data.id).n, 140);
    const badProductMove = await request("/api/stock", { method: "POST", body: { id: costProduct.data.id, kind: "inventado", qty: 3, unit_cost: 0, source: "cash" } });
    assert.equal(badProductMove.status, 400);
    assert.equal(db.prepare("SELECT stock FROM products WHERE id=?").get(costProduct.data.id).stock, 4);
    const badSupplyMove = await request("/api/supplies/move", { method: "POST", body: { id: 1, kind: "inventado", qty: 1 } });
    assert.equal(badSupplyMove.status, 400);
    const crossOrigin = await request("/api/stock", { method: "POST", headers: { origin: "https://malicious.example" }, body: { id: costProduct.data.id, kind: "compra", qty: 1, unit_cost: 10 } });
    assert.equal(crossOrigin.status, 403);
    assert.equal(db.prepare("SELECT stock FROM products WHERE id=?").get(costProduct.data.id).stock, 4);
    const grouped = await request("/api/sales", { method: "POST", body: { items: [{ id: productId, qty: 1 }, { id: productId, qty: 2 }], payment: "cash" } });
    assert.equal(grouped.status, 200, JSON.stringify(grouped.data));
    assert.equal(grouped.data.total, 150);
    assert.equal(db.prepare("SELECT qty FROM items WHERE sale_id=? AND product_id=?").get(grouped.data.id, productId).qty, 3);
    assert.equal(db.prepare("SELECT stock FROM products WHERE id=?").get(productId).stock, 2);
    const insufficient = await request("/api/sales", { method: "POST", body: { items: [{ id: productId, qty: 3 }], payment: "cash" } });
    assert.equal(insufficient.status, 400);
    assert.equal(db.prepare("SELECT stock FROM products WHERE id=?").get(productId).stock, 2);

    const supply = await request("/api/supplies/move", { method: "POST", body: { id: "__new__", new_name: "Insumo teste integração", new_unit: "un", kind: "compra", qty: 10, unit_cost: 100 } });
    assert.equal(supply.status, 200, JSON.stringify(supply.data));
    const supplyId = supply.data.id;
    const dish = await request("/api/products", { method: "POST", body: { name: "Prato teste integração", category: "Refeições", price: 100, track: false } });
    assert.equal(dish.status, 200, JSON.stringify(dish.data));
    const dishId = dish.data.id;
    assert.equal((await request("/api/recipes", { method: "POST", body: { product_id: dishId, supply_id: supplyId, qty_per_unit: 2 } })).status, 200);
    const recipeSale = await request("/api/sales", { method: "POST", body: { items: [{ id: dishId, qty: 1 }], payment: "cash" } });
    assert.equal(recipeSale.status, 200, JSON.stringify(recipeSale.data));
    assert.equal(db.prepare("SELECT stock FROM supplies WHERE id=?").get(supplyId).stock, 8);
    assert.equal((await request("/api/recipes", { method: "POST", body: { product_id: dishId, supply_id: supplyId, qty_per_unit: 5 } })).status, 200);
    assert.equal((await request("/api/sales/" + recipeSale.data.id + "/void", { method: "POST", body: { reason: "Teste de integração" } })).status, 200);
    assert.equal(db.prepare("SELECT stock FROM supplies WHERE id=?").get(supplyId).stock, 10);
    const secondRecipeSale = await request("/api/sales", { method: "POST", body: { items: [{ id: dishId, qty: 1 }], payment: "cash" } });
    assert.equal(secondRecipeSale.status, 200, JSON.stringify(secondRecipeSale.data));
    assert.equal(secondRecipeSale.data.cogs_amount, 50);

    const scarce = await request("/api/products", { method: "POST", body: { name: "Stock concorrente integração", category: "Água", price: 30, stock: 1, track: true } });
    assert.equal(scarce.status, 200, JSON.stringify(scarce.data));
    const concurrent = await Promise.all([
      request("/api/sales", { method: "POST", body: { items: [{ id: scarce.data.id, qty: 1 }], payment: "cash" } }),
      request("/api/sales", { method: "POST", body: { items: [{ id: scarce.data.id, qty: 1 }], payment: "cash" } })
    ]);
    assert.equal(concurrent.filter((r) => r.status === 200).length, 1, JSON.stringify(concurrent));
    assert.equal(concurrent.filter((r) => r.status === 400).length, 1, JSON.stringify(concurrent));
    assert.equal(db.prepare("SELECT stock FROM products WHERE id=?").get(scarce.data.id).stock, 0);

    const obligation = await request("/api/obligations", { method: "POST", body: { title: "Obrigação integração", category: "Outros", amount: 1000, frequency: "once", due_date: "2027-01-15", source: "cash" } });
    assert.equal(obligation.status, 200, JSON.stringify(obligation.data));
    const partial = await request("/api/obligations/" + obligation.data.id + "/pay", { method: "POST", body: { amount: 400, payment_method: "cash" } });
    assert.equal(partial.status, 200, JSON.stringify(partial.data));
    assert.equal(partial.data.outstanding, 600);
    const overpay = await request("/api/obligations/" + obligation.data.id + "/pay", { method: "POST", body: { amount: 601, payment_method: "cash" } });
    assert.equal(overpay.status, 400);
    const finalPay = await request("/api/obligations/" + obligation.data.id + "/pay", { method: "POST", body: { amount: 600, payment_method: "mpesa" } });
    assert.equal(finalPay.status, 200, JSON.stringify(finalPay.data));
    assert.equal(finalPay.data.fully_paid, true);
    assert.equal(db.prepare("SELECT SUM(amount) n FROM obligation_payments WHERE obligation_id=?").get(obligation.data.id).n, 1000);

    const funder = await request("/api/funders", { method: "POST", body: { name: "Financiador teste integração", kind: "pessoa", phone: "", default_rate: 10 } });
    assert.equal(funder.status, 200, JSON.stringify(funder.data));
    const loan = await request("/api/funders/loan", { method: "POST", body: { funder_id: funder.data.id, amount: 1000, rate_percent: 10, date: "2026-12-22", due_date: "2027-01-22", note: "Empréstimo de teste" } });
    assert.equal(loan.status, 200, JSON.stringify(loan.data));
    let debt = await request("/api/funders");
    let fundingEntry = debt.data.entries.find((e) => e.funder_id === funder.data.id && e.entry_type === "funding");
    assert.ok(fundingEntry);
    assert.equal(Number(debt.data.funders.find((f) => f.id === funder.data.id).principal_balance), 1000);
    assert.equal(Number(debt.data.funders.find((f) => f.id === funder.data.id).interest_balance), 100);
    const editLoan = await request("/api/funders/entries/" + fundingEntry.id, { method: "PATCH", body: { date: "2026-12-23", amount: 1500, rate_percent: 12, due_date: "2027-02-22", note: "Empréstimo corrigido" } });
    assert.equal(editLoan.status, 200, JSON.stringify(editLoan.data));
    debt = await request("/api/funders");
    fundingEntry = debt.data.entries.find((e) => e.id === fundingEntry.id);
    assert.equal(Number(fundingEntry.principal_delta), 1500);
    assert.equal(Number(fundingEntry.interest_delta), 0);
    const interestEntry = debt.data.entries.find((e) => e.funder_id === funder.data.id && e.entry_type === "interest" && e.ref_table === "loan");
    assert.ok(interestEntry);
    assert.equal(Number(interestEntry.interest_delta), 180);
    assert.equal(fundingEntry.due_date, "2027-02-22");
    assert.equal(fundingEntry.note, "Empréstimo corrigido");
    assert.equal(Number(debt.data.funders.find((f) => f.id === funder.data.id).principal_balance), 1500);
    assert.equal(Number(debt.data.funders.find((f) => f.id === funder.data.id).interest_balance), 180);
    const deleteLoan = await request("/api/funders/entries/" + fundingEntry.id, { method: "DELETE" });
    assert.equal(deleteLoan.status, 200, JSON.stringify(deleteLoan.data));
    debt = await request("/api/funders");
    assert.equal(debt.data.entries.some((e) => e.id === fundingEntry.id), false);
    assert.equal(Number(debt.data.funders.find((f) => f.id === funder.data.id).principal_balance), 0);
    assert.equal(Number(debt.data.funders.find((f) => f.id === funder.data.id).interest_balance), 0);

    const report = await request("/api/reports/cogs?days=30");
    assert.equal(report.status, 200, JSON.stringify(report.data));
    assert.equal(report.data.revenue, 280);
    assert.equal(report.data.recipe_cogs, 50);
    assert.equal(report.data.shared_purchases_total, 100);
    assert.equal(report.data.expenses_total, 1000);
    assert.equal(report.data.estimated_net_profit, -770);

    const backup = await request("/api/backup");
    assert.equal(backup.status, 200);
    assert.ok(Array.isArray(backup.data.sale_consumptions));
    assert.ok(Array.isArray(backup.data.obligation_payments));
    const invalidRestore = await request("/api/restore", { method: "POST", body: { products: [{ id: 1 }], sales: [] } });
    assert.equal(invalidRestore.status, 400);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM products").get().n > 0, true);
    const restoreCurrent = await request("/api/restore", { method: "POST", body: backup.data });
    assert.equal(restoreCurrent.status, 200, JSON.stringify(restoreCurrent.data));
    const legacy = { products: [{ id: 91001, name: "Produto backup antigo", category: "Água", packaging: "", price: 25, stock: 4, track: 1 }], sales: [] };
    const restoreLegacy = await request("/api/restore", { method: "POST", body: legacy });
    assert.equal(restoreLegacy.status, 200, JSON.stringify(restoreLegacy.data));
    assert.equal(db.prepare("SELECT name FROM products WHERE id=91001").get().name, "Produto backup antigo");
    assert.equal(db.prepare("SELECT COUNT(*) n FROM users WHERE username='admin'").get().n, 1);
    const me = await request("/api/me");
    assert.equal(me.status, 200, JSON.stringify(me.data));
  } finally {
    if (db) db.close();
    if (child.exitCode === null) {
      child.kill("SIGTERM");
      await new Promise((resolve) => { const timeout = setTimeout(resolve, 3000); child.once("exit", () => { clearTimeout(timeout); resolve(); }); });
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
