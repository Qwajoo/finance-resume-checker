"use client";

import { useState } from "react";
import { HeroTool, Section, Field } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { gradeWording } from "@/lib/ats/rules";
import ResumeScanTool from "./ResumeScanTool";
import type { NativeRouteProps } from "./registry";

const role = "Equity research analyst";
const before = "Helped the analyst update forecasts after results.";
const after = "Updated the earnings model for a specialty retailer after Q2 results, cutting projected gross margin by 80 bps to reflect higher freight costs.";
const example = `SAM LEE
Boston, MA | sam@example.com | 617-555-0142

EXPERIENCE
Harbor Street Securities | Equity Research Intern, Consumer
Jun 2025 – Aug 2025
- ${before}
- Tracked weekly promotions at 6 apparel chains and flagged deeper clearance discounts ahead of back-to-school sales.
- Reconciled reported inventory growth of 12% with store openings and changes in inventory per store.
- Prepared a sector analysis comparing freight exposure across 4 retailers using annual filings and earnings call transcripts.
- Built a Bloomberg watchlist to compare consensus sales estimates before and after each earnings release.

PROJECTS
University Investment Club | Student Analyst
Sep 2024 – May 2025
- Presented a specialty retail stock pitch to the student investment committee with a base case target price of $34.
- Tested how changes in markdowns and store openings affected operating profit under a downside scenario.
- Wrote a follow-up note explaining why a rise in online orders did not offset falling store traffic.

EDUCATION
Boston, MA | BA in Economics | May 2026

SKILLS
Excel, financial statement analysis, valuation, Bloomberg`;

function Practice() {
  const [draft, setDraft] = useState(example);
  const [verbs, metrics, keywords] = gradeWording(draft, draft.split(/\r?\n/), role);
  return <Section id="example" title="Edit an equity research resume" lead="Try changing the first bullet in this fictional internship. The wording checks update as you type; only a file scan can assess the layout."
    aside={<div className="ss-flow" aria-live="polite">
      <h3>Analyst wording check</h3>
      <p><strong>{keywords.counts.keywords} of {keywords.counts.pool} preset terms</strong><br/>Found: {keywords.found.join(", ") || "none"}. {keywords.missing.length ? `Not found: ${keywords.missing.join(", ")}.` : ""}</p>
      <p><strong>{metrics.counts.metrics} metric matches</strong><br/>{metrics.found.join(", ") || "No values recognized"}. {metrics.passed ? "Check which values describe your analysis rather than the company’s size." : "Look for a documented change in margin, earnings or valuation."}</p>
      <p><strong>{verbs.counts.strongVerbs} of {verbs.counts.bullets} bullets open with recognized verbs</strong><br/>{verbs.passed ? "Read each opening aloud. Could you explain that action in an interview?" : "Start separate lines with a dash and a specific action such as Tracked or Built."}</p>
    </div>}>
    <Field label="Sample resume text" htmlFor="research-draft"><textarea id="research-draft" rows={15} value={draft} onChange={e=>setDraft(e.target.value)}/></Field>
    {draft.includes(before) && <button className="ss-primary" type="button" onClick={()=>setDraft(draft.replace(before, after))}>Try the revised bullet</button>}
    {draft !== example && <button className="ss-secondary" type="button" onClick={()=>setDraft(example)}>Reset example</button>}
  </Section>;
}

