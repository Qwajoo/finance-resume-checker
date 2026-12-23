// The scoring half of the free check: the 12 finance ATS rules the page
// publishes, weighted to 100 points, applied to a parsed document. The engine
// returns facts only — every visitor-facing word is composed in the component
// from lib/ui-strings.ts. Runs in the browser and under Node 22 unchanged.
import { data } from "@/lib/datasets/finance-role-keywords";
import { parseDocx, parsePdf, type ParsedDocument } from "./parse";

export type RuleId =
  | "machine-readable"
  | "headings"
  | "single-column"
  | "no-tables"
  | "contact-body"
  | "dates"
  | "one-page"
  | "fonts"
  | "no-images"
  | "verbs"
  | "quantified"
  | "keywords";

export type Band = "ready" | "close" | "fixable" | "rebuild";

export type RuleFinding = {
  id: RuleId;
  passed: boolean;
  points: number;
  /** What the rule found (matched headings, keywords, metrics…). */
  found: string[];
  /** What it expected and did not find. */
  missing: string[];
  counts: Record<string, number>;
};

export type ScanReport = {
  score: number;
  band: Band;
  words: number;
  pages: number;
  rules: RuleFinding[];
};

export type ScanOutcome =
  | { kind: "report"; fileName: string; report: ScanReport }
  | { kind: "unscannable"; fileName: string }
  | { kind: "error"; code: "unsupported" | "too-large" | "unreadable"; fileName: string };

export const RULE_ORDER: RuleId[] = [
  "machine-readable",
  "headings",
  "single-column",
  "no-tables",
  "contact-body",
  "dates",
  "one-page",
  "fonts",
  "no-images",
  "verbs",
  "quantified",
  "keywords",
];

const POINTS: Record<RuleId, number> = {
  "machine-readable": 10,
  headings: 10,
  "single-column": 8,
  "no-tables": 8,
  "contact-body": 8,
  dates: 7,
  "one-page": 10,
  fonts: 5,
  "no-images": 6,
  verbs: 6,
  quantified: 12,
  keywords: 10,
};

/** Roles the "More options → Target role" select can sharpen the keyword check to.
 *  The dataset sheet mixes the six finance-role keyword tables with feature and
 *  pricing notes (their names are not roles). Their keywords stay in the match
 *  pool below; only real role names reach the select. */
const NON_ROLE_NAME = /(price|free|tier|sign-?up|instant|rewrit|cover letter|keyword|section|format|bullet|result|scan)/i;

/** Buy-side presets the site publishes itself (not part of the harvested
 *  dataset): the private equity lexicon, plus hedge fund and quant presets
 *  that share the same engine and the same 12 rules. */
const SITE_PRESETS: { name: string; list: string[] }[] = [
  {
    name: "Private equity associate",
    list: [
      "private equity", "leveraged buyout", "LBO", "buyout", "due diligence", "portfolio company",
      "value creation", "add-on acquisition", "platform investment", "deal sourcing", "screening",
      "investment committee", "IC memo", "exit", "IRR", "MOIC", "EBITDA", "valuation multiple",
      "entry multiple", "dry powder", "underwriting", "100-day plan", "management presentations",
      "financial model", "sensitivity analysis", "capital structure", "workout", "carve-out",
    ],
  },
  {
    name: "Hedge fund analyst",
    list: [
      "hedge fund", "long/short", "equity long/short", "long thesis", "short thesis", "stock pitch",
      "alpha", "fundamental research", "fundamental analysis", "market neutral", "global macro",
      "hedging", "position sizing", "conviction", "idea generation", "channel checks", "cohort analysis",
      "portfolio manager", "capital markets", "attribution", "drawdown", "risk/reward", "catalyst",
    ],
  },
  {
    name: "Quant researcher",
    list: [
      "quantitative research", "quantitative analyst", "backtesting", "backtest", "statistical arbitrage",
      "time series", "factor model", "signal research", "alpha signal", "machine learning",
      "Python", "C++", "kdb+", "stochastic calculus", " Monte Carlo", "market microstructure",
      "order book", "execution algorithm", "data pipeline", "feature engineering", "out-of-sample",
      "Sharpe ratio", "volatility modeling",
    ],
  },
];

