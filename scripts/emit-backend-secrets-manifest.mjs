// Emits the backend secret declaration manifest into the deploy archive.
//
// Why: the platform's live-setup step (live_checkout_review) reads this
// manifest from the deploy archive to know which Worker secret names the
// backend needs, and refuses with `manifest_missing` — or binds only the
// names the roster declares — when it is absent or incomplete. That is the
// root cause of the live Waffo binding failure: the archive declared only
// the test payment names, so the live names PAYMENT_MERCHANT_ID /
// PAYMENT_PRIVATE_KEY were never bound to the production Worker even though
// the owner had saved them and backend/waffo.mjs already reads them.
//
// Declaration only: this script never reads or writes secret values; the
// manifest carries names and intended environments, never values. It lands
// at dist/__shipsite/backend-secrets.json next to the CSP manifest, so it is
// part of the archive every deploy uploads.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const outDir = join(root, "dist", "__shipsite");

const manifest = {
  contract: "shipsite.backend-secrets-manifest.v1",
  generatedAt: process.env.SOURCE_DATE_EPOCH
    ? new Date(Number(process.env.SOURCE_DATE_EPOCH) * 1000).toISOString()
    : new Date().toISOString(),
  // Every Worker secret name this site's backend reads (worker.mjs +
  // backend/*.mjs). PAYMENT_TEST_* are the preview's sandbox Waffo keys and
  // must never reach production; PAYMENT_* are the live Waffo keys and must
  // never reach the preview; the rest go to both.
  secrets: [
    { name: "GEMINI_API_KEY", environments: ["preview", "production"] },
    { name: "GOOGLE_CLIENT_ID", environments: ["preview", "production"] },
    { name: "GOOGLE_CLIENT_SECRET", environments: ["preview", "production"] },
    { name: "PAYMENT_MERCHANT_ID", environments: ["production"] },
    { name: "PAYMENT_PRIVATE_KEY", environments: ["production"] },
    { name: "PAYMENT_TEST_MERCHANT_ID", environments: ["preview"] },
    { name: "PAYMENT_TEST_PRIVATE_KEY", environments: ["preview"] },
  ],
};

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "backend-secrets.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log("wrote dist/__shipsite/backend-secrets.json");
