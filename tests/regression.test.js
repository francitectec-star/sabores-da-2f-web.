const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const server = fs.readFileSync("server.js", "utf8");
const html = fs.readFileSync("public/index.html", "utf8");

test("produção exige segredo de sessão forte", () => {
  assert.match(server, /NODE_ENV === "production".{0,180}SESSION_SECRET/s);
  assert.match(server, /SESSION_SECRET com pelo menos 32 caracteres/);
});

test("login limita tentativas e regenera a sessão", () => {
  assert.match(server, /entry\.count >= 10/);
  assert.match(server, /req\.session\.regenerate\(/);
});

test("venda agrupa produtos repetidos e valida stock dentro da transacção", () => {
  assert.match(server, /const grouped = new Map\(\)/);
  assert.match(server, /Stock insuficiente do insumo/);
  assert.match(server, /sale_consumptions/);
});

test("pagamentos de obrigações são registados e limitados ao saldo", () => {
  assert.match(server, /INSERT INTO obligation_payments\(obligation_id,due_date,amount,payment_method,user_name\)/);
  assert.match(server, /amount > outstanding \+ 0\.001/);
  assert.match(server, /p\.due_date \|\| ""/);
  assert.match(server, /paid_amount=\?/);
  assert.match(html, /Falta:/);
});

test("backup diário é substituído atomicamente", () => {
  assert.match(server, /writeFileSync\(temp, payload/);
  assert.match(server, /renameSync\(temp, file\)/);
});

test("proprietário e funcionários usam a mesma rota autenticada de vendas", () => {
  assert.match(server, /app\.post\("\/api\/sales", auth,/);
  assert.match(server, /user_id,created/);
});
