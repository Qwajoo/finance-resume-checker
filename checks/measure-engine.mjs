// Runs the site's own ATS engine on the committed fixtures and checks each
// outcome against its bounds. verify_live runs this after the browsers with
// SHIPSITE_URL set; every line prints one MEASURE record and the script exits
// non-zero when any measurement is outside its bounds.
import { readFileSync } from "node:fs";
import { register } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
register(pathToFileURL(path.join(here, "lib", "alias-loader.mjs")));

const { scanResume } = await import(pathToFileURL(path.join(here, "..", "lib", "ats", "rules.ts")));
const fixture = (name) => new Uint8Array(readFileSync(path.join(here, "fixtures", name)));

let failures = 0;
const measure = (line) => {
  if (!line.ok) failures += 1;
  console.log("MEASURE " + JSON.stringify(line));
};
const verdict = (outcome) =>
  outcome.kind === "error" ? `${outcome.kind}/${outcome.code}` : outcome.kind;

// 1. A clean finance resume: 100/100, ready band, all 12 rules pass.
{
  const outcome = await scanResume("finance-resume-good.docx", fixture("finance-resume-good.docx"));
  const report = outcome.kind === "report" ? outcome.report : null;
  measure({
    name: "good resume score",
    ok: report !== null && report.score === 100 && report.band === "ready",
    value: report ? report.score : null,
    unit: "points",
    detail: `band=${report ? report.band : verdict(outcome)}, bounds score=100 band=ready`,
  });
  measure({
    name: "rule count",
    ok: report !== null && report.rules.length === 12,
    value: report ? report.rules.length : 0,
    unit: "rules",
    detail: "bounds 12",
  });
}

// 2. A table-heavy resume is readable but lands in the rebuild band (< 60).
{
  const outcome = await scanResume("finance-resume-tables.docx", fixture("finance-resume-tables.docx"));
  const report = outcome.kind === "report" ? outcome.report : null;
  measure({
    name: "table resume band",
    ok: report !== null && report.band === "rebuild" && report.score < 60,
    value: report ? report.score : null,
    unit: "points",
    detail: `band=${report ? report.band : verdict(outcome)}, bounds <60 rebuild`,
  });
}

// 3. A scanned (image-only) PDF has no text layer: unscannable, never a score.
{
  const outcome = await scanResume("resume-scan.pdf", fixture("resume-scan.pdf"));
  measure({
    name: "scanned pdf verdict",
    ok: outcome.kind === "unscannable",
    value: verdict(outcome),
    unit: "verdict",
    detail: "bounds unscannable",
  });
}

// 4. A picture, not a document: unsupported format error.
{
  const outcome = await scanResume("resume-picture.png", fixture("resume-picture.png"));
  measure({
    name: "png verdict",
    ok: outcome.kind === "error" && outcome.code === "unsupported",
    value: verdict(outcome),
    unit: "verdict",
    detail: "bounds error/unsupported",
  });
}

// 5. Same input, same answer: the scan is deterministic.
{
  const a = await scanResume("finance-resume-tables.docx", fixture("finance-resume-tables.docx"));
  const b = await scanResume("finance-resume-tables.docx", fixture("finance-resume-tables.docx"));
  const sa = a.kind === "report" ? JSON.stringify(a.report) : a.kind;
  const sb = b.kind === "report" ? JSON.stringify(b.report) : b.kind;
  measure({
    name: "deterministic re-scan",
    ok: sa === sb,
    value: sa === sb,
    unit: "match",
    detail: "two runs of the same bytes agree",
  });
}

process.exit(failures ? 1 : 0);