export const ROLES: string[] = [
  ...data.records.map((record) => record.name).filter((name) => !NON_ROLE_NAME.test(name)),
  ...SITE_PRESETS.map((preset) => preset.name),
];

const ROLE_KEYWORDS = [
  ...data.records.map((record) => ({
    name: record.name,
    list: String(record.fields["sample-keywords"] ?? "")
      .split(",")
      .map((keyword) => keyword.trim())
      .filter((keyword) => keyword.length >= 2),
  })),
  ...SITE_PRESETS,
];
const ALL_KEYWORDS = [...new Set(ROLE_KEYWORDS.flatMap((role) => role.list))];

const escapeRe = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Match keyword phrases on word-ish boundaries, hyphen-tolerant. */
function keywordHits(text: string, list: string[]): string[] {
  const hay = ` ${text.toLowerCase().replace(/[-–—]/g, " ").replace(/\s+/g, " ")} `;
  const hits: string[] = [];
  for (const keyword of list) {
    const needle = keyword.toLowerCase().trim();
    if (needle.length < 2) continue;
    const pattern = needle.includes(" ") ? escapeRe(needle).replace(/\\?\s+/g, "\\s+") : escapeRe(needle);
    const re = new RegExp(`(^|[^a-z0-9])${pattern}([^a-z0-9]|$)`, "i");
    if (re.test(hay)) hits.push(keyword);
  }
  return hits;
}

const STANDARD_HEADINGS = [
  "professional summary", "summary of qualifications", "summary", "objective", "career objective", "profile",
  "work experience", "professional experience", "experience", "employment history", "employment", "education",
  "academic background", "skills", "technical skills", "core competencies", "competencies", "certifications",
  "certificates", "licenses", "licences", "projects", "selected projects", "achievements", "awards", "languages",
  "interests", "additional information", "volunteer experience", "extracurricular activities", "deal experience",
  "relevant experience", "leadership",
];

const ACTION_VERBS = new Set([
  "accelerated", "achieved", "advised", "analysed", "analyzed", "arbitraged", "assessed", "audited", "authored",
  "automated", "balanced", "budgeted", "built", "calculated", "closed", "coached", "compiled", "completed",
  "conducted", "consolidated", "converted", "coordinated", "created", "cut", "decreased", "delivered", "deployed",
  "designed", "developed", "devised", "directed", "documented", "drove", "enabled", "engineered", "enhanced",
  "established", "evaluated", "executed", "expanded", "facilitated", "forecasted", "generated", "grew", "guided",
  "handled", "identified", "implemented", "improved", "increased", "initiated", "instated", "instituted",
  "introduced", "launched", "led", "maintained", "managed", "mapped", "marketed", "mentored", "modelled",
  "modeled", "modernised", "modernized", "monitored", "negotiated", "operated", "optimised", "optimized",
  "orchestrated", "organised", "organized", "overhauled", "oversaw", "performed", "piloted", "planned",
  "prepared", "presented", "prioritised", "prioritized", "produced", "programmed", "reconciled", "reduced",
  "reengineered", "refined", "researched", "restructured", "reviewed", "revamped", "rolled", "scaled", "screened",
  "secured", "shaped", "sourced", "spearheaded", "standardised", "standardized", "steered", "streamlined",
  "strengthened", "structured", "supervised", "supported", "tested", "tracked", "trained", "transformed",
  "underwrote", "validated", "valued", "verified", "wrote",
]);

const BULLET_MARK = /^\s*(?:[•▪◦‣·*\-–—]\s+|\d+[.)]\s+)/;
const BULLET_PREFIX = /^\s*(?:[•▪◦‣·*\-–—]\s+|\d+[.)]\s+)/;
const EMAIL_RE = /[\w.!#$%&'*+/=?^`{|}~-]+@[\w-]+(?:\.[\w-]+)+/;
const PHONE_RE =
  /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\d{2,4}[\s.-])\d{3,4}[\s.-]?\d{3,4}\b|\b\d{10}\b|\+\d[\d\s().-]{8,16}\d\b/;
const MONTH_YEAR_RE =
  /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s*,?\s*\d{4}\b|\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\.?\s+,?\s*\d{4}\b/i;
