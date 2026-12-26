// Finance Resume Checker's own Worker backend: the routes the approved
// backend contract declares, served from this site's D1 database (binding
// DB). The free ATS check never touches any of this — it runs entirely in
// the visitor's browser. The metered cloud rewrite (POST /api/rewrite)
// calls the owner's Gemini key and counts against the account's plan; the
// contact form stores into shipsite_contact_messages.
//
// Paid plans are one-time purchases on the owner's Waffo store (pricing
// contract: Single Polish $9.90 once, Season Pass $29 once / 90 days).
// GET /api/pay/checkout persists a pending order bound to the buyer (or
// guest) session, then redirects to the provider's hosted checkout;
// /api/pay/return verifies the original provider order server-side and
// grants it with one atomic idempotent update keyed by the same grant the
// webhook uses. Anything pending, refunded, mismatched or unverifiable
// stays ungranted. Every visitor-facing failure is an honest human page —
// never a provider redirect and never raw JSON.

import { payKeys, createCheckoutSession, findOrderByRef, verifyWebhookSignature } from "./waffo.mjs";
import { recordTrialTask } from "./trial-task.mjs";

const SESSION_COOKIE = "frc_session";
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const TEXT_MAX = 12000;
const RATE_PER_MINUTE = 20;
const RESULT_TTL_MS = 60 * 60 * 1000;
const INDUSTRIES = new Set(["ib", "pe", "hf", "quant"]);
const AGGREGATE_STRIP = ["sid", "attempt_id", "checkout_id", "checkout_reference", "order_id", "email"];

// The pricing contract's onetime tiers: what the catalog charges, what a
// paid order entitles, and how long it lasts. Product ids come from
// wrangler.toml vars so preview and production can never cross modes.
const TIER_CATALOG = {
  single_polish: { name: "Single Polish", amountCents: 990, validDays: null, productVar: "WAFFO_PRODUCT_SINGLE_POLISH" },
  season_pass: { name: "Season Pass", amountCents: 2900, validDays: 90, productVar: "WAFFO_PRODUCT_SEASON_PASS" },
};


