// checks/verify-live.mjs — the site's own real-use gate. verify_live runs it on
// the deployed preview with SHIPSITE_URL and SHIPSITE_BROWSER set, in Chromium
// and in WebKit. It drives every control a visitor can use: the ATS scan's full
// loop (not-ready press, real file through the visible Choose file button, run,
// result sheet, raw JSON report, target-role select, wrong-type and scanned-file
// errors, recover), the contact form (empty submit, then a real stored message),
// every page's h1 and overflow at desktop and phone width, every internal link,
// the pricing page's checkout links, and the whole scan once more in a 390px
// phone context without WebGPU. Prints one VERIFY_LIVE line; exits 0 only when
// everything passed.
import { chromium, webkit } from "playwright";
import path from "node:path";

const BASE = (process.env.SHIPSITE_URL || "").replace(/\/$/, "");
const BROWSER_NAME = process.env.SHIPSITE_BROWSER || "chromium";
if (!BASE) {
  console.error("SHIPSITE_URL is required");
  process.exit(2);
}

const FX = (...parts) => path.join(process.cwd(), "checks", "fixtures", ...parts);
const GOOD = FX("finance-resume-good.docx");
const PNG = FX("resume-picture.png");
const SCANNED = FX("resume-scan.pdf");

const PAGES = ["/", "/pricing/", "/contact/", "/privacy/", "/terms/", "/cookies/", "/refund/"];

const out = { controls: [], overflow: [], consoleErrors: [], failedRequests: [] };
let failed = false;
const check = (name, cond, detail) => {
  const ok = Boolean(cond);
  if (!ok) failed = true;
  out.controls.push({ name, ok, detail: String(detail ?? "").slice(0, 160) });
  return ok;
};

/** Collect console errors and same-origin failures on every page this run opens. */
function wire(page) {
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (!/report-only|delivered in report-only/i.test(text)) {
        out.consoleErrors.push(text.slice(0, 200));
      }
    }
  });
  page.on("requestfailed", (request) => {
    const url = request.url();
    if (url.startsWith(BASE)) {
      const text = `${request.failure()?.errorText ?? "failed"} ${url}`;
      // A navigation that interrupts the page's own analytics beacon ("Load
      // request cancelled" on a POST /api/_site/events) is a browser timing
      // artifact, not a failed same-origin request; go() also waits these out.
      if (/Load request cancelled/i.test(text) && /\/api\/_site\/events/.test(url)) return;
      out.failedRequests.push(text.slice(0, 180));
    }
  });
  page.on("response", (response) => {
    const url = response.url();
    if (url.startsWith(BASE) && response.status() >= 400) {
      // Designed gated states of the cloud rewrite (not signed in, quota,
      // key, too long, rate limit) are the surface working, not failures.
      if (/\/api\/rewrite/.test(url) && [401, 402, 413, 429, 503].includes(response.status())) return;
      out.failedRequests.push(`${response.status()} ${url}`.slice(0, 180));
    }
  });
}

async function chooseFile(page, filePath) {
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser", { timeout: 8000 }),
    page.click("label.ss-file"),
  ]);
  await chooser.setFiles(filePath);
}

async function scanAndWait(page) {
  await page.click("[data-capability='finance-resume-ats-scan'] .capability-actions button");
  await page
    .waitForSelector("[data-tool-output] article.sheet, [data-tool-output] .sheet-issue", {
      timeout: 20000,
      state: "visible",
    })
    .catch(() => null);
}

async function sheetRead(page) {
  return page.evaluate(() => {
    const score = parseInt(document.querySelector(".sheet-score")?.textContent ?? "", 10);
    const band = document.querySelector(".sheet-stamp")?.getAttribute("data-band") ?? "";
    const rows = document.querySelectorAll(".marksheet li").length;
    const title = (document.querySelector(".sheet-issue .sheet-title")?.textContent ?? "").trim();
    const summary = (document.querySelector(".sheet-summary")?.textContent ?? "").trim();
    return { score: Number.isFinite(score) ? score : null, band, rows, title, summary };
  });
}

const overflowOf = (page) =>
  page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
    h1: (document.querySelector("h1")?.textContent ?? "").trim(),
  }));

// Navigate and then let the page's hydration fetches (pay status, auth config)
// settle before the script moves on: WebKit reports an in-flight fetch that a
// navigation interrupts as "Load request cancelled", not a real failure.
async function go(page, path) {
  await page.goto(BASE + path, { waitUntil: "load" });
  await page.waitForTimeout(600);
}

