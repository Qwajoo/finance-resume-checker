// Finance Resume Checker's own Worker backend: the routes the approved
// backend contract declares, served from this site's D1 database (binding
// DB). The free ATS check never touches any of this — it runs entirely in
// the visitor's browser. The metered cloud rewrite (POST /api/rewrite)
// calls the owner's Gemini key and counts against the account's plan; the
// contact form stores into shipsite_contact_messages.
//
// Sales are paused for this launch (publicSalesAllowed is false in
// lib/site-config.json): no payment products, prices or webhook exist, so
// the checkout, return and portal routes answer with honest human pages —
// never a provider redirect and never raw JSON a visitor would have to read.

const SESSION_COOKIE = "frc_session";
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const TEXT_MAX = 12000;
const RATE_PER_MINUTE = 20;
const RESULT_TTL_MS = 60 * 60 * 1000;
const INDUSTRIES = new Set(["ib", "pe", "hf", "quant"]);
const AGGREGATE_STRIP = ["sid", "attempt_id", "checkout_id", "checkout_reference", "order_id", "email"];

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

async function planFor(env, accountId) {
  const order = await db(env)
    .prepare("SELECT plan_id FROM orders WHERE account_id = ? AND status = 'paid' ORDER BY updated_at DESC LIMIT 1")
    .bind(accountId)
    .first();
  const row = await db(env)
    .prepare("SELECT id, rewrite_allowance FROM plans WHERE id = ? AND active = 1")
    .bind(order?.plan_id ?? "free")
    .first();
  return row ?? { id: "free", rewrite_allowance: 0 };
}

async function usedThisPeriod(env, accountId) {
  const period = new Date().toISOString().slice(0, 7);
  const row = await db(env)
    .prepare("SELECT rewrite_count FROM usage WHERE account_id = ? AND period = ?")
    .bind(accountId, period)
    .first();
  return row?.rewrite_count ?? 0;
}

async function countUsage(env, accountId) {
  const period = new Date().toISOString().slice(0, 7);
  await db(env)
    .prepare(
      `INSERT INTO usage (account_id, period, rewrite_count) VALUES (?, ?, 1)
       ON CONFLICT (account_id, period) DO UPDATE SET rewrite_count = rewrite_count + 1`,
    )
    .bind(accountId, period)
    .run();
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
  const plan = await planFor(env, session.account_id);
  return json({ signed_in: true, email: session.email, tier: plan.id });
}

async function apiPlan(env, request) {
  const session = await sessionFor(request, env);
  if (!session || !db(env)) return json({ tier: "free", rewrite_allowance: 0, rewrite_used: 0 });
  const plan = await planFor(env, session.account_id);
  return json({
    tier: plan.id,
    rewrite_allowance: plan.rewrite_allowance,
    rewrite_used: await usedThisPeriod(env, session.account_id),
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
  const plan = await planFor(env, session.account_id);
  if (plan.rewrite_allowance <= 0) {
    return json({ error: "quota_exhausted", detail: "tier_free" }, 402);
  }
  if (!allowRequest(session.account_id)) return json({ error: "rate_limited" }, 429);
  const used = await usedThisPeriod(env, session.account_id);
  if (used >= plan.rewrite_allowance) {
    return json({ error: "quota_exhausted", detail: `${used}/${plan.rewrite_allowance}` }, 402);
  }
  let rewrites;
  try {
    rewrites = await callRewriter(env, text, industry);
  } catch (error) {
    console.error(`rewrite_provider_failed: ${error?.message ?? error}`);
    return json({ error: "provider_unavailable", detail: "The rewrite model did not answer; try again in a moment." }, 503);
  }
  const id = `rw_${crypto.randomUUID().slice(0, 8)}`;
  const remaining = Math.max(0, plan.rewrite_allowance - used - 1);
  rewriteResults.set(id, {
    account_id: session.account_id,
    result: { rewrites, remaining, format: "wall-street-one-page" },
    expires: Date.now() + RESULT_TTL_MS,
  });
  await countUsage(env, session.account_id);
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

// Webhook: sales are paused, so no provider webhook is registered and this
// normally stays silent. When keys exist it verifies the HMAC signature over
// the raw body; anything that does not match this project is acknowledged
// without side effects.
async function apiWebhook(env, request) {
  const secret = env.PAYMENT_WEBHOOK_SECRET ?? env.PAYMENT_TEST_PRIVATE_KEY;
  if (!secret) return json({ error: "payment_not_configured" }, 503);
  const raw = await request.text();
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw));
  const expected = [...new Uint8Array(mac)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const header = (request.headers.get("X-Signature") ?? "").replace(/^sha256=/, "").toLowerCase();
  if (header !== expected) return json({ error: "invalid_signature" }, 401);
  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return json({ ok: true });
  }
  const projectId = event?.data?.metadata?.shipsite_project_id ?? event?.metadata?.shipsite_project_id;
  if (!db(env) || projectId !== env.SHIPSITE_PROJECT_ID) return json({ ok: true });
  const providerOrder = event?.data?.id ?? event?.id;
  const planId = event?.data?.metadata?.shipsite_tier_id ?? event?.metadata?.shipsite_tier_id;
  const amount = Number(event?.data?.amount ?? event?.amount ?? 0);
  const status = String(event?.type ?? "").includes("refund") ? "refunded" : "paid";
  if (!providerOrder || !planId) return json({ ok: true });
  const existing = await db(env).prepare("SELECT id, status FROM orders WHERE provider_order_id = ?").bind(String(providerOrder)).first();
  const rowId = existing?.id ?? `ord_${crypto.randomUUID().slice(0, 12)}`;
  await db(env)
    .prepare(
      `INSERT INTO orders (id, provider_order_id, account_id, plan_id, amount_cents, status, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`,
    )
    .bind(rowId, String(providerOrder), String(event?.data?.account_id ?? event?.account_id ?? "unknown"), String(planId), Math.round(amount), status, Date.now())
    .run();
  return json({ ok: true });
}

function apiPayStatus(env) {
  const key = env.PAYMENT_MERCHANT_ID ?? env.PAYMENT_TEST_MERCHANT_ID;
  return json({
    ready: false,
    keysBound: Boolean(key),
    mode: key ? "test" : "setup",
    project: env.SHIPSITE_PROJECT_ID ?? null,
    products: [],
    salesPaused: true,
  });
}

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
    if (path === "/api/pay/checkout" && method === "GET") return notForSale(url, "Checkout");
    if (path === "/api/pay/return" && method === "GET") return Response.redirect(`${url.origin}/pricing/`, 302);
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
