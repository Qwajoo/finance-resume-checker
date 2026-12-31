// The /private-equity-resume-checker/ page: Hero-first local tool with one short
// hint after H1, the full existing 12-rule checker plus a PE revise/re-check loop
// on one shared editable example, and all approved content sections kept below.
import type { ReactNode } from "react";
import { Closing, Faq, inline, Points, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import {
  PE_DEAL_LIFECYCLE_ROWS,
  PE_SAMPLE_RESUME,
  PE_SAMPLE_REVISED_RESUME,
} from "@/lib/datasets/pe-resume-example";
import { uiStringsFor, type UiStrings } from "@/lib/ui-strings";
import type { PageContent, PageSection } from "@/lib/content";
import ResumeScanTool from "./ResumeScanTool";
import type { NativeRouteProps } from "./registry";

const NEW_SECTION_IDS = [
  "deal-list-placement",
  "deal-lifecycle-before-after",
  "credible-pe-numbers",
  "pe-vs-ib-checker-path",
];

const paragraphs = (text: string): ReactNode[] =>
  text
    .split(/\n{2,}/)
    .filter((part) => part.trim().length > 0)
    .map((part, index) => <p key={index}>{inline(part)}</p>);

function itemsBlock(section: PageSection) {
  return section.items?.length ? (
    <Points
      items={section.items.map((item) => ({
        title: item.title,
        text: item.body,
        key: item.title,
      }))}
    />
  ) : null;
}

function tableWrap(head: string[], rows: string[][]) {
  return (
    <div className="ss-scroll pe-section-table">
      <table>
        <thead>
          <tr>
            {head.map((label) => (
              <th key={label} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, cellIndex) =>
                cellIndex === 0 ? (
                  <th key={cellIndex} scope="row">
                    {cell}
                  </th>
                ) : (
                  <td key={cellIndex}>{inline(cell)}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function extraForSection(section: PageSection): ReactNode {
  switch (section.id) {
    case "deal-list-placement":
      return tableWrap(
        ["Deal list field", "What to write", "Example"],
        [
          ["Position", "Directly under the relevant role, or a Selected Deal Experience block on page 1 after 2+ years of PE experience.", "Private Equity Associate — Northbridge Capital, followed immediately by Selected Transactions"],
          ["Target and sector", "Target name if public or permitted, otherwise sector and geography descriptor.", "Industrial distribution target ($185M EV), North America"],
          ["Transaction type", "Buyout, growth equity, add-on, carve-out, refinancing or M&A mandate.", "Platform buyout; add-on acquisition"],
          ["Scale and stage", "Enterprise value or deal size, closed date or live stage (signed, closed, active pipeline).", "$65M add-on, closed Q3 2025; $110M live pipeline"],
          ["Your role", "Specific workstreams you owned rather than the whole deal team’s output.", "Built LBO base/downside model; owned 2 commercial diligence workstreams"],
          ["Outcome", "Closed, IC-approved, dropped at IC (and why briefly if instructive), or portfolio KPI tracked.", "Closed; tracked EBITDA margin and working-capital KPIs quarterly"],
        ],
      );
    case "deal-lifecycle-before-after":
      return (
        <>
          {tableWrap(
            ["Deal stage", "Before (task list)", "After (scope, method, scale, outcome)"],
            PE_DEAL_LIFECYCLE_ROWS.map((row) => [row.stage, row.before, row.after]),
          )}
          <details className="pe-example-details">
            <summary>Show the full one-page sample resume text used by the checker</summary>
            <pre>{PE_SAMPLE_RESUME}</pre>
          </details>
          <p>
            The same example is loaded and edited inside the tool: use “Load PE example” in the{" "}
            <a href="#tool">private equity resume checker</a> above, replace weak bullets with the rewrites
            shown here (or load the revised example directly), and run a pe resume check again to compare
            scores.
          </p>
        </>
      );
    case "credible-pe-numbers":
      return tableWrap(
        ["Number type", "Credible way to write it", "Overclaim to avoid"],
        [
          [
            "Fund size",
            "State the fund or platform you worked for once (“Associate at a $2.4 billion middle-market fund”) so scale is clear without implying you raised it.",
            "Implying you raised the fund (“Raised $2.4B fund”) when you joined after close.",
          ],
          [
            "Deal / enterprise value",
            "Give enterprise value or transaction value and label equity cheque or debt separately if relevant (“$185M EV acquisition, ~$60M sponsor equity”).",
            "Mixing fund size, EV and equity cheque in one bullet so $185M reads as your personal investment.",
          ],
          [
            "Personal contribution",
            "Separate team output from what you personally built or led (“Deal team of 5; built the LBO model and downside sensitivities”).",
            "Writing “Led $500M buyout” when you supported diligence as a junior team member.",
          ],
          [
            "Returns and portfolio KPIs",
            "Use verified operating or model figures you can explain (“tracked 4.2x MOIC / 24% IRR case” or “margin +180 bps vs. plan”).",
            "Quoting unrealized IRR/MOIC as realized cash returns without labeling the basis.",
          ],
        ],
      );
    case "pe-vs-ib-checker-path":
      return (
        <>
          {tableWrap(
            ["Dimension", "Private equity resume", "Investment banking resume"],
            [
              ["Core evidence", "Ownership across screening, underwriting, IC judgment and portfolio follow-up.", "Execution volume, live deals closed, process management and pitch/valuation output."],
              ["Deal presentation", "Thesis, key risks, IC role, investment outcome and value-creation tracking.", "Mandate type, EV, league-table or role context, and specific execution deliverables."],
              ["Keywords and terms", "LBO, downside cases, IC memo, CIM review, value creation, portfolio monitoring, deal attribution.", "Pitch book, comparable companies, DCF, fairness opinion, roadshow, execution timeline."],
              ["Best checker here", "Run a pe resume check on this page, then revise and re-check your bullets in the editable box.", "Use the [investment banking resume checker](/investment-banking-resume-checker/) with the IB keyword set."],
            ],
          )}
          <p>
            Applying from banking into private equity? Keep your deal sheet on the banking resume for IB
            screens, then re-cut the same transactions around investment judgment for PE roles. Whether you
            searched for a private equity resume checker, a pe resume, or a private equity cv checker for a
            UK-style CV, the local 12-rule scan above is the starting point — and the <a href="/">home checker</a>{" "}
            covers general finance roles.
          </p>
        </>
      );
    default:
      return null;
  }
}

export default function PEResumeCheckerPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const byId = new Map(content.sections.map((section) => [section.id, section]));
  const toolSection = byId.get("tool");
  const peScreening = byId.get("pe-screening");
  const newSections = NEW_SECTION_IDS.map((id) => byId.get(id)).filter(
    (section): section is PageSection => Boolean(section),
  );
  const handled = new Set(["tool", "pe-screening", ...NEW_SECTION_IDS]);
  const otherSections = content.sections.filter((section) => !handled.has(section.id));

  const renderPlainSection = (section: PageSection) => (
    <Section key={section.id} id={section.id} title={section.title}>
      {paragraphs(section.body)}
      {itemsBlock(section)}
      {extraForSection(section)}
    </Section>
  );

  return (
    <>
      <a className="ss-skip" href="#main">
        {t.skipLink}
      </a>
      <SiteHeader config={config} />
      <main id="main">
        <section id="tool" className="pe-tool-hero">
          <div className="ss-container">
            <h1>{content.h1}</h1>
            <p className="pe-hero-hint">
              Upload a PDF or DOCX for a local 0–100 score, then edit the text and re-check.
            </p>
            <ResumeScanTool
              t={t}
              peContext
              sampleText={PE_SAMPLE_RESUME}
              revisedSampleText={PE_SAMPLE_REVISED_RESUME}
            />
          </div>
        </section>
        {toolSection ? (
          <Section id="tool-notes" title={toolSection.title}>
            <p>{inline(content.heroText)}</p>
            {paragraphs(toolSection.body)}
            {itemsBlock(toolSection)}
            {content.ctas.length ? (
              <div className="ss-action-row">
                {content.ctas.map((cta) => (
                  <a key={cta.href} className={cta.primary ? "ss-primary" : "ss-secondary"} href={cta.href}>
                    {cta.label}
                  </a>
                ))}
              </div>
            ) : null}
          </Section>
        ) : null}
        {peScreening ? renderPlainSection(peScreening) : null}
        {newSections.map(renderPlainSection)}
        {otherSections.map(renderPlainSection)}
        {content.faq?.length ? (
          <Section id="faq" title="FAQ">
            <Faq
              items={content.faq.map((entry) => ({
                question: entry.question,
                answer: inline(entry.answer),
                key: entry.question,
              }))}
            />
          </Section>
        ) : null}
        <Section title="Ready to score your PE resume?">
          <p>
            Choose a PDF or DOCX first, or load the editable PE example, then scan and re-check in the{" "}
            <a href="#tool">private equity resume checker</a>.
          </p>
        </Section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
