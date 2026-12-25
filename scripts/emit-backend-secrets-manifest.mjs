#!/usr/bin/env node
// Writes dist/__shipsite/backend-secrets.json, the secret declaration
// manifest (shipsite.backend-secrets-manifest.v1) the platform's release gate
// reads when binding the owner's saved backend secrets (the Waffo payment
// keys and the Google sign-in client) to a published Worker.
//
// Names only, never values: the values stay in the Workers' secret store.
// An archive without this manifest is treated as having no declared backend
// secrets, and live key binding silently fails (manifest_missing) —
// see .shipsite/memory.md (live Waffo keys, run_3ae3fd67-ba2).
//
// Runs as the site's postbuild step and after the opennextjs-cloudflare build
// script in package.json, so every archive a release promotes carries it.
// Output is deterministic (sorted names, no timestamps).
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const BACKEND_SECRETS_MANIFEST_CONTRACT = "shipsite.backend-secrets-manifest.v1";
export const BACKEND_SECRETS_DIST_PATH = "__shipsite/backend-secrets.json";

// Every secret name this site's Worker reads. Test payment keys are bound to
// the preview Worker only; production charges with the live names.
export const BACKEND_SECRET_NAMES = [
  "PAYMENT_MERCHANT_ID",
  "PAYMENT_PRIVATE_KEY",
  "PAYMENT_TEST_MERCHANT_ID",
  "PAYMENT_TEST_PRIVATE_KEY",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
];

export function backendSecretsManifest() {
  return {
    contract: BACKEND_SECRETS_MANIFEST_CONTRACT,
    secrets: [...BACKEND_SECRET_NAMES].sort((left, right) => left.localeCompare(right, "en")),
  };
}

export async function emitBackendSecretsManifest(distRoot) {
  const manifest = backendSecretsManifest();
  const outFile = join(distRoot, ...BACKEND_SECRETS_DIST_PATH.split("/"));
  await mkdir(join(distRoot, "__shipsite"), { recursive: true });
  await writeFile(outFile, `${JSON.stringify(manifest, null, 2)}\n`);
  return outFile;
}

async function main() {
  const targets = [process.argv[2] ?? "dist"];
  // The opennextjs-cloudflare build path promotes the .open-next bundle;
  // carry the manifest there too when that bundle exists.
  if (targets[0] === "dist") targets.push(".open-next");
  const written = [];
  for (const target of targets) {
    try {
      written.push(await emitBackendSecretsManifest(target));
    } catch (error) {
      if (target === targets[0]) throw error;
      // The .open-next bundle is absent on the plain static path: fine.
    }
  }
  console.log(`emit-backend-secrets-manifest: ${BACKEND_SECRET_NAMES.length} secret names -> ${written.join(", ")}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main();
  } catch (error) {
    // Fail-loud on the primary dist target: a missing manifest breaks live
    // secret binding, so the build gate must see the failure.
    console.error(`emit-backend-secrets-manifest: FAILED (${error?.message ?? error})`);
    process.exitCode = 1;
  }
}
