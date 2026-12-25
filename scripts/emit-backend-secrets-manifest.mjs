// Emits dist/__shipsite/backend-secrets.json, the backend secret declaration
// manifest the deploy gate reads to bind saved secrets (e.g. live Waffo keys)
// to the production Worker. See memory 2026-12-25 / orq_r6fe34aer4.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const outPath = process.argv[2] ? resolve(process.argv[2]) : resolve("dist/__shipsite/backend-secrets.json");

const secrets = [
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "PAYMENT_TEST_MERCHANT_ID",
  "PAYMENT_TEST_PRIVATE_KEY",
  "PAYMENT_MERCHANT_ID",
  "PAYMENT_PRIVATE_KEY",
].map((name) => ({ name }));

const manifest = {
  $schema: "shipsite.backend-secrets-manifest.v1",
  secrets,
};

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
console.log(`backend-secrets manifest written: ${outPath}`);