const NUM_MONTH_RE = /\b\d{1,2}\/(?:\d{4}|\d{2})\b/g;
const METRIC_RE =
  /\$\s?\d[\d,.]*(?:\s?(?:million|billion|mm|bn|k))?|\b\d[\d,.]*\s?(?:%|percent)|\b\d[\d,.]*\s?(?:million|billion|mn\.?|mm|bn|k)\b|\b\d{1,3}(?:,\d{3})+\b|\b\d+\s?bps?\b/gi;

const SAFE_FONT =
  /^(arial|helvetica|calibri|calibrilight|cambria|candara|corbel|constantia|sitka|garamond|georgia|times|timesnewroman|liberation(sans|serif)|dejavu(sans|serif)|noto(sans|serif)|opensans|lato|roboto|sourcesans(pro)?|ptsans|ptsansnarrow|verdana|tahoma|trebuchet(ms)?|inter|karla|montserrat|gotham|gillsans|centurygothic|franklingothic|palatino|bookantiqua|charter|optima)$/;

/** Style suffixes a base font name carries ("Helvetica-Bold", "Calibri,Bold") that are still safe. */
const STYLE_TOKENS = new Set(["bold", "italic", "oblique", "regular", "roman", "semibold", "medium", "light", "thin", "black", "heavy"]);
const normalizeFont = (font: string): string => {
  const name = font.replace(/^[A-Z]{6}\+/, "");
  const compact = name.replace(/[\s\-_,]/g, "").toLowerCase().replace(/(psmt|ps|mt)$/, "");
  if (SAFE_FONT.test(compact)) return compact;
  const kept = name
    .split(/[\s\-_,]+/)
    .map((token) => token.toLowerCase())
    .filter((token) => token && !STYLE_TOKENS.has(token))
    .join("");
  return kept || compact;
};

export const MAX_SCAN_BYTES = 10 * 1024 * 1024;

export async function scanResume(fileName: string, bytes: Uint8Array, role?: string): Promise<ScanOutcome> {
  if (bytes.byteLength > MAX_SCAN_BYTES) return { kind: "error", code: "too-large", fileName };
  const isPdf = /\.pdf$/i.test(fileName);
  const isDocx = /\.docx$/i.test(fileName);
  if (!isPdf && !isDocx) return { kind: "error", code: "unsupported", fileName };

  let doc: ParsedDocument | null = null;
  try {
    doc = isPdf ? await parsePdf(bytes) : await parseDocx(bytes);
  } catch {
    doc = null;
  }
  if (!doc) return { kind: "error", code: "unreadable", fileName };

  const nonSpace = doc.text.replace(/\s/g, "").length;
  if (doc.words < 7 || nonSpace < 20) return { kind: "unscannable", fileName };

  return { kind: "report", fileName, report: gradeDocument(doc, role) };
}