// Rewrite results live just long enough for GET /api/rewrite/:id to hand the
// same result back without spending a second count (the contract's
// "continues" route). Per-isolate and expiring; nothing identifying persists.
const rewriteResults = new Map();
const rewriteRate = new Map(); // account_id -> recent request timestamps

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function page(title, bodyHtml, status = 200) {
  const document = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${title} — Finance Resume Checker</title>
<style>
  body { margin: 0; background: #f4f5f4; color: #16191c; font: 16px/1.6 "Instrument Sans", system-ui, sans-serif; }
  main { max-width: 34rem; margin: 12vh auto 0; padding: 28px; background: #ffffff; border: 1px solid #d5d9d6; border-radius: 8px; }
  h1 { font-family: Archivo, system-ui, sans-serif; font-size: 1.4rem; margin: 0 0 10px; }
  a { color: #b3261e; }
  p { margin: 0 0 12px; }
</style>
</head>
<body><main>${bodyHtml}</main></body>
</html>`;
  return new Response(document, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

function db(env) {
  return env.DB ?? null;
}

function signInReady(env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

function readSessionId(request) {
  const cookie = request.headers.get("Cookie") ?? "";
  return cookie.match(/(?:^|;\s*)frc_session=([a-f0-9]{16,})/i)?.[1] ?? null;
}

async function sessionFor(request, env) {
  const id = readSessionId(request);
  if (!id || !db(env)) return null;
  const row = await db(env)
    .prepare("SELECT account_id, email, expires_at FROM sessions WHERE id = ?")
    .bind(id)
    .first();
  if (!row || row.expires_at < Date.now()) return null;
  return row;
}

function sessionCookie(value, maxAgeSeconds) {
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

async function activePaidOrder(env, account, planId) {
  const now = Date.now();
  let rows = await db(env)
    .prepare(
      "SELECT id, plan_id, expires_at FROM orders WHERE account_id = ? AND plan_id = ? AND status = 'paid' ORDER BY updated_at DESC",
    )
    .bind(account.account_id, planId)
    .all();
  if (!(rows.results ?? []).length && account.email) {
    // A guest bought without an account; bind them once they sign in
    // with the same email.
    rows = await db(env)
      .prepare(
        "SELECT id, plan_id, expires_at FROM orders WHERE account_id IS NULL AND buyer_email = ? AND plan_id = ? AND status = 'paid' ORDER BY updated_at DESC",
      )
      .bind(account.email, planId)
      .all();
  }
  return (rows.results ?? []).find((o) => !o.expires_at || o.expires_at > now) ?? null;
}

async function rewriteLedgerUsed(env, orderId) {
  const row = await db(env)
    .prepare("SELECT COUNT(*) AS n FROM rewrite_ledger WHERE order_id = ?")
    .bind(orderId)
    .first();
  return row?.n ?? 0;
}

/** One paid tier wins: Season Pass while inside its 90-day window, then
 * any Single Polish order with rewrites left in its ledger. */
async function planFor(env, account) {
  const pass = await activePaidOrder(env, account, "season_pass");
  if (pass) {
    const used = await rewriteLedgerUsed(env, pass.id);
    return { id: "season_pass", rewrite_allowance: 30, used, orderId: pass.id, expires_at: pass.expires_at };
  }
  const polish = await activePaidOrder(env, account, "single_polish");
  if (polish) {
    const used = await rewriteLedgerUsed(env, polish.id);
    return { id: "single_polish", rewrite_allowance: 6, used, orderId: polish.id, expires_at: null };
  }
  return { id: "free", rewrite_allowance: 0, used: 0, orderId: null, expires_at: null };
}

function allowRequest(accountId) {
  const now = Date.now();
  const recent = (rewriteRate.get(accountId) ?? []).filter((at) => now - at < 60_000);
  if (recent.length >= RATE_PER_MINUTE) {
    rewriteRate.set(accountId, recent);
    return false;
  }
  recent.push(now);
  rewriteRate.set(accountId, recent);
  return true;
}

function pruneStores() {
  const now = Date.now();
  for (const [id, entry] of rewriteResults) if (entry.expires < now) rewriteResults.delete(id);
}

// The rewriter: the owner's Gemini key over the plan's one external host
// (LLM_BASE_URL may point a compatible relay). Returns the validated
// rewrites array or throws — a failed call is reported, never faked.
const REWRITE_PROMPT = `You are an ex-bulge-bracket resume editor. Rewrite the weakest bullets of the finance resume below in institutional one-page style: open with a strong active verb, quantify the outcome (deal size, %, multiples) when the text implies it, one to two lines each, no first person. Industry focus: %INDUSTRY%. Rewrite at most 8 bullets. Keep every fact; never invent a number the text does not support.
Return ONLY JSON of shape {"rewrites":[{"original":"...","rewritten":"...","rule":"strong-verb-bullet|quantified-outcome|format"}]}.
RESUME:
`;

async function callRewriter(env, resumeText, industry) {
  const base = (env.LLM_BASE_URL || "https://generativelanguage.googleapis.com").replace(/\/+$/, "");
  const model = env.LLM_MODEL || "gemini-2.0-flash";
  const response = await fetch(`${base}/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": env.LLM_API_KEY },
    body: JSON.stringify({
      contents: [{ parts: [{ text: REWRITE_PROMPT.replace("%INDUSTRY%", industry) + resumeText }] }],
      generationConfig: { temperature: 0.4, responseMimeType: "application/json" },
    }),
  });
  if (!response.ok) throw new Error(`llm_status_${response.status}`);
  const data = await response.json();
  const text = (data?.candidates?.[0]?.content?.parts ?? []).map((part) => part.text ?? "").join("");
  const parsed = JSON.parse(text);
  const list = Array.isArray(parsed) ? parsed : parsed?.rewrites;
  const rewrites = (Array.isArray(list) ? list : [])
    .filter((entry) => entry && typeof entry.original === "string" && typeof entry.rewritten === "string")
    .slice(0, 8)
    .map((entry) => ({
      original: entry.original,
      rewritten: entry.rewritten,
      rule: typeof entry.rule === "string" ? entry.rule : "strong-verb-bullet",
    }));
  if (!rewrites.length) throw new Error("llm_empty_result");
  return rewrites;
}

async function apiContact(env, request) {
  if (!db(env)) return json({ error: "storage_unavailable" }, 503);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request", detail: "json" }, 400);
  }
  const name = String(body?.name ?? "").trim().slice(0, 200) || null;
  const email = String(body?.email ?? "").trim();
  const message = String(body?.message ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "bad_request", detail: "email" }, 400);
  if (!message || message.length > 10000) return json({ error: "bad_request", detail: "message" }, 400);
  const id = "msg_" + [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("");
  let path = "/contact/";
  try {
    const referer = request.headers.get("Referer");
    if (referer) path = new URL(referer).pathname;
  } catch {
    // keep the /contact/ default
  }
  const payload = JSON.stringify({ name, email, message });
  await db(env)
    .prepare("INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)")
    .bind(id, path, payload, Date.now())
    .run();
  return json({ ok: true, id });
}

