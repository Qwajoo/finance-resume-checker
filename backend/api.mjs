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

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(value)));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function readCookieValue(request, name) {
  const raw = request.headers.get("Cookie") ?? "";
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = raw.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]*)`));
  if (!match) return null;
  try { return decodeURIComponent(match[1]); } catch { return match[1]; }
}

function sessionExpiryMs(value) {
  if (value == null) return 0;
  if (typeof value === "number" && Number.isFinite(value)) return value < 1e12 ? value * 1000 : value;
  const text = String(value).trim();
  if (/^\d+(\.\d+)?$/.test(text)) {
    const num = Number(text);
    return num < 1e12 ? num * 1000 : num;
  }
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? parsed : 0;
}

async function shipsiteSessionFor(request, env) {
  const token = readCookieValue(request, "shipsite_session");
  if (!token || !db(env)) return null;
  const tokenHash = await sha256Hex(token);
  const row = await db(env)
    .prepare("SELECT * FROM shipsite_sessions WHERE token_hash = ?")
    .bind(tokenHash)
    .first()
    .catch(() => null);
  if (!row || row.revoked_at) return null;
  const expiresMs = sessionExpiryMs(row.expires_at);
  if (!expiresMs || expiresMs <= Date.now()) return null;
  const email = row.user_email ? String(row.user_email) : null;
  let name = row.user_name ? String(row.user_name) : "";
  let picture = row.user_picture ? String(row.user_picture) : "";
  const userSub = row.user_sub != null ? String(row.user_sub) : null;
  if ((!name || !picture) && userSub) {
    for (const table of ["shipsite_bridge_identities", "shipsite_identities"]) {
      try {
        const ident = await db(env).prepare(`SELECT name, picture FROM ${table} WHERE sub = ? LIMIT 1`).bind(userSub).first();
        if (ident) {
          if (!name && ident.name) name = String(ident.name);
          if (!picture && ident.picture) picture = String(ident.picture);
          break;
        }
      } catch { /* identity table may not exist in this schema */ }
    }
  }
  return {
    account_id: userSub || String(row.id),
    sub: userSub,
    email,
    name,
    picture,
    expires_at: expiresMs,
    via: "shipsite_sessions",
  };
}

async function sessionFor(request, env) {
  if (!db(env)) return null;
  const bridgeSession = await shipsiteSessionFor(request, env);
  if (bridgeSession) return bridgeSession;
  const id = readSessionId(request);
  if (!id) return null;
  const row = await db(env)
    .prepare("SELECT account_id, email, expires_at FROM sessions WHERE id = ?")
    .bind(id)
    .first();
  if (!row || row.expires_at < Date.now()) return null;
  return { ...row, sub: row.account_id, via: "sessions" };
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
const SERVER_ONLY_EVENTS = new Set(["trial_task", "checkout_started", "checkout_error", "checkout_completed", "purchase", "refund", "paid_task"]);

async function sha256Base64Url(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(value)));
  const bytes = new Uint8Array(digest);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function eventVersionProp(env, request) {
  const version = env.SHIPSITE_EVENT_VERSION || "";
  const props = {};
  if (version) props.site_version_id = String(version).slice(0, 64);
  if (request?.headers?.get("x-shipsite-probe")) props.probe = 1;
  return props;
}

async function writeServerEvent(env, request, name, props, eventId) {
  if (!db(env)) return;
  const id = eventId || `evs_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  try {
    await db(env)
      .prepare("INSERT INTO shipsite_events (name, path, props, sid, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(name, "/", JSON.stringify({ ...props, id }), null, Date.now())
      .run();
  } catch (error) {
    console.warn(`server_event_write_failed ${name}`, String(error?.message ?? error).slice(0, 120));
  }
}

function attributionProps(url) {
  const props = {};
  const pattern = /^[a-z0-9][a-z0-9_.-]{0,39}$/;
  for (const key of ["variant", "offer"]) {
    const value = url.searchParams.get(key) || "";
    if (pattern.test(value)) props[key] = value;
  }
  const sfr = url.searchParams.get("sfr") || "";
  if (/^[0-9a-f]{16}$/.test(sfr)) props.ref = sfr;
  const moment = url.searchParams.get("moment") || "";
  if (["result", "limit", "export", "paywall", "pricing"].includes(moment)) props.moment = moment;
  return props;
}