function gradeDocument(doc: ParsedDocument, role?: string): ScanReport {
  const rules: RuleFinding[] = [];
  const add = (id: RuleId, passed: boolean, found: string[] = [], missing: string[] = [], counts: Record<string, number> = {}) =>
    rules.push({ id, passed, points: POINTS[id], found, missing, counts });

  const text = doc.text;

  // 1 — Machine-readable text. A report state only exists when text was readable.
  add("machine-readable", true, [], [], { words: doc.words });

  // 2 — Standard section headings (at least three, on their own lines).
  const headings: string[] = [];
  for (const line of doc.lines) {
    const clean = line.replace(/[\s:•\-–—*.#]+$/g, "").trim().toLowerCase();
    if (clean && clean.length <= 44 && STANDARD_HEADINGS.includes(clean) && !headings.includes(clean)) headings.push(clean);
  }
  add("headings", headings.length >= 3, headings, headings.length >= 3 ? [] : ["Professional Summary", "Work Experience", "Education", "Skills"], { headings: headings.length });

  // 3 — Single-column layout.
  const secondColumn = doc.kind === "pdf" ? doc.hasCoordinates && doc.columnRows >= 6 : doc.docxColumns > 1;
  add("single-column", !secondColumn, [], [], { columnRows: doc.columnRows, docxColumns: doc.docxColumns });

  // 4 — No tables or text boxes.
  const tables = doc.kind === "docx" ? doc.docxTables + doc.docxTextBoxes : doc.hasCoordinates && doc.tableColumns >= 4 ? 1 : 0;
  add("no-tables", tables === 0, [], [], { tables });

  // 5 — Contact details in the body.
  const bodyEmail = EMAIL_RE.test(text);
  const bodyPhone = PHONE_RE.test(text);
  const hfEmail = doc.headerFooterText ? EMAIL_RE.test(doc.headerFooterText) : false;
  const hfPhone = doc.headerFooterText ? PHONE_RE.test(doc.headerFooterText) : false;
  const missingContact = [...(bodyEmail || hfEmail ? [] : ["email"]), ...(bodyPhone || hfPhone ? [] : ["phone"])];
  add("contact-body", bodyEmail && bodyPhone, [], missingContact, { headerOnly: !bodyEmail && (hfEmail || hfPhone) ? 1 : 0 });

  // 6 — One consistent date style.
  const styles = new Set<string>();
  let dateCount = 0;
  const monthMatches = [...text.matchAll(new RegExp(MONTH_YEAR_RE.source, "gi"))];
  if (monthMatches.length) {
    styles.add("Mon YYYY");
    dateCount += monthMatches.length;
  }
  const numMatches = [...text.matchAll(NUM_MONTH_RE)];
  if (numMatches.length) {
    styles.add("MM/YYYY");
    dateCount += numMatches.length;
  }
  const stripped = text.replace(new RegExp(MONTH_YEAR_RE.source, "gi"), " ");
  const bareRanges = [...stripped.matchAll(/\b(?:19|20)\d{2}\s*[–—-]\s*(?:(?:19|20)\d{2}|present)\b/gi)];
  if (bareRanges.length) {
    styles.add("YYYY–YYYY");
    dateCount += bareRanges.length;
  }
  if (dateCount === 0) {
    add("dates", false, [], ["no dates recognised"], { dates: 0 });
  } else {
    add("dates", styles.size === 1, [...styles], styles.size === 1 ? [] : [...styles], { dates: dateCount });
  }

  // 7 — One-page length (250–900 words fills one page).
  const tooLong = doc.pages > 1;
  const thin = doc.words < 250;
  const bloated = doc.words > 900;
  add("one-page", !tooLong && !thin && !bloated, [], [], { words: doc.words, pages: doc.pages });

  // 8 — Standard fonts.
  const unsafeFonts = doc.fonts.filter((font) => !SAFE_FONT.test(normalizeFont(font)));
  add("fonts", doc.fonts.length === 0 || unsafeFonts.length === 0, doc.fonts.slice(0, 5), unsafeFonts.slice(0, 5), { fonts: doc.fonts.length });

  // 9 — No photos or icons.
  add("no-images", doc.images === 0, [], [], { images: doc.images });

  // 10 — Strong action verbs open the bullets.
  const bulletLines = doc.lines.filter((line) => BULLET_MARK.test(line) && line.replace(BULLET_PREFIX, "").trim().length > 0);
  let strongVerbs = 0;
  for (const bullet of bulletLines) {
    const first = bullet.replace(BULLET_PREFIX, "").split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g, "") ?? "";
    if (ACTION_VERBS.has(first)) strongVerbs++;
  }
  const verbsPassed = bulletLines.length >= 4 && strongVerbs >= 3 && strongVerbs * 2 >= bulletLines.length;
  add("verbs", verbsPassed, [], [], { bullets: bulletLines.length, strongVerbs });

  // 11 — Quantified achievements.
  const metrics = [...new Set([...text.matchAll(METRIC_RE)].map((match) => match[0].trim()))];
  add("quantified", metrics.length >= 3, metrics.slice(0, 4), [], { metrics: metrics.length });

  // 12 — Job description keywords.
  const list = role && ROLE_KEYWORDS.some((entry) => entry.name === role)
    ? ROLE_KEYWORDS.find((entry) => entry.name === role)!.list
    : ALL_KEYWORDS;
  const hits = keywordHits(text, list);
  add("keywords", hits.length >= 5, hits.slice(0, 6), [], { keywords: hits.length, pool: list.length });

  const score = rules.reduce((sum, rule) => sum + (rule.passed ? rule.points : 0), 0);
  const band: Band = score >= 80 ? "ready" : score >= 60 ? "close" : score >= 40 ? "fixable" : "rebuild";
  return { score, band, words: doc.words, pages: doc.pages, rules };
}