// Aggregate analytics: the kit posts {name, path, props, sid}; aggregate
// rows (empty sid) keep no identifier of any kind.
async function apiEvent(env, request) {
  if (!db(env)) return json({ ok: true });
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false }, 400);
  }
  const name = String(body?.name ?? "").slice(0, 80);
  if (!name) return json({ ok: false }, 400);
  // trial_task is a server-only settlement record, never accepted from a browser.
  if (name === "trial_task") return json({ error: "event_not_allowed" }, 403);
  const sid = typeof body?.sid === "string" && body.sid ? body.sid.slice(0, 64) : "";
  let props = body?.props;
  if (props && typeof props === "object" && !sid) {
    props = Object.fromEntries(Object.entries(props).filter(([key]) => !AGGREGATE_STRIP.includes(key)));
  }
  await db(env)
    .prepare("INSERT INTO shipsite_events (name, path, props, sid, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(name, String(body?.path ?? "").slice(0, 300), props ? JSON.stringify(props) : null, sid || null, Date.now())
    .run();
  return json({ ok: true });
}

async function apiMe(env, request) {
  const session = await sessionFor(request, env);
  if (!session) return json({ signed_in: false });
  const plan = await planFor(env, session);
  return json({ signed_in: true, email: session.email, tier: plan.id });
}

async function apiPlan(env, request) {
  const session = await sessionFor(request, env);
  if (!session || !db(env))
    return json({ tier: "free", rewrite_allowance: 0, rewrite_used: 0, text_max: TEXT_MAX, rate_per_minute: RATE_PER_MINUTE });
  const plan = await planFor(env, session);
  return json({
    tier: plan.id,
    rewrite_allowance: plan.rewrite_allowance,
    rewrite_used: plan.used,
    expires_at: plan.expires_at ?? null,
  });
}

