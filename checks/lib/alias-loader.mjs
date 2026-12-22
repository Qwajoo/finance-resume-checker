// Resolve the site's "@/..." imports and extensionless relative imports to the
// repo root so checks/ scripts can import the site's own TypeScript directly
// (node 22+ strips types natively). Also serves .json as ESM with a default
// export and a `data` named export, because the bundler allows attribute-less
// JSON imports that plain node refuses.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const CANDIDATES = [".ts", ".tsx", "", "/index.ts", "/index.tsx"];

export async function resolve(specifier, context, nextResolve) {
  const tryCandidates = async (basePath) => {
    for (const suffix of CANDIDATES) {
      try {
        return await nextResolve(pathToFileURL(basePath + suffix).href, context);
      } catch {
        /* try the next candidate */
      }
    }
    return undefined;
  };

  if (specifier.startsWith("@/")) {
    const found = await tryCandidates(path.join(process.cwd(), specifier.slice(2)));
    if (found) return found;
  } else if (specifier.startsWith("./") || specifier.startsWith("../")) {
    const parentDir = context.parentURL
      ? path.dirname(fileURLToPath(context.parentURL))
      : process.cwd();
    const found = await tryCandidates(path.resolve(parentDir, specifier));
    if (found) return found;
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith("file:") && url.endsWith(".json") && !url.includes("/node_modules/")) {
    const text = readFileSync(fileURLToPath(url), "utf8");
    const source =
      "const j = JSON.parse(" +
      JSON.stringify(text) +
      ");\nexport default j;\nexport const data = j.data ?? j;\n";
    return { format: "module", source, shortCircuit: true };
  }
  return nextLoad(url, context);
}
