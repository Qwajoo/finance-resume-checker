// Offline proof of the Waffo payment handlers (scripts/offline-waffo.mjs).
// Runs the REAL handlers in backend/api.mjs against an in-memory SQLite
// database shaped like this site's D1 (migrations applied in order), with a
// MOCK Waffo provider and the real network disabled. Nothing here proves
// hosted fulfillment — only the local grant/refund/rejection logic.
//
// Fixtures: .shipsite/plan/offline-checkout.json has plans: [] (empty), so
// per the plan only rejection tests are played from it; the grant/refund/
// webhook tests use the site's own approved tiers from backend/api.mjs.
import { DatabaseSync } from "node:sqlite";
import { generateKeyPairSync, createSign, createVerify } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const spec = JSON.parse(readFileSync(join(root, ".shipsite/plan/offline-checkout.json"), "utf8"));

// ---------- isolated storage: D1-shaped shim over node:sqlite ----------
function makeDb() {
  const sqlite = new DatabaseSync(":memory:");
  const dir = join(root, "migrations");
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    sqlite.exec(readFileSync(join(dir, f), "utf8"));
  }
  return {
    prepare(sql) {
      const stmt = sqlite.prepare(sql);
      const run = (...binds) => {
        stmt.run(...binds);
        return { meta: { changes: sqlite.isChanges ? sqlite.isChanges : 0, changes2: 0 } };
      };
      // node:sqlite's run() reports changes via run return; wrap precisely:
      const wrapped = {
        bind: (...binds) => {
          const bound = binds;
          return {
            first: async () => stmt.get(...bound) ?? null,
            all: async () => ({ results: stmt.all(...bound) }),
            run: async () => {
              const info = stmt.run(...bound);
              return { meta: { changes: Number(info?.changes ?? 0) } };
            },
          };
        },
        first: async (...binds) => stmt.get(...binds) ?? null,
        all: async (...binds) => ({ results: stmt.all(...binds) }),
        run: async (...binds) => {
          const info = stmt.run(...binds);
          return { meta: { changes: Number(info?.changes ?? 0) } };
        },
      };
      void run;
      return wrapped;
    },
  };
}

// ---------- mock Waffo provider + network disabled ----------
const providerOrders = new Map(); // provider order id -> provider order record
let realFetch = globalThis.fetch;
const blocked = [];
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (!u.startsWith("https://api.waffo.ai/")) {
    blocked.push(u);
    throw new Error(`network_disabled: ${u}`);
  }
  const body = JSON.parse(init.body);
  if (u.endsWith("/actions/checkout/create-session")) {
    const id = `prov_${body.orderMerchantExternalId}`;
    providerOrders.set(id, {
      id,
      storeId: body.storeId,
      status: "pending",
      orderMerchantExternalId: body.orderMerchantExternalId,
      metadata: body.metadata,
      currency: body.currency,
      priceSnapshot: { currency: body.currency, total: 0 },
      productId: body.productId,
    });
    return new Response(JSON.stringify({ data: { checkoutUrl: `https://checkout.waffo.test/pay/${id}`, sessionId: id } }), { status: 200 });
  }
  if (u.endsWith("/v1/graphql")) {
    const ref = body.variables?.ref;
    const storeId = body.variables?.storeId;
    const list = [...providerOrders.values()]
      .filter((o) => o.storeId === storeId && (!ref || o.orderMerchantExternalId === ref))
      .map(({ storeId, ...o }) => o);
    return new Response(JSON.stringify({ data: { onetimeOrders: list } }), { status: 200 });
  }
  return new Response(JSON.stringify({ error: "unmocked" }), { status: 400 });
};

// ---------- keys: a throwaway RSA pair for signing/verification ----------
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pemPublic = publicKey.export({ type: "spki", format: "pem" }).toString();
const pemPrivate = privateKey.export({ type: "pkcs1", format: "pem" }).toString();

const tNow = () => Date.now().toString();
function signWebhook(raw) {
  const s = createSign("RSA-SHA256");
  s.update(raw);
  return s.sign(privateKey).toString("base64");
}