export default function EquityResearchPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return <>
    <a className="ss-skip" href="#main">{t.skipLink}</a>
    <SiteHeader config={config}/>
    <main id="main">
      <HeroTool id="tool" title={content.h1}>
        <p>{renderCopy(content.heroText)}</p>
        <ResumeScanTool defaultRole={role} t={{...t, ruleKeywords:"Role preset keywords", evKeywordsFew:"{n} preset terms matched; the rule looks for five", evQuantNone:"Fewer than three metric matches", fixQuantified:"Use documented figures such as a margin change in basis points, a sales revision or a valuation range.", fixVerbs:"Lead with your own contribution: tracked estimates, reconciled results or modeled a downside case.", fixKeywords:"For equity research, name the work you actually did, such as updating an earnings model or preparing sector analysis. Compare your wording with the preset below."}}/>
      </HeroTool>
      <Practice/>
      <Section id="revision" title="What changed in the forecast?" aside={<><h3>Before</h3><p>{before}</p><h3>After</h3><p>{after}</p></>}>
        <p>The first line leaves a reader guessing whether Sam attended a call, typed in actuals or changed an assumption. The revision identifies a specific piece of the analyst’s workbook, the direction of the estimate change and the reason for it. A reader can now ask a useful question: how did freight costs flow into the forecast?</p>
        <p>Imagine the old gross margin forecast was 42.0% and the new one was 41.2%. The difference is 0.8 percentage points, or 80 basis points. The retailer has not necessarily reported a lower margin. Keeping “projected” in the sentence makes that distinction clear.</p>
        <p>Sam’s edit adds one recognized phrase and one metric. The count of companies elsewhere in the draft is useful context but a plain count like “6 apparel chains” does not trigger this metric rule. Keep the scope even when the score gives it no credit.</p>
      </Section>
      <Section id="terms" title="Which equity research keywords belong in your experience?" aside={<><h3>What the preset sees</h3><p>The analyst list contains five phrases. The checker ignores capitalization and looks for complete terms across the extracted text. Repeating a match does not add another one. Changing the target role changes the vocabulary, not the formatting checks.</p><p>Compare the <a href="/finance-resume-keywords/">finance keyword lists by role</a> if you are also applying for investment banking or asset management. The tool uses fixed lists, not a pasted job description.</p></>}>
        <h3>Earnings model</h3><p>Find the tab you worked on most often. Did you roll forward the historical quarters, rebuild a revenue schedule or test management guidance against your own assumptions? Those tasks imply different levels of responsibility. If the workbook belonged to a senior analyst, name the schedule you maintained rather than claiming you built the entire model.</p>
        <h3>Initiating coverage</h3><p>This refers to the first full report on a stock. Sam worked on updates for companies already under coverage. Even after the revision the example falls short of the five matches needed to pass. Leave that gap. A quarterly preview is a different deliverable, and relabeling it would misrepresent the assignment.</p>
        <h3>Sector analysis</h3><p>Choose a comparison that helped you interpret a company result. For a retail team, the question might be whether inventory grew faster than sales across the peer group or just at one chain. Explain how you made the numbers comparable when fiscal calendars differed. That detail makes the work easier to evaluate than a list of tickers.</p>
        <h3>Target price</h3><p>Identify whose estimate it was. A student pitch can include your own valuation if you label it as a project. In a professional role you might have calculated a sensitivity range while the lead analyst set the published objective. Put the range and the input you varied in your bullet instead of taking credit for the final call.</p>
        <h3>Bloomberg</h3><p>A terminal login alone tells a hiring team little. Think of the last data problem you solved. Perhaps you pulled estimates as of the day before an earnings release so that later revisions would not distort a surprise calculation. If you used a different data provider, name it accurately even though the preset won’t recognize it.</p>
      </Section>
      <Section id="evidence" title="Choosing a number you can defend" aside={<><h3>Quick evidence check</h3><ol><li>Find the dated source for the figure.</li><li>Confirm the units, currency and time period.</li><li>Separate reported results from your forecast.</li><li>Check what your employer allows you to share.</li></ol></>}>
        <p>Start with a work product you could reconstruct on a blank sheet. A dated estimate bridge, a set of call notes or a public filing gives you a way to verify a figure before putting it on your resume. Use the most informative value, even if it looks modest.</p>
        <h3>When you tracked consensus</h3><p>Record the comparison date and the forecast period separately. A change in next year’s earnings estimate over the past week is different from expected growth between this year and next. If the comparison mixes adjusted and reported earnings, reconcile the definitions first or choose another measure.</p>
        <h3>When you improved a process</h3><p>Look for a repeated task with a meaningful baseline. If you automated a peer table, compare the time to prepare the same set of companies before and after the change. Include the time spent checking exceptions. If you never measured the old process, describe the manual steps you removed instead of guessing at hours saved.</p>
        <h3>When the research is confidential</h3><p>Do not copy unpublished recommendations or client material into a resume. Use permitted descriptions of the method, the sector and the type of decision the work informed. Removing a company name may not be enough if the dates and values identify the business. Ask for clearance when you are unsure.</p>
      </Section>
      <Section id="readability" title="Read the file like an applicant tracking system" aside={<><h3>What the score means</h3><p>The report adds the points for each passing rule. An issue is a prompt to inspect the file, not a prediction that an employer will reject it. A clean scan cannot judge whether your investment thesis holds up or whether a recommendation was timely.</p><p>Starting from a designed CV? Move the text into the <a href="/finance-resume-template/">single-column finance resume template</a> before exporting a new copy.</p></>}>
        <p>Open the exact file you intend to submit. Select the text from the first employer through the last bullet and paste it into a plain text editor. Read the lines in order. If a skills sidebar lands between the employer and the job title, a reader of the extracted text could assign the wrong experience to that role.</p>
        <h3>Keep the company and the evidence together</h3><p>Stock pitches often arrive on a resume as miniature fact sheets. A logo, a rating box and a chart may look familiar to an analyst, but the text can lose the relationship between the investment case and its supporting numbers. Put the company or sector on a normal line and describe the research question underneath it. Save the full exhibit for a writing sample.</p>
        <h3>Check the details around the bullets</h3><p>Make sure the email address and phone number survive the copy test. Place them in the main document rather than a repeating header. Give Education and Experience separate headings. Use the same month and year format for the internship and the student fund so a reader can tell where the two overlap.</p>
        <h3>Scan the exported version</h3><p>If a PDF opens normally but you cannot select any words, return to the source document and export a text PDF or choose the DOCX. If symbols turn into boxes, switch to a common font and check the minus signs in particular. A lost negative sign can reverse the meaning of a forecast change.</p>
        <p>After a revision, compare the individual findings. A new bullet may improve the wording while pushing the education section onto a second page. Trim a less relevant task before shrinking the type. Finish by reading the first line of each role in sequence: it should be clear how your research responsibilities developed.</p>
        <a className="ss-primary" href="#tool">Scan your equity research resume</a>
      </Section>
    </main>
    <SiteFooter config={config}/>
  </>;
}


function renderCopy(value: string) {
  const text = String(value ?? "");
  const chunks = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g);
  return chunks.map((chunk, index) => {
    const bold = /^\*\*([^*]+)\*\*$/.exec(chunk);
    if (bold) return <strong key={index}>{bold[1]}</strong>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(chunk);
    if (!link) return chunk;
    const label = link[1];
    const href = link[2];
    if (href.startsWith("https://")) {
      return <a key={index} href={href} data-prose-link="" rel="nofollow noopener" target="_blank">{label}</a>;
    }
    return <a key={index} href={href} data-prose-link="">{label}</a>;
  });
}