async function apiEvent(env, request) {
  if (!db(env)) return json({ ok: true });
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false }, 400);
  }
  const name = String(body?.name ?? "").slice(0, 80);
  if (!name || !/^[a-z][a-z0-9_]{1,47}$/.test(name)) return json({ ok: false }, 400);
  // Server-written funnel and settlement events are never accepted from a browser.
  if (SERVER_ONLY_EVENTS.has(name)) return json({ ok: false, error: "server_only_event" }, 400);
  const sid = typeof body?.sid === "string" && body.sid ? body.sid.slice(0, 64) : "";
  let props = body?.props;
  if (props && typeof props === "object" && !sid) {
    props = Object.fromEntries(Object.entries(props).filter(([key]) => !AGGREGATE_STRIP.includes(key)));
  }
  let encoded = props ? JSON.stringify(props) : null;
  if (encoded && encoded.length > 4096) return json({ ok: false }, 400);
  await db(env)
    .prepare("INSERT INTO shipsite_events (name, path, props, sid, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(name, String(body?.path ?? "").slice(0, 300), encoded, sid || null, Date.now())
    .run();
  return json({ ok: true });
}

async function apiMe(env, request) {
  const session = await sessionFor(request, env);
  if (!session || !session.email) {
    return new Response(JSON.stringify({ signedIn: false, signed_in: false }), {
      status: 401,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  const plan = await planFor(env, session);
  return json({
    signedIn: true,
    signed_in: true,
    user: {
      email: session.email,
      name: session.name ? String(session.name) : "",
      picture: session.picture ? String(session.picture) : "",
    },
    email: session.email,
    plan: plan.id,
    tier: plan.id,
    subscription: false,
  });
}

function clearCookie(name) {
  return `${name}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

async function apiSessionLogout(env, request) {
  const url = new URL(request.url);
  const token = readCookieValue(request, "shipsite_session");
  if (token && db(env)) {
    const tokenHash = await sha256Hex(token);
    await db(env).prepare("DELETE FROM shipsite_sessions WHERE token_hash = ?").bind(tokenHash).run().catch(() => null);
  }
  const directId = readSessionId(request);
  if (directId && db(env)) {
    await db(env).prepare("DELETE FROM sessions WHERE id = ?").bind(directId).run().catch(() => null);
  }
  const headers = new Headers({ "Cache-Control": "no-store" });
  for (const name of ["shipsite_session", "shipsite_session_hint", SESSION_COOKIE]) {
    headers.append("Set-Cookie", clearCookie(name));
  }
  const accept = request.headers.get("accept") || "";
  const wantsJson = request.headers.get("x-requested-with")?.toLowerCase() === "fetch"
    || !request.headers.get("sec-fetch-mode") && !accept.includes("text/html");
  const isBrowserNav = !wantsJson && (request.headers.get("sec-fetch-mode") === "navigate" || accept.includes("text/html"));
  if (isBrowserNav) {
    headers.set("Location", `${url.origin}/`);
    return new Response(null, { status: 303, headers });
  }
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify({ ok: true, signedIn: false, signed_out: true }), { status: 200, headers });
}

function signInUnavailable(request, url) {
  const accept = request.headers.get("accept") || "";
  const isFetch = request.headers.get("x-requested-with")?.toLowerCase() === "fetch";
  const browserNav = !isFetch && (request.headers.get("sec-fetch-mode") === "navigate" || accept.includes("text/html"));
  if (browserNav) {
    const target = new URL("/", url.origin);
    target.searchParams.set("signin", "unavailable");
    return new Response(null, { status: 302, headers: { Location: target.toString(), "Cache-Control": "no-store" } });
  }
  return json({ error: "sign_in_unavailable", message: "Sign-in is unavailable on this site right now." }, 409);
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

function safeReturnTo(raw) {
  if (typeof raw !== "string" || !raw || raw.length > 2048) return "/";
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return "/";
  if (/[\\\x00-\x1f\x7f]/.test(raw)) return "/";
  return raw;
}

function oauthClearCookie(name) {
  return `${name}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

function googleFailureRedirect(url, returnTo, clearHint = true) {
  const target = new URL(safeReturnTo(returnTo), url.origin);
  target.searchParams.set("signin", "error");
  const headers = new Headers({ Location: target.toString(), "Cache-Control": "no-store" });
  headers.append("Set-Cookie", oauthClearCookie("frc_oauth_state"));
  headers.append("Set-Cookie", oauthClearCookie("frc_oauth_return"));
  if (clearHint) {
    headers.append("Set-Cookie", `shipsite_session_hint=; Path=/; Secure; SameSite=Lax; Max-Age=0`);
  }
  return new Response(null, { status: 302, headers });
}

function googleStart(env, url, request) {
  if (!signInReady(env)) return signInUnavailable(request, url);
  const returnTo = safeReturnTo(url.searchParams.get("returnTo"));
  const state = crypto.randomUUID().replace(/-/g, "");
  const redirect = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  redirect.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  redirect.searchParams.set("redirect_uri", `${url.origin}/api/auth/google/callback`);
  redirect.searchParams.set("response_type", "code");
  redirect.searchParams.set("scope", "openid email");
  redirect.searchParams.set("state", state);
  redirect.searchParams.set("prompt", "select_account");
  const headers = new Headers({ Location: redirect.href, "Cache-Control": "no-store" });
  headers.append("Set-Cookie", `frc_oauth_state=${state}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
  headers.append("Set-Cookie", `frc_oauth_return=${encodeURIComponent(returnTo)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`);
  return new Response(null, { status: 302, headers });
}

function decodeJwtPayload(token) {
  const part = token.split(".")[1] ?? "";
  const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  return JSON.parse(atob(padded));
}

async function googleCallback(env, request, url) {
  if (!signInReady(env)) return signInUnavailable(request, url);
  const returnTo = safeReturnTo(readCookieValue(request, "frc_oauth_return"));
  try {
    if (!db(env)) return googleFailureRedirect(url, returnTo);
    const code = url.searchParams.get("code") ?? "";
    const state = url.searchParams.get("state") ?? "";
    const cookieState = readCookieValue(request, "frc_oauth_state") ?? "";
    if (!code || !state || !cookieState || state !== cookieState) {
      return googleFailureRedirect(url, returnTo);
    }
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
    if (!tokenResponse.ok) return googleFailureRedirect(url, returnTo);
    const token = await tokenResponse.json();
    if (!token || typeof token.id_token !== "string" || !token.id_token) {
      return googleFailureRedirect(url, returnTo);
    }
    const payload = decodeJwtPayload(token.id_token);
    const accountId = String(payload?.sub ?? "");
    const email = String(payload?.email ?? "");
    if (!accountId || !email) return googleFailureRedirect(url, returnTo);
    const sessionId = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
    const expiresAt = Date.now() + SESSION_TTL_SECONDS * 1000;
    const inserted = await db(env)
      .prepare("INSERT INTO sessions (id, account_id, email, expires_at) VALUES (?, ?, ?, ?)")
      .bind(sessionId, accountId, email, expiresAt)
      .run();
    if (inserted && inserted.success === false) return googleFailureRedirect(url, returnTo);
    const headers = new Headers({
      Location: new URL(returnTo, url.origin).toString(),
      "Cache-Control": "no-store",
    });
    headers.append("Set-Cookie", sessionCookie(sessionId, SESSION_TTL_SECONDS));
    headers.append("Set-Cookie", oauthClearCookie("frc_oauth_state"));
    headers.append("Set-Cookie", oauthClearCookie("frc_oauth_return"));
    headers.append("Set-Cookie", `shipsite_session_hint=1; Path=/; Secure; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}`);
    return new Response(null, { status: 302, headers });
  } catch {
    return googleFailureRedirect(url, returnTo);
  }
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
  const stripeHeader = request.headers.get("stripe-signature");
  const looksStripe = Boolean(stripeHeader) || (Boolean(env.STRIPE_WEBHOOK_SECRET) && !request.headers.get("x-waffo-signature"));
  if (looksStripe) {
    if (!(await verifyStripeSignature(env, request.headers, raw))) return json({ error: "invalid_signature" }, 401);
    let stripeEvent;
    try { stripeEvent = JSON.parse(raw); } catch { return json({ error: "invalid_json" }, 400); }
    try {
      const result = await fulfillStripeEvent(stripeEvent, env);
      return json(result || { received: true }, 200);
    } catch (error) {
      console.error(`stripe_fulfill_failed: ${error?.message ?? error}`);
      return json({ error: "fulfillment_failed" }, 500);
    }
  }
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
  const isTestMode = payKeys(env)?.mode === "test";
  if (decision.status === "refunded") {
    const refundResult = await db(env)
      .prepare("UPDATE orders SET status = 'refunded', updated_at = ? WHERE id = ? AND status != 'refunded'")
      .bind(Date.now(), order.id)
      .run();
    if (refundResult.meta.changes > 0) {
      const digest = await sha256Base64Url(order.id);
      await writeServerEvent(env, null, "refund", { plan_id: order.plan_id, order_id: digest, amount_usd: order.amount_cents / 100, provider: "waffo", ...(isTestMode ? { test: true } : {}) });
    }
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
  const granted = result.meta.changes > 0;
  if (granted) {
    const digest = await sha256Base64Url(order.id);
    const props = { plan: order.plan_id, plan_id: order.plan_id, order_id: digest, amount_usd: order.amount_cents / 100, currency: order.currency || "USD", provider: "waffo", ...(isTestMode ? { test: true } : {}), ...(env.SHIPSITE_EVENT_VERSION ? { site_version_id: String(env.SHIPSITE_EVENT_VERSION).slice(0, 64) } : {}) };
    await writeServerEvent(env, null, "checkout_completed", { ...props });
    await writeServerEvent(env, null, "purchase", props);
  }
  return { granted, mismatch: false };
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
  const rawPlan = url.searchParams.get("plan") ?? "";
  const planId = rawPlan.replace(/-/g, "_");
  const tierSpec = TIER_CATALOG[planId];
  const keys = payKeys(env);
  const productId = tierSpec ? env[tierSpec.productVar] : null;
  const isTestCheckout = (keys?.mode ?? (env.SHIPSITE_ENVIRONMENT === "production" ? "live" : "test")) === "test";
  const eventBase = { ...eventVersionProp(env, request), ...(isTestCheckout ? { test: true } : {}), ...attributionProps(url) };
  const errorReason = (code) => (/timeout|timed.?out|abort|network|fetch failed/i.test(String(code)) ? "timeout_or_network" : "other");
  if (!tierSpec || !/^[a-z0-9][a-z0-9_-]{0,39}$/.test(planId)) {
    await writeServerEvent(env, request, "checkout_error", { ...eventBase, reason: "invalid_plan" });
    return notForSale(url, "Checkout");
  }
  if (!keys || !productId) {
    const missingVar = !keys
      ? (env.SHIPSITE_ENVIRONMENT === "production" ? "PAYMENT_MERCHANT_ID/PAYMENT_PRIVATE_KEY" : "PAYMENT_TEST_MERCHANT_ID/PAYMENT_TEST_PRIVATE_KEY")
      : tierSpec.productVar;
    console.error(`checkout_skipped_keys_unbound: ${missingVar}`);
    await writeServerEvent(env, request, "checkout_error", { ...eventBase, reason: "other" });
    return notForSale(url, "Checkout");
  }
  if (!db(env)) {
    await writeServerEvent(env, request, "checkout_error", { ...eventBase, reason: "other" });
    return json({ error: "storage_unavailable" }, 503);
  }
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
  let sessionId;
  try {
    ({ checkoutUrl, sessionId } = await createCheckoutSession({
      env, keys, productId, tierId: planId, origin: url.origin, orderId,
    }));
    if (!checkoutUrl) throw new Error("waffo_no_checkout_url");
  } catch (error) {
    console.error(`checkout_provider_failed code=${error?.message ?? error}`);
    await writeServerEvent(env, request, "checkout_error", { ...eventBase, plan_id: planId, reason: errorReason(error?.message ?? error) });
    return page(
      "Checkout is not answering",
      `<h1>Checkout is not answering</h1><p>The payment provider did not open a checkout for this order. Nothing was charged. Please try again in a moment, or <a href="/contact/">tell us</a>.</p>`,
      502,
    );
  }
  const checkoutDigest = await sha256Base64Url(sessionId || checkoutUrl);
  const orderDigest = await sha256Base64Url(orderId);
  await writeServerEvent(env, request, "checkout_started", {
    ...eventBase,
    plan_id: planId,
    offer_id: planId,
    order_id: checkoutDigest || orderDigest,
    provider: "waffo",
    ...(keys.mode === "test" ? { test: true } : {}),
  });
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

// ---------- Stripe verified-event fulfillment (shared by webhook and /api/pay/relay) ----------
async function hmacSha256Hex(secret, message) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(secret)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqualHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function verifyStripeSignature(env, headers, rawBody) {
  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return false;
  const header = headers.get("stripe-signature") || "";
  const t = /(?:^|,)\s*t=(\d+)/.exec(header)?.[1];
  const v1s = [...header.matchAll(/(?:^|,)\s*v1=([a-f0-9]+)/gi)].map((m) => m[1].toLowerCase());
  if (!t || !v1s.length) return false;
  if (Math.abs(Date.now() - Number(t) * 1000) > 300000) return false;
  const expected = await hmacSha256Hex(secret, `${t}.${rawBody}`);
  return v1s.some((candidate) => timingSafeEqualHex(candidate, expected));
}

async function ensureStripeTables(env) {
  await db(env).prepare(`CREATE TABLE IF NOT EXISTS shipsite_stripe_events (
    event_id TEXT PRIMARY KEY,
    event_type TEXT,
    processed_at_ms INTEGER NOT NULL
  )`).run();
  await db(env).prepare(`CREATE TABLE IF NOT EXISTS shipsite_stripe_refs (
    ref TEXT PRIMARY KEY,
    order_id TEXT NOT NULL
  )`).run();
  await db(env).prepare(`CREATE TABLE IF NOT EXISTS shipsite_stripe_refunds (
    refund_id TEXT PRIMARY KEY,
    processed_at_ms INTEGER NOT NULL
  )`).run();
}

async function findOrderByStripeRefs(env, refs) {
  const clean = [...new Set((refs || []).filter((r) => r != null && String(r) !== "").map((r) => String(r)))];
  if (!clean.length) return null;
  for (const ref of clean) {
    const mapped = await db(env).prepare("SELECT order_id FROM shipsite_stripe_refs WHERE ref = ?").bind(ref).first().catch(() => null);
    if (mapped?.order_id) {
      const row = await db(env).prepare("SELECT id, plan_id, amount_cents, status, account_id, checkout_session_id, provider_order_id, currency, buyer_email FROM orders WHERE id = ?").bind(mapped.order_id).first();
      if (row) return row;
    }
    const direct = await db(env)
      .prepare("SELECT id, plan_id, amount_cents, status, account_id, checkout_session_id, provider_order_id, currency, buyer_email FROM orders WHERE id = ? OR checkout_session_id = ? OR provider_order_id = ? LIMIT 1")
      .bind(ref, ref, ref)
      .first();
    if (direct) return direct;
  }
  return null;
}

async function recordStripeRefs(env, orderId, refs) {
  const clean = [...new Set((refs || []).filter((r) => r != null && String(r) !== "").map((r) => String(r)))];
  for (const ref of clean) {
    await db(env).prepare("INSERT OR IGNORE INTO shipsite_stripe_refs (ref, order_id) VALUES (?, ?)").bind(ref, orderId).run();
  }
}

// Takes an ALREADY VERIFIED Stripe event (no Stripe-Signature or OWNER_RELAY_SECRET check here).
// Returns {received:true} only after DB writes commit; throws on storage failure.
async function fulfillStripeEvent(event, env) {
  if (!event || typeof event.type !== "string" || !event.id) throw new Error("invalid_stripe_event");
  if (!db(env)) throw new Error("storage_unavailable");
  await ensureStripeTables(env);

  const seen = await db(env).prepare("SELECT event_id FROM shipsite_stripe_events WHERE event_id = ?").bind(String(event.id)).first();
  if (seen) return { received: true, duplicate: true };

  const obj = event.data?.object ?? {};
  const type = event.type;
  const projectId = env.SHIPSITE_PROJECT_ID ? String(env.SHIPSITE_PROJECT_ID) : "";
  const recordEvent = async () => {
    await db(env).prepare("INSERT OR IGNORE INTO shipsite_stripe_events (event_id, event_type, processed_at_ms) VALUES (?, ?, ?)")
      .bind(String(event.id), type.slice(0, 120), Date.now()).run();
  };

  if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") {
    const metadata = obj.metadata && typeof obj.metadata === "object" ? obj.metadata : {};
    if (metadata.shipsite_project_id && String(metadata.shipsite_project_id) !== projectId) {
      return { received: true, ignored: "other_project" };
    }
    const metaOrderId = metadata.order_id ? String(metadata.order_id) : "";
    let order = metaOrderId
      ? await db(env).prepare("SELECT id, plan_id, amount_cents, status, account_id, checkout_session_id, provider_order_id, currency, buyer_email FROM orders WHERE id = ?").bind(metaOrderId).first()
      : null;
    if (!order && obj.id) order = await findOrderByStripeRefs(env, [obj.id, obj.payment_intent, obj.subscription]);

    if (order && metadata.shipsite_tier_id) {
      if (String(metadata.shipsite_tier_id).replace(/-/g, "_") !== String(order.plan_id).replace(/-/g, "_")) {
        await recordEvent();
        return { received: true, granted: false, mismatch: true };
      }
    }

    if (obj.payment_status !== "paid") {
      // An unpaid session stays pending: never grant, never mark paid.
      await recordEvent();
      return { received: true, pending: true };
    }

    if (!order) {
      await recordEvent();
      return { received: true, granted: false, unmatched: true };
    }

    const amountTotal = obj.amount_total != null && Number.isFinite(Number(obj.amount_total)) ? Math.round(Number(obj.amount_total)) : null;
    const buyerEmail = obj.customer_details?.email || obj.customer_email || null;
    const outcome = await grantOrder(env, order, {
      status: "paid",
      amountCents: amountTotal,
      currency: obj.currency ? String(obj.currency).toUpperCase() : "USD",
      buyerEmail,
      accountId: null, // account binding stays the one persisted at checkout
    });
    if (outcome?.mismatch) {
      await recordEvent();
      return { received: true, granted: false, mismatch: true };
    }
    await db(env).prepare("UPDATE orders SET checkout_session_id = COALESCE(checkout_session_id, ?) WHERE id = ?")
      .bind(String(obj.id || ""), order.id).run();
    await recordStripeRefs(env, order.id, [obj.id, obj.payment_intent, obj.subscription, obj.charge, metaOrderId]);
    await recordEvent();
    return { received: true, granted: Boolean(outcome?.granted) };
  }

  const isRefundEvent = type === "charge.refunded" || type === "refund.created" || type === "refund.updated" || type === "charge.refund.updated";
  if (isRefundEvent) {
    const refundMeta = obj.metadata && typeof obj.metadata === "object" ? obj.metadata : {};
    if (refundMeta.shipsite_project_id && String(refundMeta.shipsite_project_id) !== projectId) {
      return { received: true, ignored: "other_project" };
    }
    const completed = type === "charge.refunded" || obj.status === "succeeded" || obj.status === "refunded";
    if (!completed) {
      await recordEvent();
      return { received: true };
    }
    const refundId = String(type === "charge.refunded" ? (obj.id || `${event.id}`) : (obj.id || event.id));
    const alreadyRefunded = await db(env).prepare("SELECT refund_id FROM shipsite_stripe_refunds WHERE refund_id = ?").bind(refundId).first();
    if (alreadyRefunded) {
      await recordEvent();
      return { received: true, duplicate: true };
    }
    const order = await findOrderByStripeRefs(env, [
      refundMeta.order_id, refundMeta.shipsite_order_id,
      obj.payment_intent, obj.charge, type === "charge.refunded" ? obj.id : null,
    ]);
    if (order) {
      await grantOrder(env, order, { status: "refunded" });
    }
    await db(env).prepare("INSERT OR IGNORE INTO shipsite_stripe_refunds (refund_id, processed_at_ms) VALUES (?, ?)").bind(refundId, Date.now()).run();
    await recordEvent();
    return { received: true, refunded: Boolean(order) };
  }

  await recordEvent();
  return { received: true };
}

export { fulfillStripeEvent };

export async function handleApiRequest(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method;
  try {
    if (path === "/api/_site/contact" && method === "POST") return await apiContact(env, request);
    if (path === "/api/_site/events" && method === "POST") return await apiEvent(env, request);
    if (path === "/api/auth/config" && method === "GET") return json({ sign_in_ready: signInReady(env) });
    if (path === "/api/auth/me" && method === "GET") return await apiMe(env, request);
    if (path === "/api/auth/logout" && (method === "POST" || method === "GET")) return await apiSessionLogout(env, request);
    if (path === "/api/auth/google/start" && method === "GET") return googleStart(env, url, request);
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
