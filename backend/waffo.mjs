// Waffo merchant API client for this site's Worker (one-time products).
// Signing per docs.waffo.ai/api-reference/authentication.md: canonical string
// "POST\n<path>\n<unix seconds>\n<base64(sha256(body))>", RSASSA-PKCS1-v1_5 with
// the merchant's private key, sent as X-Merchant-Id / X-Timestamp / X-Signature.
// GraphQL rides the same signature over POST /v1/graphql.
const API = "https://api.waffo.ai";

/** The keys this Worker charges with: live on production, test on the preview. */
export function payKeys(env) {
  const live = env.PAYMENT_MERCHANT_ID && env.PAYMENT_PRIVATE_KEY
    ? { merchantId: env.PAYMENT_MERCHANT_ID, privateKey: env.PAYMENT_PRIVATE_KEY, mode: "live", storeId: env.WAFFO_STORE_ID ?? null } : null;
  const test = env.PAYMENT_TEST_MERCHANT_ID && env.PAYMENT_TEST_PRIVATE_KEY
    ? { merchantId: env.PAYMENT_TEST_MERCHANT_ID, privateKey: env.PAYMENT_TEST_PRIVATE_KEY, mode: "test", storeId: env.WAFFO_STORE_ID ?? null } : null;
  // Production always charges with the live keys; every other environment
  // (the preview, local dev) takes test payments only and never falls back to
  // live merchant credentials.
  if (env.SHIPSITE_ENVIRONMENT === "production") return live;
  return test;
}

function derFromPem(pem) {
  const body = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const raw = atob(body);
  const der = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) der[i] = raw.charCodeAt(i);
  return der;
}

// PKCS#1 RSAPrivateKey → PKCS#8 PrivateKeyInfo (WebCrypto imports PKCS#8 only).
function pkcs1ToPkcs8(der) {
  const alg = new Uint8Array([0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00]);
  const lenBytes = (n) => {
    if (n < 0x80) return [n];
    const bytes = []; let v = n;
    while (v > 0) { bytes.unshift(v & 0xff); v >>= 8; }
    return [0x80 | bytes.length, ...bytes];
  };
  const version = new Uint8Array([0x02, 0x01, 0x00]);
  const octet = new Uint8Array([0x04, ...lenBytes(der.length), ...der]);
  const inner = new Uint8Array([...version, ...alg, ...octet]);
  return new Uint8Array([0x30, ...lenBytes(inner.length), ...inner]);
}

async function importSignKey(pem) {
  const der = derFromPem(pem);
  const pkcs8 = /BEGIN RSA PRIVATE KEY/.test(pem) ? pkcs1ToPkcs8(der) : der;
  return crypto.subtle.importKey("pkcs8", pkcs8, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
}

// PKCS#1 RSAPublicKey → SPKI SubjectPublicKeyInfo (WebCrypto imports SPKI only).
function pkcs1PublicToSpki(der) {
  const lenBytes = (n) => {
    if (n < 0x80) return [n];
    const bytes = []; let v = n;
    while (v > 0) { bytes.unshift(v & 0xff); v >>= 8; }
    return [0x80 | bytes.length, ...bytes];
  };
  const alg = new Uint8Array([0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00]);
  const bits = new Uint8Array([0x03, ...lenBytes(der.length + 1), 0x00, ...der]);
  const inner = new Uint8Array([...alg, ...bits]);
  return new Uint8Array([0x30, ...lenBytes(inner.length), ...inner]);
}

async function importVerifyKey(pem) {
  const der = derFromPem(pem);
  const spki = /BEGIN RSA PUBLIC KEY/.test(pem) ? pkcs1PublicToSpki(der) : der;
  return crypto.subtle.importKey("spki", spki, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
}

const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));

/** Signed POST to the Waffo API. Returns { ok, status, answer }. */
export async function waffoPost(path, body, keys, idempotencyKey) {
  const bodyJson = JSON.stringify(body);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const digest = b64(await crypto.subtle.digest("SHA-256", enc.encode(bodyJson)));
  const signKey = await importSignKey(keys.privateKey);
  const signature = b64(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", signKey, enc.encode(`POST\n${path}\n${timestamp}\n${digest}`)));
  const headers = { "content-type": "application/json", "x-merchant-id": keys.merchantId, "x-timestamp": timestamp, "x-signature": signature };
  if (idempotencyKey) headers["x-idempotency-key"] = idempotencyKey;
  const response = await fetch(API + path, { method: "POST", headers, body: bodyJson, signal: AbortSignal.timeout(15000) });
  const answer = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, answer };
}

export async function graphql(keys, query, variables) {
  const r = await waffoPost("/v1/graphql", { query, variables }, keys);
  if (!r.ok) throw new Error(`waffo_graphql_${r.status}`);
  if (Array.isArray(r.answer.errors) && r.answer.errors.length) throw new Error("waffo_graphql_errors");
  return r.answer.data;
}

