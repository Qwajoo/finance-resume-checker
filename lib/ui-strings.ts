// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.
// A new language is then a data change: add its entry below and its pages
// under /{code}/, and no component changes.

/** Every string the site's code uses, in the primary language. */
const primary = {
  scanPrimary: "Scan my resume free",
  scanWorking: "Scanning…",
  scanNotReady: "Choose a PDF or DOCX first, then scan",
  scanAgain: "Scan another version",
  chooseFile: "Choose file",
  dropTitle: "Drop your resume here",
  dropHint: "PDF or DOCX · parsed on this device · never uploaded",
  dropSelected: "Selected",
  replaceFile: "Replace",
  progressReading: "Reading the file…",
  progressExtracting: "Extracting the text layer…",
  progressScoring: "Scoring the 12 rules…",
  errorUnsupported: "{name} is not a PDF or DOCX file. Export your resume as a text-based PDF or a DOCX and scan again.",
  errorTooLarge: "That file is over 10 MB. Export without images or compress it, then scan again.",
  errorNoText: "No machine-readable text found in {name}. It looks like a scan or an image-only export, the kind of file the parsers employers use cannot read either. Export a text-based PDF (or a DOCX) and scan again.",
  errorUnreadable: "We could not read {name} as a PDF or DOCX. The file may be damaged or password-protected. Export it again from your editor and try once more.",
  errorUnsupportedTitle: "Not a PDF or DOCX",
  errorTooLargeTitle: "That file is over 10 MB",
  errorUnreadableTitle: "We could not read that file",

  // The 12 rules, in the order the marksheet shows them.
  ruleMachineReadable: "Machine-readable text",
  ruleHeadings: "Standard section headings",
  ruleSingleColumn: "Single-column layout",
  ruleNoTables: "No tables or text boxes",
  ruleContactBody: "Contact details in the body",
  ruleDates: "Consistent date format",
  ruleOnePage: "One-page length",
  ruleFonts: "Standard fonts",
  ruleNoImages: "No photos or icons",
  ruleVerbs: "Strong action verbs",
  ruleQuantified: "Quantified achievements",
  ruleKeywords: "Job description keywords",

  // One rule-based fix per failed rule.
  fixMachineReadable: "Export a text-based PDF (print to PDF, never scan) or save as DOCX, then scan again.",
  fixHeadings: "Put standard headings on their own lines: Professional Summary, Work Experience, Education, Skills.",
  fixSingleColumn: "Lay everything out as one straight column; side-by-side sections confuse the reading order.",
  fixNoTables: "Replace tables and text boxes with plain lines; the same content survives parsing intact.",
  fixContactBody: "Keep your email and phone in the resume body, not in a header or footer many parsers skip.",
  fixDates: "Write every date in one style, e.g. “Jan 2021 – Present” for each role and degree.",
  fixOnePage: "Keep the resume to one page: roughly 250–900 words for roles up to VP level.",
  fixFonts: "Switch to a common typeface such as Arial, Calibri, Garamond or Times New Roman.",
  fixNoImages: "Remove photos, rating bars and skill icons; state the same information as plain text.",
  fixVerbs: "Open each bullet with what you did: modelled, reduced, executed. Not “Responsible for”.",
  fixQuantified: "Give at least three bullets a number: deal size, %, portfolio return, budget owned, hours saved.",
  fixKeywords: "Mirror the posting's own terms, for example “financial modelling”, “DCF” or “comparable companies”, exactly as it spells them.",

  // Evidence lines: what the scan actually found (values filled by the tool).
  evWords: "{words} words of readable text",
  evHeadingsFound: "Recognised: {list}",
  evHeadingsNone: "No standard section headings recognised",
  evColumnsClear: "No second column detected",
  evColumnsFound: "{n} rows read as side-by-side columns",
  evTablesClear: "No tables or text boxes found",
  evTablesFound: "{n} table(s) or text box(es) found",
  evContactOk: "Email and phone found in the body text",
  evContactMissing: "Not found in the body: {list}",
  evContactHeader: "Contact details found only in the document header/footer",
  evDatesOne: "One date style: {list}",
  evDatesMixed: "Mixed date styles: {list}",
  evDatesNone: "No dates recognised",
  evLengthOk: "{words} words on {pages}",
  evLengthLong: "{pages} pages, over the one-page norm",
  evLengthThin: "{words} words is thin for one page (aim for 250–900)",
  evFontsOk: "Fonts declared: {list}",
  evFontsBad: "Non-standard font(s): {list}",
  evFontsNone: "No font declarations found, so nothing to flag",
  evImagesOk: "No embedded images detected",
  evImagesFound: "{n} embedded image(s) detected",
  evVerbsOk: "{bullets} bullets, {strong} open with a strong action verb",
  evVerbsWeak: "{bullets} bullets, only {strong} open with a strong action verb",
  evVerbsFew: "Fewer than four bullets detected",
  evQuantOk: "{n} metric-bearing passages (e.g. {list})",
  evQuantNone: "No quantified metrics found",
  evKeywordsOk: "{n} finance keywords matched (e.g. {list})",
  evKeywordsFew: "{n} finance keywords matched; postings ask for more",

  // Result states.
  resultTitle: "Your scan sheet",
  resultStamp: "ATS score",
  resultAllClear: "All 12 rules passed",
  resultSummary: "{failed} of 12 rules failed",
  resultOnDevice: "Scanned on this device: the file never left your browser",
  resultFileLine: "{name} · {words} words",
  resultFixLabel: "Fix",
  resultJson: "Raw report (JSON)",
  resultDownload: "Download report (.json)",
  resultPass: "Pass",
  resultFail: "Fail",
  resultNotGraded: "Not graded",
  resultPoints: "{points} pts",
  scoreAria: "{score} out of 100",
  bandReady: "Ready to send",
  bandClose: "Close to ready",
  bandFixable: "Fixable, fix it first",
  bandRebuild: "Rebuild first",
  unscannableTitle: "No machine-readable text found",

  optionsLabel: "More options",
  roleLabel: "Target role",
  roleHelp: "Sharpens the keyword check to the terms that role's postings use.",
  roleGeneral: "General finance",
  ariaTool: "Resume ATS scanner",
  ariaDropzone: "Resume file",
  menuLabel: "Menu",
  skipLink: "Skip to content",
  footerCopyright: "© {year} Finance Resume Checker",

  planFree: "Free",
  planPro: "Single Polish",
  planProYearly: "Season Pass",
  planPass: "Season Pass",
  planMostPopular: "Most popular",
  planBuySingle: "Get Single Polish — $9.90",
  planBuySeason: "Get Season Pass — $29",
  // The after-result offer (the PRD's result-position moment): the entry plan
  // straight to its checkout, the Season Pass named beside it as the
  // comparison. The numbers are the pricing contract's ($9.90 / 6 rewrites;
  // $29 / 30 rewrites / 90 days).
  offerResultTitle: "Unlock AI deep rewrites & DOCX export",
  offerBullet1: "6 AI rewrites of your flagged bullets, tuned to Wall Street wording",
  offerBullet2: "A strict one-page Wall Street-format DOCX, ready to submit",
  offerBullet3: "One deep diagnosis of the whole resume, not just the score",
  offerButton: "Get Single Polish — $9.90",
  offerTerms: "One-time payment. Nothing renews.",
  offerCompare: "Targeting applications all season? The Season Pass gives 30 rewrites across 90 days for $29 once. The free check stays free either way.",
  // The header's account area (components/AccountArea.tsx renders these as props).
  accountLabel: "Account",
  accountGroupLabel: "Guides",
  accountSignIn: "Sign in",
  accountSignOut: "Sign out",
  accountUpgrade: "Upgrade",
  accountComingSoon: "Sign-in coming soon",
  accountGoogle: "Continue with Google",
  accountEmail: "Email",
  accountEmailLink: "Send sign-in link",
  accountSent: "Check your inbox for a sign-in link.",
  accountRetry: "Could not send the link. Try again.",
  accountClose: "Close",
  accountPlan: "Plan: {plan}",

  // The cloud bullet rewrite (frc-rewrite, the paid companion to the scan).
  rewriteHeading: "Rewrite flagged bullets",
  rewriteLabel: "Paste the bullets you want rewritten",
  rewriteHint: "One bullet per line, exactly as your resume has them.",
  rewriteIndustryLabel: "Target desk",
  rewriteIb: "Investment banking",
  rewritePe: "Private equity",
  rewriteHf: "Hedge fund",
  rewriteQuant: "Quant / trading",
  rewritePrimary: "Rewrite these bullets",
  rewriteNotReady: "Paste at least one bullet first, then rewrite",
  rewriteWorking: "Rewriting…",
  rewriteResultTitle: "Rewritten bullets",
  rewriteFreeNote: "The scan above stays free. Cloud rewrites run on the server for paid plans.",
  rewriteErrorAuth: "Cloud rewrites need a paid plan and a signed-in account. Sign in, get Single Polish, and the rewrite runs here.",
  rewriteErrorQuota: "You are out of cloud rewrites on your current plan.",
  rewriteErrorKey: "The rewrite service is not connected yet. Your bullets are still here — try again later.",
  rewriteErrorTooLong: "That is over the length limit. Paste a few bullets at a time.",
  rewriteErrorGeneric: "That did not go through; your text is still here. Try again in a moment.",
  rewriteLimitTitle: "Your bullets are rewritten on the server — that is the paid part",
  rewriteLimitFree: "Free",
  rewriteLimitPaid: "Single Polish",
  rewriteLimitUnit: "rewrites",
  rewriteLimitWorkaround: "The scan above keeps working free; rewrite the bullets it flagged once you have a plan.",
  rewriteRemaining: "{remaining} rewrites left on your plan.",
  rewriteSignInLabel: "Sign in to rewrite",

  contactNameLabel: "Name (optional)",
  contactEmailLabel: "Your email",
  contactMessageLabel: "Message",
  contactSubmit: "Send message",
  contactSending: "Sending…",
  contactMissing: "Add your email and a message, then send again.",
  contactSent: "Your message is stored. A reply comes by email.",
  contactFailed: "That did not go through; your draft is still here. Try again in a moment.",

  peLoadSample: "Try the editable PE resume example",
  peEditorTitle: "Revise in the private-equity context, then re-check",
  peEditorHint:
    "Edit the parsed text below or load the revised PE version, then re-check. Scoring runs on this device with the same 12 rules and compares your first and latest scores.",
  peEditorLabel: "Editable resume text (one bullet per line, starting with - )",
  peApplyRevised: "Load revised PE example",
  peRecheck: "Re-check revised text",
  peScoreStart: "First score",
  peScoreLatest: "Latest score",
  peScoreDelta: "Change",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const secondary: Record<string, Partial<UiStrings>> = {};

const stringsFor = (language: string): UiStrings => ({ ...primary, ...(language && language !== "en" ? secondary[language] : undefined) });

/** A tool fills the placeholders its strings carry: t("errorNoText", {name}). */
export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (placeholder, key: string) => (key in values ? String(values[key]) : placeholder));
}

export function uiStringsFor(language: string): UiStrings {
  return stringsFor(language);
}