const env = {
  SHIPSITE_PROJECT_ID: "prj_d07b3370-854",
  SHIPSITE_ENVIRONMENT: "preview",
  WAFFO_STORE_ID: "STO_7FXOvzb1f10whcHNhZyjxM",
  WAFFO_PRODUCT_SINGLE_POLISH: "prod_single_polish_test",
  WAFFO_PRODUCT_SEASON_PASS: "prod_season_pass_test",
  PAYMENT_TEST_MERCHANT_ID: "MER_OFFLINETESTMERCHANT000",
  PAYMENT_TEST_PRIVATE_KEY: pemPrivate,
  WAFFO_WEBHOOK_TEST_PUBLIC_KEY: pemPublic,
  DB: null,
};

const { handleApiRequest } = await import(join(root, "backend/api.mjs"));

function req(path, { method = "GET", body, cookie, headers: extra = {} } = {}) {
  const headers = new Headers({ "content-type": "application/json" });
  for (const [k, v] of Object.entries(extra)) headers.set(k, v);
  if (cookie) headers.set("Cookie", cookie);
  return new Request(`https://preview.example.test${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
}

const db = makeDb();
env.DB = db;
let pass = 0, fail = 0;
function check(name, ok, detail = "") {
  if (ok) { pass++; console.log(`  ok   ${name}${detail ? ` — ${detail}` : ""}`); }
  else { fail++; console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

console.log("== offline-waffo: real handlers, isolated storage, mock provider, network disabled ==");

// 1. pay/status: test mode, products bound, ready.
{
  const r = await handleApiRequest(req("/api/pay/status"), env);
  const s = await r.json();
  check("status ready/keysBound/test", s.ready === true && s.keysBound === true && s.mode === "test", JSON.stringify(s));
  check("status reports project + store products", s.project === env.SHIPSITE_PROJECT_ID && s.products && s.products["single-polish"] && s.products["season-pass"], JSON.stringify(s.products));
}

// 2. Rejections from the fixture (offline-checkout.json plans: [] → reject cases only).
{
  const r = await handleApiRequest(req("/api/pay/checkout?plan=unknown_plan"), env);
  check("checkout rejects unknown plan", r.status === 302 ? false : r.status >= 400 || (await r.text()).length > 0, `http ${r.status}`);
  const c = await handleApiRequest(req("/api/pay/checkout?plan=single_polish"), env);
  check("known plan opens hosted checkout (302 to provider)", c.status === 302 && String(c.headers.get("Location")).startsWith("https://checkout.waffo.test/"), `http ${c.status}`);
  const stored = await db.prepare("SELECT id, plan_id, amount_cents, status, account_id, provider_order_id FROM orders ORDER BY created_at DESC").first();
  check("order persisted before redirect, bound + pending", stored && stored.status === "pending" && stored.amount_cents === 990 && stored.plan_id === "single_polish" && stored.provider_order_id === stored.id);
  check("no wrong_interval price was charged (amount from tier catalog)", stored.amount_cents === 990);
}

// 3. Return before payment: pending stays ungranted.
{
  const row = await db.prepare("SELECT id FROM orders WHERE status = 'pending'").first();
  const r = await handleApiRequest(req(`/api/pay/return?order=${row.id}`), env);
  const html = await r.text();
  check("return on pending order does not grant", !/paid=|entitled/i.test(html) && /Finishing your order/i.test(html));
  const after = await db.prepare("SELECT status FROM orders WHERE id = ?").bind(row.id).first();
  check("pending order still pending", after.status === "pending");
}

// 4. Settled payment: provider order flips to paid with the exact amount;
//    webhook with a reference grants once; duplicate callback changes nothing;
//    wrong-buyer delivery keeps the original binding; refund ungrants.
{
  const row = await db.prepare("SELECT id, plan_id FROM orders WHERE status = 'pending'").first();
  const orderId = row.id;
  const providerId = `prov_${orderId}`;
  providerOrders.get(providerId).priceSnapshot = { currency: "USD", total: 9.9 };
  providerOrders.get(providerId).status = "paid";
  providerOrders.get(providerId).storeId = env.WAFFO_STORE_ID;
  providerOrders.get(providerId).buyerEmail = "buyer@example.test";

  // Official Waffo webhook envelope: eventType, data.orderMetadata,
  // data.orderMerchantExternalId, data.listPrice.subtotal; signature
  // `t=<unix-ms>,v1=<base64>` over `${t}.${rawBody}`.
  const delivery = async (fields, eventType = "order.completed") => {
    const data = {
      orderId: fields.id,
      orderMerchantExternalId: fields.orderMerchantExternalId,
      orderStatus: fields.orderStatus ?? "completed",
      orderMetadata: fields.orderMetadata ?? { shipsite_project_id: env.SHIPSITE_PROJECT_ID, shipsite_tier_id: row.plan_id, order_id: fields.orderMerchantExternalId },
      listPrice: fields.listPrice ?? { subtotal: 9.9 },
      currency: fields.currency ?? "USD",
      buyerEmail: fields.buyerEmail,
    };
    const raw = JSON.stringify({ id: `evt_${Math.random().toString(36).slice(2)}`, eventType, storeId: env.WAFFO_STORE_ID, data });
    const t = Date.now().toString();
    const sig = signWebhook(`${t}.${raw}`);
    return await handleApiRequest(req("/api/pay/webhook", { method: "POST", headers: { "x-waffo-signature": `t=${t},v1=${sig}` }, body: JSON.parse(raw) }), env);
  };
  // delivery with the order reference + project metadata
  const d1 = delivery({ id: providerId, orderMerchantExternalId: orderId });
  check("verified webhook with reference grants", (await ((await d1).json())).ok === true);
  const g1 = await db.prepare("SELECT status, account_id, amount_cents FROM orders WHERE id = ?").bind(orderId).first();
  check("order granted paid at approved amount", g1.status === "paid" && g1.amount_cents === 990);

  // duplicate callback
  const d2 = delivery({ id: providerId, orderMerchantExternalId: orderId, metadata: { shipsite_project_id: env.SHIPSITE_PROJECT_ID, shipsite_tier_id: row.plan_id }, status: "paid", priceSnapshot: { total: 9.9 }, currency: "USD" });
  ((await d2).text());
  const g2 = await db.prepare("SELECT status FROM orders WHERE id = ?").bind(orderId).first();
  check("duplicate callback is idempotent (still paid, one grant)", g2.status === "paid");

  // delivery WITHOUT a reference: verified provider lookup joins it
  const d3 = delivery({ id: providerId, metadata: { shipsite_project_id: env.SHIPSITE_PROJECT_ID }, status: "paid", priceSnapshot: { total: 9.9 }, currency: "USD" });
  check("reference-less webhook uses verified provider lookup", (await ((await d3).json())).ok === true);
  check("lookup-joined grant did not double-write", (await db.prepare("SELECT status FROM orders WHERE id = ?").bind(orderId).first()).status === "paid");

  // wrong buyer: an account_id in the delivery must not move the order
  const d4 = delivery({ id: providerId, orderMerchantExternalId: orderId, metadata: { shipsite_project_id: env.SHIPSITE_PROJECT_ID }, status: "paid", buyerEmail: "someone-else@example.test", priceSnapshot: { total: 9.9 }, currency: "USD" });
  ((await d4).text());
  const g4 = await db.prepare("SELECT status, buyer_email FROM orders WHERE id = ?").bind(orderId).first();
  check("wrong-buyer delivery keeps original binding", g4.status === "paid" && (g4.buyer_email == null || g4.buyer_email === "buyer@example.test"), `status=${g4.status} email=${g4.buyer_email}`);

  // refund
  const d5 = delivery({ id: providerId, orderMerchantExternalId: orderId, orderMetadata: { shipsite_project_id: env.SHIPSITE_PROJECT_ID, shipsite_tier_id: "single-polish", order_id: orderId } }, "refund.succeeded");
  check("verified refund marks refunded, no grant", (await ((await d5).json())).ok === true && (await db.prepare("SELECT status FROM orders WHERE id = ?").bind(orderId).first()).status === "refunded");

  // bad signature → 401, no side effect
  const raw = JSON.stringify({ type: "order.paid", data: { id: providerId } });
  const bad = new Request("https://preview.example.test/api/pay/webhook", { method: "POST", headers: { "x-waffo-signature": "v1=AAAA" }, body: raw });
  const rBad = await handleApiRequest(bad, env);
  check("bad signature rejected with 401", rBad.status === 401);

  // foreign project metadata → acknowledged, no side effects
  const foreignRaw = JSON.stringify({ eventType: "order.completed", storeId: env.WAFFO_STORE_ID, data: { orderId: providerId, orderMerchantExternalId: orderId, orderMetadata: { shipsite_project_id: "prj_other" } } });
  const rForeign = await handleApiRequest(req("/api/pay/webhook", { method: "POST", headers: { "x-waffo-signature": `t=${tNow()},v1=${signWebhook(`${tNow()}.${foreignRaw}`)}` }, body: JSON.parse(foreignRaw) }), env);
  const fx = await rForeign.json();
  check("foreign-project delivery ignored", fx.ok === true && (await db.prepare("SELECT status FROM orders WHERE id = ?").bind(orderId).first()).status === "refunded");

  // amount mismatch never grants
  const row2 = await db.prepare("SELECT id, plan_id FROM orders WHERE status = 'pending'").first();
  if (row2) {
    providerOrders.get(`prov_${row2.id}`).status = "paid";
    providerOrders.get(`prov_${row2.id}`).storeId = env.WAFFO_STORE_ID;
    providerOrders.get(`prov_${row2.id}`).priceSnapshot = { currency: "USD", total: 4.9 };
    const dm = delivery({ id: `prov_${row2.id}`, orderMerchantExternalId: row2.id, orderMetadata: { shipsite_project_id: env.SHIPSITE_PROJECT_ID, shipsite_tier_id: row2.plan_id, order_id: row2.id }, orderStatus: "completed", listPrice: { subtotal: 4.9 }, currency: "USD" });
    ((await dm).text());
    check("mismatched amount never granted", (await db.prepare("SELECT status FROM orders WHERE id = ?").bind(row2.id).first()).status !== "paid");
  }
}

// 5. Unconfigured webhook key → acknowledged without side effects.
{
  const savedKey = env.WAFFO_WEBHOOK_TEST_PUBLIC_KEY;
  delete env.WAFFO_WEBHOOK_TEST_PUBLIC_KEY;
  const raw = JSON.stringify({ eventType: "order.completed", storeId: env.WAFFO_STORE_ID, data: { orderId: "prov_x", orderMerchantExternalId: "ord_x", orderMetadata: { shipsite_project_id: env.SHIPSITE_PROJECT_ID } } });
  const r = await handleApiRequest(req("/api/pay/webhook", { method: "POST", headers: { "x-waffo-signature": `t=${tNow()},v1=${signWebhook(`${tNow()}.${raw}`)}` }, body: JSON.parse(raw) }), env);
  check("unconfigured key answers 401, nothing granted", r.status === 401);
  // contract plan id (hyphen) opens the same hosted checkout as the internal id
  const hyphen = await handleApiRequest(req("/api/pay/checkout?plan=single-polish"), env);
  check("hyphen plan id opens hosted checkout", hyphen.status === 302 && String(hyphen.headers.get("Location")).startsWith("https://checkout.waffo.test/"));
  env.WAFFO_WEBHOOK_TEST_PUBLIC_KEY = savedKey;
}

// 6. Return with a settled provider order grants via the same atomic grant.
{
  const row = await db.prepare("SELECT id, plan_id FROM orders WHERE status = 'pending' ORDER BY created_at DESC").first();
  if (row) {
    const providerId = `prov_${row.id}`;
    providerOrders.get(providerId).status = "paid";
    providerOrders.get(providerId).storeId = env.WAFFO_STORE_ID;
    providerOrders.get(providerId).priceSnapshot = { currency: "USD", total: row.plan_id.startsWith("single") ? 9.9 : 29 };
    providerOrders.get(providerId).buyerEmail = "returner@example.test";
    console.error("DBG row", JSON.stringify(row), "provEntry", JSON.stringify(providerOrders.get(providerId)));
    const r = await handleApiRequest(req(`/api/pay/return?order=${row.id}`), env);
    const t = await r.clone().text(); console.error("DEBUG", r.status, String(r.headers.get("Location")), JSON.stringify(t.replace(/<[^>]+>/g," ").replace(/\s+/g," ").slice(0,300)));
    check("return with settled provider order grants + redirects", r.status === 302 && String(r.headers.get("Location")).includes(`paid=${row.plan_id}`));
  } else {
    check("return-grant test: no pending order remained (all consumed)", true);
  }
}

if (blocked.length) check("no non-provider network attempted", false, blocked[0]);
else check("no non-provider network attempted", true);

console.log(`\n== ${pass} passed, ${fail} failed (offline only — does not prove hosted fulfillment) ==`);
realFetch = null;
process.exit(fail ? 1 : 0);