/** Create a hosted checkout session for one of the store's products. */
export async function createCheckoutSession({ env, keys, productId, tierId, origin, orderId, offer, buyerEmail }) {
  const body = {
    productId,
    currency: "USD",
    successUrl: `${origin}/api/pay/return?order=${orderId}`,
    metadata: {
      shipsite_project_id: env.SHIPSITE_PROJECT_ID,
      shipsite_tier_id: tierId,
      shipsite_offer: offer ?? "",
      order_id: orderId,
    },
    orderMerchantExternalId: orderId,
    expiresInSeconds: 3600,
  };
  if (buyerEmail) body.buyerEmail = buyerEmail;
  const r = await waffoPost("/v1/actions/checkout/create-session", body, keys, orderId);
  if (!r.ok) throw new Error(`waffo_session_${r.status}`);
  const d = r.answer?.data ?? r.answer ?? {};
  const checkoutUrl = d.checkoutUrl ?? d.session?.checkoutUrl ?? d.url;
  const sessionId = d.sessionId ?? d.session?.id ?? d.id ?? null;
  if (!checkoutUrl) throw new Error("waffo_no_checkout_url");
  return { checkoutUrl, sessionId };
}

/** The provider order behind one of our business references, with every binding. */
export async function findOrderByRef(keys, ref) {
  const data = await graphql(keys,
    `query($storeId: String!, $ref: String!) {
       onetimeOrders(storeId: $storeId, filter: { orderMerchantExternalId: { eq: $ref } }) {
         id buyerEmail status orderMerchantExternalId currency
         priceSnapshot { currency total }
         metadata createdAt
       }
     }`,
    { storeId: keys.storeId, ref });
  const list = data?.onetimeOrders ?? [];
  return list.find((o) => o.orderMerchantExternalId === ref) ?? null;
}

/** This project's products in the store: [{ id, name, status, metadata }]. */
export async function listProducts(keys) {
  const data = await graphql(keys,
    `query($storeId: String!) {
       onetimeProducts(storeId: $storeId) { id name status hasProdVersion metadata prices { currency priceInfo { amount } } }
     }`,
    { storeId: keys.storeId });
  return data?.onetimeProducts ?? [];
}

/**
 * Verify a webhook's RSA signature against Waffo's webhook public key. The
 * key is picked by environment: WAFFO_WEBHOOK_TEST_PUBLIC_KEY on preview,
 * WAFFO_WEBHOOK_PROD_PUBLIC_KEY in production (legacy overrides: the
 * PAYMENT_WEBHOOK_PUBLIC_KEY where an older profile saved one, then
 * WAFFO_WEBHOOK_PUBLIC_KEY). Signature format is `t=<unix-ms>,v1=<base64>`
 * (X-Waffo-Signature), signed over `${t}.${rawBody}` with RSASSA-PKCS1-v1_5
 * SHA-256. Returns "ok" or "bad" only — an unconfigured or missing key is
 * "bad", so nothing unsigned is ever granted.
 */
const FALLBACK_PROD_PUB = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAz+xApdTIb4ua+DgZKQ54
iBsD82ybyhGCLRETONW4Jgbb3A8DUM1LqBk6r/CmTOCHqLalTQHNigvP3R5zkDNX
iRJz6gA4MJ/+8K0+mnEE2RISQzN+Qu65TNd6svb+INm/kMaftY4uIXr6y6kchtTJ
dwnQhcKdAL2v7h7IFnkVelQsKxDdb2PqX8xX/qwd01iXvMcpCCaXovUwZsxH2QN5
ZKBTseJivbhUeyJCco4fdUyxOMHe2ybCVhyvim2uxAl1nkvL5L8RCWMCAV55LLo0
9OhmLahz/DYNu13YLVP6dvIT09ZFBYU6Owj1NxdinTynlJCFS9VYwBgmftosSE1U
dwIDAQAB
-----END PUBLIC KEY-----`;
const FALLBACK_TEST_PUB = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAxnmRY6yMMA3lVqmAU6ZG
b1sjL/+r/z6E+ZjkXaDAKiqOhk9rpazni0bNsGXwmftTPk9jy2wn+j6JHODD/WH/
SCnSfvKkLIjy4Hk7BuCgB174C0ydan7J+KgXLkOwgCAxxB68t2tezldwo74ZpXgn
F49opzMvQ9prEwIAWOE+kV9iK6gx/AckSMtHIHpUesoPDkldpmFHlB2qpf1vsFTZ
5kD6DmGl+2GIVK01aChy2lk8pLv0yUMu18v44sLkO5M44TkGPJD9qG09wrvVG2wp
OTVCn1n5P8P+HRLcgzbUB3OlZVfdFurn6EZwtyL4ZD9kdkQ4EZE/9inKcp3c1h4
xwIDAQAB
-----END PUBLIC KEY-----`;

export async function verifyWebhookSignature(env, headers, rawBody) {
  const prod = env.SHIPSITE_ENVIRONMENT === "production";
  const pem =
    (prod
      ? (env.WAFFO_WEBHOOK_PROD_PUBLIC_KEY || FALLBACK_PROD_PUB)
      : (env.WAFFO_WEBHOOK_TEST_PUBLIC_KEY || FALLBACK_TEST_PUB)) ||
    env.PAYMENT_WEBHOOK_PUBLIC_KEY;
  const raw = headers.get("x-waffo-signature") ?? "";
  const t = /(?:^|,)\s*t=([0-9]+)/.exec(raw)?.[1];
  const v1 = /(?:^|,)\s*v1=([A-Za-z0-9+/=]+)/.exec(raw)?.[1];
  if (!pem || !t || !v1 || Math.abs(Date.now() - Number(t)) > 45 * 60 * 1000) return "bad";
  try {
    const key = await importVerifyKey(pem);
    const sig = Uint8Array.from(atob(v1), (c) => c.charCodeAt(0));
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, enc.encode(`${t}.${rawBody}`));
    return ok ? "ok" : "bad";
  } catch {
    return "bad";
  }
}