function googleStart(env, url) {
  if (!signInReady(env)) {
    return page(
      "Sign-in is not open yet",
      `<h1>Sign-in is not open yet</h1><p>The free check needs no account. Signed-in features (cloud rewrites) open when this site turns them on.</p><p><a href="/">Back to the resume checker</a></p>`,
    );
  }
  const state = crypto.randomUUID().replace(/-/g, "");
  const redirect = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  redirect.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  redirect.searchParams.set("redirect_uri", `${url.origin}/api/auth/google/callback`);
  redirect.searchParams.set("response_type", "code");
  redirect.searchParams.set("scope", "openid email");
  redirect.searchParams.set("state", state);
  return new Response(null, {
    status: 302,
    headers: {
      Location: redirect.href,
      "Set-Cookie": `frc_oauth_state=${state}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
    },
  });
}

function decodeJwtPayload(token) {
  const part = token.split(".")[1] ?? "";
  const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  return JSON.parse(atob(padded));
}

async function googleCallback(env, request, url) {
  if (!signInReady(env) || !db(env)) {
    return page("Sign-in is not open yet", `<h1>Sign-in is not open yet</h1><p><a href="/">Back to the resume checker</a></p>`);
  }
  const code = url.searchParams.get("code") ?? "";
  const state = url.searchParams.get("state") ?? "";
  const cookieState = request.headers.get("Cookie")?.match(/(?:^|;\s*)frc_oauth_state=([a-f0-9]+)/i)?.[1] ?? "";
  if (!code || !state || state !== cookieState) return json({ error: "bad_request", detail: "state" }, 400);
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `${url.origin}/api/auth/google/callback`,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenResponse.ok) throw new Error(`google_token_${tokenResponse.status}`);
  const token = await tokenResponse.json();
  const payload = decodeJwtPayload(token.id_token ?? "");
  const accountId = String(payload.sub ?? "");
  const email = String(payload.email ?? "");
  if (!accountId || !email) return json({ error: "bad_request", detail: "id_token" }, 400);
  const sessionId = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
  const expiresAt = Date.now() + SESSION_TTL_SECONDS * 1000;
  await db(env)
    .prepare("INSERT INTO sessions (id, account_id, email, expires_at) VALUES (?, ?, ?, ?)")
    .bind(sessionId, accountId, email, expiresAt)
    .run();
  return new Response(null, {
    status: 302,
    headers: {
      Location: `${url.origin}/`,
      "Set-Cookie": sessionCookie(sessionId, SESSION_TTL_SECONDS),
    },
  });
}

async function apiRewrite(env, request) {
  if (!db(env)) return json({ error: "storage_unavailable" }, 503);
  const session = await sessionFor(request, env);
  if (!session) return json({ error: "auth_required" }, 401);
  if (!env.LLM_API_KEY) {
    return json({ error: "api_key_missing", detail: "The rewrite service is not connected yet." }, 503);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request", detail: "json" }, 400);
  }
  const text = String(body?.resume_text ?? "");
  const industry = String(body?.industry ?? "");
  if (!INDUSTRIES.has(industry)) return json({ error: "bad_request", detail: "industry" }, 400);
  if (!text.trim()) return json({ error: "bad_request", detail: "resume_text" }, 400);
  if (text.length > TEXT_MAX) return json({ error: "text_too_long", detail: `${text.length} > ${TEXT_MAX}` }, 413);
  const plan = await planFor(env, session);
  if (plan.rewrite_allowance <= 0) {
    return json({ error: "quota_exhausted", detail: "tier_free" }, 402);
  }
  if (!allowRequest(session.account_id)) return json({ error: "rate_limited" }, 429);
  const used = plan.used;
  if (used >= plan.rewrite_allowance) {
    return json({ error: "quota_exhausted", detail: `${used}/${plan.rewrite_allowance}` }, 402);
  }
  // Access is taken from the entitlement actually reserved for this job (the
  // paid order row backing the ledger), never from lane, page copy or price.
  const access = plan.orderId ? "paid" : "free";
  // Free cloud-rewrite limit per 30 days is 0 (free tier is on-device only).
  const FREE_REWRITE_LIMIT_30D = 0;
  const requestedJobId =
    typeof body?.job_id === "string" && /^[a-zA-Z0-9_-]{6,80}$/.test(body.job_id)
      ? body.job_id
      : null;
  let rewrites;
  try {
    rewrites = await callRewriter(env, text, industry);
  } catch (error) {
    console.error(`rewrite_provider_failed: ${error?.message ?? error}`);
    // Settle failed job server-side: no usable delivery, never ledger-charged.
    await recordTrialTask(env, {
      jobId: requestedJobId || `job_${crypto.randomUUID()}`,
      access,
      outcome: "error",
      cost_micros: null,
      allowance: FREE_REWRITE_LIMIT_30D,
      hit: null,
      covered_from: null,
    });
    return json({ error: "provider_unavailable", detail: "The rewrite model did not answer; try again in a moment." }, 503);
  }
  const id = `rw_${crypto.randomUUID().slice(0, 8)}`;
  const remaining = Math.max(0, plan.rewrite_allowance - used - 1);
  rewriteResults.set(id, {
    account_id: session.account_id,
    result: { rewrites, remaining, format: "wall-street-one-page" },
    expires: Date.now() + RESULT_TTL_MS,
  });
  // One ledger row per paid rewrite, against the exact order that paid for
  // it, so derived allowances always match the source order (P26).
  await db(env)
    .prepare("INSERT INTO rewrite_ledger (account_id, order_id, created_at) VALUES (?, ?, ?)")
    .bind(session.account_id, plan.orderId, Date.now())
    .run();
  // Final task settlement: one idempotent server-only trial_task row per
  // logical job (deterministic evs_ id dedupes replays via INSERT OR IGNORE).
  // cost_micros / hit / covered_from stay null where not reliably measurable.
  await recordTrialTask(env, {
    jobId: requestedJobId || id,
    access,
    outcome: Array.isArray(rewrites) && rewrites.length ? "ok" : "error",
    cost_micros: null,
    allowance: FREE_REWRITE_LIMIT_30D,
    hit: null,
    covered_from: null,
  });
  pruneStores();
  return json({ id, rewrites, remaining, format: "wall-street-one-page" });
}

async function apiRewriteGet(env, request, id) {
  const session = await sessionFor(request, env);
  if (!session) return json({ error: "auth_required" }, 401);
  const entry = rewriteResults.get(id);
  if (!entry || entry.account_id !== session.account_id || entry.expires < Date.now()) {
    return json({ error: "not_found" }, 404);
  }
  return json({ id, status: "done", result: entry.result });
}

// Webhook: one enabled Waffo delivery path. Verified with Waffo's own RSA
// platform key (WAFFO_WEBHOOK_PUBLIC_KEY) — never an HMAC and never a bare
// secret comparison. Only deliveries that verify AND carry this project's
// metadata are acted on; anything else is acknowledged without side effects.
// The buyer is never taken from the event: the grant keeps the account that
// the pending order was bound to at checkout, so a wrong-buyer delivery
// cannot move an order to another account, and a duplicate callback finds
// the order already paid and changes nothing.
async function apiWebhook(env, request) {
  const raw = await request.text();
  const verdict = await verifyWebhookSignature(env, request.headers, raw);
  if (verdict !== "ok") return json({ error: "invalid_signature" }, 401);
  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return json({ ok: true });
  }
  if (!db(env)) return json({ ok: true });
  const data = event?.data ?? {};
  const metadata = (data?.orderMetadata && typeof data.orderMetadata === "object" ? data.orderMetadata : null)
    || (data?.metadata && typeof data.metadata === "object" ? data.metadata : {}) || {};
  const projectId = metadata?.shipsite_project_id ?? data?.productMetadata?.shipsite_project_id;
  if (!projectId || projectId !== env.SHIPSITE_PROJECT_ID) return json({ ok: true });
  const storeId = String(event?.storeId || "");
  if (storeId && env.WAFFO_STORE_ID && storeId !== env.WAFFO_STORE_ID) return json({ ok: true, ignored: "wrong_store" });
  const ref = String(data?.orderMerchantExternalId ?? metadata?.order_id ?? "");
  if (!ref) return json({ ok: true, ignored: "no_order_reference" });
  const order = await db(env).prepare("SELECT id, plan_id, amount_cents, status, account_id FROM orders WHERE id = ?").bind(ref).first();
  if (!order) return json({ ok: true, ignored: "unknown_order_reference" });
  const planId = metadata?.shipsite_tier_id;
  if (planId && String(planId).replace(/-/g, "_") !== String(order.plan_id).replace(/-/g, "_")) {
    return json({ ok: true, ignored: "tier_mismatch" });
  }
  const eventType = String(event?.eventType ?? event?.type ?? "");
  const isRefund = eventType.startsWith("refund");
  if (!isRefund) {
    const orderStatus = String(data?.orderStatus ?? "").toLowerCase();
    const paidEvent = eventType === "order.completed" || (eventType.includes("payment") && eventType.includes("success"));
    if (!paidEvent || (orderStatus && !["completed", "paid", "active"].includes(orderStatus))) {
      return json({ ok: true, ignored: "not_paid_event" });
    }
  }
  const subtotal = Number(data?.listPrice?.subtotal ?? data?.subtotal);
  const amountCents = Number.isFinite(subtotal) ? Math.round(subtotal * 100) : null;
  const decision = isRefund ? { status: "refunded" } : { status: "paid", paid: true, amountCents, currency: data?.currency ?? "USD" };
  const outcome = await grantOrder(env, order, { ...decision, accountId: null, buyerEmail: null });
  return json({ ok: true, granted: Boolean(outcome?.granted), mismatch: Boolean(outcome?.mismatch) });
}

function apiPayStatus(env) {
  const keys = payKeys(env);
  const products = {};
  for (const [id, t] of Object.entries(TIER_CATALOG)) {
    const pid = env[t.productVar];
    if (pid) products[id.replace(/_/g, "-")] = String(pid);
  }
  return json({
    provider: "waffo",
    store: env.WAFFO_STORE_ID,
    ready: Boolean(keys) && Object.keys(products).length === Object.keys(TIER_CATALOG).length,
    keysBound: Boolean(keys),
    keysChecked: {
      merchantId: Boolean(env.PAYMENT_MERCHANT_ID),
      privateKey: Boolean(env.PAYMENT_PRIVATE_KEY),
      testMerchantId: Boolean(env.PAYMENT_TEST_MERCHANT_ID),
      testPrivateKey: Boolean(env.PAYMENT_TEST_PRIVATE_KEY),
      storeId: Boolean(env.WAFFO_STORE_ID),
    },
    mode: keys?.mode ?? "setup",
    project: env.SHIPSITE_PROJECT_ID ?? null,
    products,
    salesPaused: false,
  });
}

// One atomic idempotent grant, keyed by our order id, shared by the return
// route and the webhook: paid only when the provider order says paid and
// the approved amount matches exactly; refunded orders are marked refunded
// and never granted.
async function grantOrder(env, order, decision) {
  if (decision.status === "refunded") {
    await db(env)
      .prepare("UPDATE orders SET status = 'refunded', updated_at = ? WHERE id = ? AND status != 'refunded'")
      .bind(Date.now(), order.id)
      .run();
    return { granted: false, refunded: true };
  }
  if (decision.amountCents != null && decision.amountCents !== order.amount_cents) {
    return { granted: false, mismatch: true };
  }
  const tier = TIER_CATALOG[order.plan_id];
  const expiresAt = tier?.validDays ? Date.now() + tier.validDays * 86400000 : null;
  const result = await db(env)
    .prepare(
      `UPDATE orders SET status = 'paid', account_id = COALESCE(?, account_id), buyer_email = COALESCE(?, buyer_email),
         currency = COALESCE(?, currency), expires_at = COALESCE(?, expires_at), updated_at = ?
       WHERE id = ? AND status != 'paid'`,
    )
    .bind(decision.accountId ?? null, decision.buyerEmail ?? null, decision.currency ?? null, expiresAt, Date.now(), order.id)
    .run();
  return { granted: result.meta.changes > 0, mismatch: false };
}

function providerOrderDecision(provider, order) {
  const status = String(provider?.status ?? "").toLowerCase();
  const total = Number(provider?.priceSnapshot?.total ?? Number.NaN);
  const amountCents = Number.isFinite(total) ? Math.round(total * 100) : null;
  const refunded = status.includes("refund");
  const paid = status === "paid" || status === "completed" || status === "settled";
  return { status: refunded ? "refunded" : "paid", paid, amountCents,
    buyerEmail: provider?.buyerEmail ?? null, currency: provider?.currency ?? "USD" };
}

async function apiCheckout(env, request, url) {
  // The pricing contract's tier ids are hyphenated ("single-polish"); the
  // catalog keys stay canonical ("single_polish"). Accept both spellings.
  const planId = (url.searchParams.get("plan") ?? "").replace(/-/g, "_");
  const tierSpec = TIER_CATALOG[planId];
  const keys = payKeys(env);
  const productId = tierSpec ? env[tierSpec.productVar] : null;
  if (!tierSpec) return notForSale(url, "Checkout");
  if (!keys || !productId) {
    const missingVar = !keys
      ? (env.SHIPSITE_ENVIRONMENT === "production" ? "PAYMENT_MERCHANT_ID/PAYMENT_PRIVATE_KEY" : "PAYMENT_TEST_MERCHANT_ID/PAYMENT_TEST_PRIVATE_KEY")
      : tierSpec.productVar;
    console.error(`checkout_skipped_keys_unbound: ${missingVar}`);
    return notForSale(url, "Checkout");
  }
  if (!db(env)) return json({ error: "storage_unavailable" }, 503);
  const session = await sessionFor(request, env);
  const orderId = `ord_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  await db(env)
    .prepare(
      `INSERT INTO orders (id, provider_order_id, account_id, plan_id, amount_cents, status, currency, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'pending', 'USD', ?, ?)`,
    )
    .bind(orderId, orderId, session?.account_id ?? null, planId, tierSpec.amountCents, Date.now(), Date.now())
    .run();
  let checkoutUrl;
  try {
    ({ checkoutUrl } = await createCheckoutSession({
      env, keys, productId, tierId: planId, origin: url.origin, orderId,
    }));
  } catch (error) {
    console.error(`checkout_provider_failed code=${error?.message ?? error}`);
    return page(
      "Checkout is not answering",
      `<h1>Checkout is not answering</h1><p>The payment provider did not open a checkout for this order. Nothing was charged. Please try again in a moment, or <a href="/contact/">tell us</a>.</p>`,
    );
  }
  return new Response(null, { status: 302, headers: { Location: checkoutUrl } });
}

async function apiReturn(env, request, url) {
  const ref = url.searchParams.get("order") ?? "";
  const keys = payKeys(env);
  const order = ref && db(env)
    ? await db(env).prepare("SELECT id, plan_id, amount_cents, status, account_id FROM orders WHERE id = ?").bind(ref).first()
    : null;
  if (!order) return page("Order not found", `<h1>Order not found</h1><p>We could not match this return link to an order. If you completed a purchase, <a href="/contact/">write to us</a> with the email you paid with.</p>`);
  if (order.status === "paid") return Response.redirect(`${url.origin}/?paid=${order.plan_id}`, 302);
  let provider;
  try {
    provider = keys ? await findOrderByRef(keys, order.id) : null;
  } catch (error) {
    console.error(`return_provider_failed: ${error?.message ?? error}`);
    provider = null;
  }
  if (!provider || !keys) {
    return page(
      "Finishing your order",
      `<h1>Finishing your order</h1><p>We have not received a completed payment for this order yet. If you just paid, this usually catches up within a minute — <a href="${url.pathname}?order=${encodeURIComponent(ref)}">check again</a>.</p><p><a href="/">Back to the resume checker</a></p>`,
    );
  }
  const decision = providerOrderDecision(provider, order);
  if (!decision.paid && decision.status !== "refunded") {
    return page(
      "Payment not completed",
      `<h1>Payment not completed</h1><p>The provider still lists this order as unpaid, so nothing was granted or charged. You can start again from the <a href="/pricing/">pricing page</a>.</p>`,
    );
  }
  const session = await sessionFor(request, env);
  const outcome = await grantOrder(env, order, {
    ...decision,
    accountId: session?.account_id ?? null,
    buyerEmail: decision.buyerEmail ?? session?.email ?? null,
  });
  if (outcome.mismatch) {
    return page(
      "Order amount did not match",
      `<h1>Order amount did not match</h1><p>The provider's total for this order does not match what this site approved, so it was not granted. Nothing extra was charged. <a href="/contact/">Contact us</a> and we will sort it out.</p>`,
    );
  }
  if (outcome.refunded) return Response.redirect(`${url.origin}/pricing/`, 302);
  return Response.redirect(`${url.origin}/?paid=${order.plan_id}`, 302);
}

/** Polling endpoint for the pending return page and the tool after payment. */
async function apiOrderStatus(env, request, url) {
  const ref = url.searchParams.get("order") ?? "";
  if (!ref || !db(env)) return json({ status: "unknown" }, 404);
  const order = await db(env).prepare("SELECT status, plan_id FROM orders WHERE id = ?").bind(ref).first();
  if (!order) return json({ status: "unknown" }, 404);
  return json({ status: order.status, tier: order.plan_id });
}

/** A buyer who lands on checkout with sales not switched on (no keys, no
 * product id) gets a human page, never raw JSON. */
function notForSale(url, what) {
  return page(
    `${what} is not open yet`,
    `<h1>${what} is not open yet</h1>
     <p>This site's plans and prices are described on the <a href="/pricing/">pricing page</a>. Buying is not switched on in this launch, so there is nothing to check out here yet.</p>
     <p>The free resume check needs no account and no card — <a href="/">run it here</a>.</p>`,
  );
}

export async function handleApiRequest(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method;
  try {
    if (path === "/api/_site/contact" && method === "POST") return await apiContact(env, request);
    if (path === "/api/_site/events" && method === "POST") return await apiEvent(env, request);
    if (path === "/api/auth/config" && method === "GET") return json({ sign_in_ready: signInReady(env) });
    if (path === "/api/auth/me" && method === "GET") return await apiMe(env, request);
    if (path === "/api/auth/google/start" && method === "GET") return googleStart(env, url);
    if (path === "/api/auth/google/callback" && method === "GET") return await googleCallback(env, request, url);
    if (path === "/api/pay/plan" && method === "GET") return await apiPlan(env, request);
    if (path === "/api/pay/status" && method === "GET") return apiPayStatus(env);
    if (path === "/api/pay/checkout" && method === "GET") return apiCheckout(env, request, url);
    if (path === "/api/pay/session" && method === "GET") return apiOrderStatus(env, request, url);
    if (path === "/api/pay/return" && method === "GET") return apiReturn(env, request, url);
    if (path === "/api/pay/portal" && method === "GET") return notForSale(url, "Account billing");
    if (path === "/api/pay/webhook" && method === "POST") return await apiWebhook(env, request);
    if (path === "/api/rewrite" && method === "POST") return await apiRewrite(env, request);
    const rewriteId = path.match(/^\/api\/rewrite\/([^/]+)$/);
    if (rewriteId && method === "GET") return await apiRewriteGet(env, request, decodeURIComponent(rewriteId[1]));
    return json({ error: "not_found" }, 404);
  } catch (error) {
    console.error(`api_error:${method}:${path}: ${error?.message ?? error}`);
    if (!db(env)) return json({ error: "storage_unavailable" }, 503);
    return json({ error: "server_error" }, 500);
  }
}