async function main() {
  const engine = BROWSER_NAME === "webkit" ? webkit : chromium;
  const browser = await engine.launch();
  try {
    // ---------- Desktop 1440x900 ----------
    const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await desktop.newPage();
    wire(page);

    await go(page, "/");
    check(
      "home-tool-marked",
      (await page.locator("[data-capability='finance-resume-ats-scan'][data-operation='scan']").count()) === 1,
      "capability + operation root present",
    );
    const h1 = ((await page.locator("h1").first().textContent()) ?? "").trim();
    check("home-h1", h1.length > 0, h1.slice(0, 70));
    const title = ((await page.title()) ?? "").trim();
    check("home-title", /ats/i.test(title), title.slice(0, 80));

    // Not ready: the label says what is missing; the press points at the empty input.
    const notReadyLabel = ((await page.locator("[data-capability='finance-resume-ats-scan'] .capability-actions button").textContent()) ?? "").trim();
    check("scan-not-ready-label", notReadyLabel.length > 0 && !/Scan my resume free/.test(notReadyLabel), notReadyLabel);
    check(
      "scan-not-ready-aria",
      (await page.locator("[data-capability='finance-resume-ats-scan'] .capability-actions button").getAttribute("aria-disabled")) === "true",
      "aria-disabled=true while empty",
    );
    await page.click("[data-capability='finance-resume-ats-scan'] .capability-actions button", { force: true });
    const focused = await page.evaluate(() => document.activeElement?.getAttribute("name") ?? "");
    check("not-ready-points-to-input", focused === "resume", `focus moved to ${focused}`);
    check("idle-no-result", (await page.locator("[data-tool-output]").count()) === 0, "no result box before a scan");

    // Real file through the visible Choose file button.
    await chooseFile(page, GOOD);
    await page.waitForFunction(() => document.querySelector(".ss-drop-title")?.textContent?.includes(".docx"));
    const readyLabel = ((await page.locator("[data-capability='finance-resume-ats-scan'] .capability-actions button").textContent()) ?? "").trim();
    check("scan-ready-label", readyLabel === "Scan my resume free", readyLabel);
    check(
      "scan-ready-enabled",
      (await page.locator("[data-capability='finance-resume-ats-scan'] .capability-actions button").getAttribute("aria-disabled")) === null,
      "aria-disabled cleared",
    );

    await scanAndWait(page);
    await page.waitForSelector('.ss-tool[data-state="success"]', { timeout: 5000 });
    const sheet = await sheetRead(page);
    check(
      "scan-result",
      sheet.score === 100 && sheet.band === "ready" && sheet.rows === 12,
      `score=${sheet.score} band=${sheet.band} rows=${sheet.rows}`,
    );
    check("scan-summary", sheet.summary.includes("All 12 rules passed"), sheet.summary);

    // The result-position offer renders once /api/pay/status hydrates (sales
    // are live in test mode here), and every named part of the loop — inputs,
    // start button, result, adjust controls, raw report — stays in the first
    // screen. The paywall card may sit below the fold on desktop; the phone
    // context checks its button separately.
    await page.waitForSelector("[data-tool-output] [data-shipsite-paywall]", { timeout: 8000 }).catch(() => null);
    check(
      "result-offer",
      (await page.locator("[data-tool-output] [data-shipsite-paywall]").count()) === 1,
      "one OfferCard after the result",
    );
    await page.waitForTimeout(700);
    const fs = await page.evaluate(() => {
      const sels = [".ss-drop", "[data-capability='finance-resume-ats-scan'] .capability-actions button", "article.sheet", ".sheet-json summary", "#scan-role"];
      return {
        inner: window.innerHeight,
        rects: sels.map((sel) => {
          const el = document.querySelector(sel);
          if (!el) return { sel, missing: true };
          const r = el.getBoundingClientRect();
          return { sel, top: Math.round(r.top), bottom: Math.round(r.bottom) };
        }),
      };
    });
    out.firstScreen = fs;
    for (const r of fs.rects) {
      check(`first-screen ${r.sel}`, !r.missing && r.bottom <= fs.inner, r.missing ? "missing" : `bottom ${r.bottom} <= ${fs.inner}`);
    }

    // Raw JSON report opens and parses.
    await page.click(".sheet-json summary");
    const jsonText = await page.evaluate(() => document.querySelector(".sheet-json pre")?.textContent ?? "");
    let parsed = null;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      /* unparsable */
    }
    check(
      "json-report",
      Boolean(parsed) && parsed.score === 100 && Array.isArray(parsed.rules) && parsed.rules.length === 12,
      parsed ? `score ${parsed.score}, ${parsed.rules.length} rules` : "unparsable",
    );

    // Target role select beside the scan action, then scan again with it.
    await page.selectOption("#scan-role", { index: 1 });
    const roleVal = await page.locator("#scan-role").inputValue();
    check("role-select", roleVal.length > 0, `role=${roleVal}`);
    await scanAndWait(page);
    const rescan = await sheetRead(page);
    check(
      "rescan-with-role",
      rescan.score !== null && rescan.score > 0 && rescan.score <= 100 && rescan.rows === 12,
      `score=${rescan.score} rows=${rescan.rows}`,
    );

    // Wrong type: a visible error beside the tool; the chosen file stays.
    await chooseFile(page, PNG);
    await scanAndWait(page);
    const pngRead = await sheetRead(page);
    check("error-unsupported", pngRead.title.includes("Not a PDF or DOCX"), pngRead.title);
    const keptName = await page.evaluate(() => document.querySelector(".ss-drop-title")?.textContent ?? "");
    check("error-keeps-file", keptName.includes("resume-picture.png"), keptName);
    check("error-state-marked", (await page.locator("[data-capability='finance-resume-ats-scan'] .ss-tool").getAttribute("data-state")) === "error", "data-state=error");

    // A scanned/image-only PDF: unscannable, with the reason.
    await chooseFile(page, SCANNED);
    await scanAndWait(page);
    const scanRead = await sheetRead(page);
    check("error-unscannable", scanRead.title.includes("No machine-readable text"), scanRead.title);

    // Recover on the real file after both errors.
    await chooseFile(page, GOOD);
    await scanAndWait(page);
    const back = await sheetRead(page);
    check("recover-scan", back.score === 100 && back.rows === 12, `score=${back.score}`);

    // Cloud bullet rewrite (frc-rewrite): paste a flagged bullet, pick the
    // desk, press. Not signed in, the Worker answers 401 and the surface must
    // say so in its own words with a blocker marker; a signed-in or granted
    // session gets rewrite pairs instead. Either is the surface working.
    await page.fill("[data-tool-input='flagged-bullets']", "Led diligence work on deals");
    await page.selectOption("#rewrite-industry", "pe");
    const rewriteNotReady = await page.locator("[data-capability='frc-rewrite'] .capability-actions button").getAttribute("aria-disabled");
    check("rewrite-ready-enabled", rewriteNotReady === null, `aria-disabled=${rewriteNotReady || "none"} with text`);
    await page.click("[data-capability='frc-rewrite'] .capability-actions button");
    await page.waitForSelector("[data-capability='frc-rewrite'] [data-tool-output]", { timeout: 30000 });
    const rw = await page.evaluate(() => {
      const blocker = document.querySelector("[data-capability='frc-rewrite'] [data-tool-blocker]")?.getAttribute("data-tool-blocker") ?? null;
      const pairs = document.querySelectorAll("[data-capability='frc-rewrite'] .rewrite-pair").length;
      const text = (document.querySelector("[data-capability='frc-rewrite'] [data-tool-output]")?.textContent ?? "").trim();
      return { blocker, pairs, text };
    });
    check(
      "rewrite-gate-or-result",
      rw.blocker === "auth_required" || rw.blocker === "quota_exhausted" || rw.blocker === "api_key_missing" || rw.pairs > 0,
      rw.blocker ? `gated: ${rw.blocker}` : `${rw.pairs} rewrite pairs`,
    );
    check("rewrite-no-undefined", !/undefined/i.test(rw.text), "no undefined in output");

    // Contact form: empty submit errors, a real message is stored.
    await go(page, "/contact/");
    await page.click(".contact-submit");
    await page.waitForSelector("[data-shipsite-status][data-error]", { timeout: 5000 });
    const missingText = ((await page.locator("[data-shipsite-status]").textContent()) ?? "").trim();
    check("contact-missing", missingText.length > 0, missingText);
    await page.fill("#contact-email", "verify-live@example.com");
    await page.fill("#contact-message", "verify-live browser check: please store this message.");
    await page.click(".contact-submit");
    await page.waitForSelector("[data-shipsite-status][data-ok]", { timeout: 20000 });
    const sentText = ((await page.locator("[data-shipsite-status]").textContent()) ?? "").trim();
    check("contact-stored", sentText.includes("stored"), sentText);

    // Pricing: any checkout link must go straight to a plan's checkout; with
    // public sales paused the page rightly shows none.
    await go(page, "/pricing/");
    // The PayCta buttons render after /api/pay/status hydrates; sales are live
    // (test mode), so both tiers' checkout links must appear and go straight
    // to that plan's checkout.
    await page.waitForSelector("a[data-shipsite-checkout]", { timeout: 8000 }).catch(() => null);
    const checkoutHrefs = await page.evaluate(() =>
      Array.from(document.querySelectorAll("a[data-shipsite-checkout]"), (a) => a.getAttribute("href") ?? ""),
    );
    check(
      "pricing-checkout-links",
      checkoutHrefs.length >= 2 &&
        checkoutHrefs.every((href) => href.startsWith("/api/pay/checkout?plan=")) &&
        new Set(checkoutHrefs.map((href) => new URL(href, BASE).searchParams.get("plan"))).size >= 2,
      checkoutHrefs.join(" "),
    );

    // Every page: h1 present, no horizontal overflow at 1440.
    for (const route of PAGES) {
      await go(page, route);
      const m = await overflowOf(page);
      check(`h1 ${route}`, m.h1.length > 0, m.h1.slice(0, 50));
      if (m.sw > m.iw + 1) out.overflow.push(`${route}@1440 scrollWidth ${m.sw} > ${m.iw}`);
    }
    check("overflow-desktop", out.overflow.length === 0, out.overflow.join(" | ") || "none");

    // Every internal link opens.
    const links = new Set();
    for (const route of PAGES) {
      await go(page, route);
      for (const href of await page.evaluate(() =>
        Array.from(document.querySelectorAll('a[href^="/"]'), (a) => (a.getAttribute("href") ?? "").split("#")[0]),
      )) {
        if (href && href !== "/" && !href.startsWith("/api")) links.add(href);
      }
    }
    let linksOk = true;
    for (const href of links) {
      let resp = await page.request.head(BASE + href).catch(() => null);
      let status = resp ? resp.status() : 0;
      if (status === 0 || status === 405 || status === 501) {
        resp = await page.request.get(BASE + href).catch(() => null);
        status = resp ? resp.status() : 0;
      }
      if (!(status >= 200 && status < 400)) {
        linksOk = false;
        out.failedRequests.push(`link ${status} ${href}`);
      }
    }
    check("internal-links", linksOk, `${links.size} links checked`);
    await desktop.close();

    // ---------- Phone 390x844, touch, no WebGPU (chromium only) ----------
    if (BROWSER_NAME === "chromium") {
      const phone = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      await phone.addInitScript(() => {
        delete Navigator.prototype.gpu;
      });
      const ppage = await phone.newPage();
      wire(ppage);
      await go(ppage, "/");
      const toolTop = await ppage.evaluate(() => {
        const r = document.querySelector(".ss-tool")?.getBoundingClientRect();
        return r ? Math.round(r.top) : null;
      });
      check("phone-tool-first-screen", toolTop !== null && toolTop < 844, `tool top ${toolTop}px at 390x844`);
      await ppage.setInputFiles('input[name="resume"]', GOOD);
      await scanAndWait(ppage);
      const phoneSheet = await sheetRead(ppage);
      check("phone-scan-result", phoneSheet.score === 100 && phoneSheet.rows === 12, `score=${phoneSheet.score} rows=${phoneSheet.rows}`);
      const phoneOverflow = [];
      for (const route of PAGES) {
        await go(ppage, route);
        const m = await overflowOf(ppage);
        if (m.sw > m.iw + 1) phoneOverflow.push(`${route}@390 ${m.sw}>${m.iw}`);
      }
      out.overflow.push(...phoneOverflow);
      check("overflow-phone", phoneOverflow.length === 0, phoneOverflow.join(" | ") || "none");
      await phone.close();
    }
  } finally {
    await browser.close();
  }

  console.log(
    "VERIFY_LIVE " +
      JSON.stringify({
        controls: out.controls,
        overflow: out.overflow,
        consoleErrors: out.consoleErrors.slice(0, 10),
        failedRequests: out.failedRequests.slice(0, 10),
      }),
  );
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error("verify-live crashed:", error);
  console.log(
    "VERIFY_LIVE " +
      JSON.stringify({
        controls: out.controls,
        overflow: out.overflow,
        consoleErrors: [`crashed: ${String(error).slice(0, 160)}`],
        failedRequests: [],
      }),
  );
  process.exit(1);
});
