// Probes the deployed Worker's /api routes against the backend contract.
// verify_live runs this after the browsers with SHIPSITE_URL set. Every line
// prints one MEASURE record; the script exits non-zero when one is outside
// its bounds. Sign-in and payments stay in their not-connected states until
// the owner's keys land on the Worker; the probes pin those states.
const base = process.env.SHIPSITE_URL;
if (!base) {
  console.error("SHIPSITE_URL is not set");
  process.exit(1);
}

let failures = 0;
const measure = (line) => {
  if (!line.ok) failures += 1;
  console.log("MEASURE " + JSON.stringify(line));
};
const j = async (pathName, init) => {
  const res = await fetch(base + pathName, init);
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON body */
  }
  return { status: res.status, body };
};
const errOf = (body) => (body && body.error ? body.error : "?");

// Sign-in is wired but waits on the owner's Google key: off, and honest about it.
{
  const { status, body } = await j("/api/auth/config");
  measure({
    name: "auth/config",
    ok: status === 200 && body !== null && body.sign_in_ready === false,
    value: status,
    unit: "http",
    detail: `sign_in_ready=${body ? body.sign_in_ready : "?"}, bounds 200/false until GOOGLE_CLIENT_ID lands`,
  });
}
{
  const { status, body } = await j("/api/auth/me");
  measure({
    name: "auth/me anonymous",
    ok: status === 200 && body !== null && body.signed_in === false,
    value: status,
    unit: "http",
    detail: `signed_in=${body ? body.signed_in : "?"}, bounds 200/false`,
  });
}

// The plan endpoint answers the anonymous Free tier.
{
  const { status, body } = await j("/api/pay/plan");
  measure({
    name: "pay/plan free tier",
    ok:
      status === 200 &&
      body !== null &&
      body.tier === "free" &&
      body.rewrite_allowance === 0 &&
      body.rewrite_used === 0,
    value: body ? body.tier : null,
    unit: "tier",
    detail: `allowance=${body ? body.rewrite_allowance : "?"}, used=${body ? body.rewrite_used : "?"}, bounds free/0/0`,
  });
}

// Payment status: no keys bound (sales paused), reported as a boolean + mode.
{
  const { status, body } = await j("/api/pay/status");
  measure({
    name: "pay/status",
    ok: status === 200 && body !== null && typeof body.keysBound === "boolean" && typeof body.mode === "string",
    value: status,
    unit: "http",
    detail: `keysBound=${body ? body.keysBound : "?"}, mode=${body ? body.mode : "?"}`,
  });
}

// Rewrites are a signed-in, paid feature: signed-out asks are refused with a
// JSON error, never a silent 200.
{
  const { status, body } = await j("/api/rewrite", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      fileName: "resume.docx",
      text: "Junior analyst resume with ledger reconciliation experience.",
      report: { score: 100, band: "ready", rules: [], findings: [] },
    }),
  });
  measure({
    name: "rewrite requires auth",
    ok: status === 401 && body !== null && body.error === "auth_required",
    value: status,
    unit: "http",
    detail: `error=${errOf(body)}, bounds 401/auth_required`,
  });
}
{
  const { status, body } = await j("/api/rewrite/nonexistent-id");
  measure({
    name: "rewrite lookup unknown id",
    ok: status === 401 && body !== null && body.error === "auth_required",
    value: status,
    unit: "http",
    detail: `error=${errOf(body)}, bounds 401/auth_required (auth checked before existence)`,
  });
}

// Sales are paused: a visitor who opens a checkout URL anyway gets an honest
// human page, never raw JSON or an error dump.
{
  const res = await fetch(base + "/api/pay/checkout?plan=pass_7day");
  const html = await res.text();
  const page =
    res.status === 200 &&
    (res.headers.get("content-type") ?? "").includes("text/html") &&
    html.includes("not open") &&
    html.includes("<!doctype html>");
  measure({
    name: "checkout closed gives a human page",
    ok: page,
    value: res.status,
    unit: "http",
    detail: `content-type=${res.headers.get("content-type") ?? "?"}, bounds 200 text/html "not open"`,
  });
}

// The contact form's endpoint stores a message.
{
  const { status, body } = await j("/api/_site/contact", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "verify@example.com", message: "verify-live contact probe" }),
  });
  measure({
    name: "contact stores",
    ok: status === 200 && body !== null && body.ok === true,
    value: status,
    unit: "http",
    detail: `ok=${body ? body.ok : "?"}, bounds 200/ok`,
  });
}

process.exit(failures ? 1 : 0);
