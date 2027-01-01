// The /credit-analyst-resume-checker/ page: a tool_variant of the home's
// free ATS scan in the same family as /investment-banking-resume-checker/ —
// the same engine, the same 12 published rules and the same shared
// ResumeScanTool, opened preset to the credit lexicon (the Target role select
// arrives on "Credit analyst / credit risk"). The approved copy renders
// verbatim from content/credit-analyst-resume-checker.json; the page adds no
// words of its own. The frozen copy puts the checker at the top of the page
// ("the credit analyst resume checker sits at the top of this page"), so the
// tool opens directly under the hero under its stable #tool anchor, every
// guide section stays in the body after it, and the JD-matching job stays
// linked to /resume-job-description-match/ where the copy names it.
import type { ReactNode } from "react";
import { Faq, inline, Points, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor, type UiStrings } from "@/lib/ui-strings";
import type { PageContent, PageSection } from "@/lib/content";
import ResumeScanTool from "./ResumeScanTool";
import type { NativeRouteProps } from "./registry";

const paragraphs = (text: string): ReactNode[] =>
  text
    .split(/\n{2,}/)
    .filter((part) => part.trim().length > 0)
    .map((part, index) => <p key={index}>{inline(part)}</p>);

function renderSection(section: PageSection, content: PageContent, t: UiStrings): ReactNode {
  return (
    <Section key={section.id} id={section.id} title={section.title}>
      {paragraphs(section.body)}
      {section.items?.length ? (
        <Points
          items={section.items.map((item) => ({
            title: item.title,
            text: inline(item.body),
            key: item.title,
          }))}
        />
      ) : null}
      {section.id === "run-your-file" && content.faq?.length ? (
        <Faq
          items={content.faq.map((entry) => ({
            question: entry.question,
            answer: inline(entry.answer),
            key: entry.question,
          }))}
        />
      ) : null}
    </Section>
  );
}

export default function CreditAnalystResumeCheckerPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <a className="ss-skip" href="#main">
        {t.skipLink}
      </a>
      <SiteHeader config={config} />
      <main id="main">
        <header className="page-head">
          <h1>{content.h1}</h1>
          <p className="page-lead">{inline(content.heroText)}</p>
          {content.ctas.length ? (
            <div className="ss-action-row">
              {content.ctas.map((cta) => (
                <a key={cta.href} className={cta.primary ? "ss-primary" : "ss-secondary"} href={cta.href}>
                  {cta.label}
                </a>
              ))}
            </div>
          ) : null}
        </header>
        {/* The tool at the top of the page, under the anchor the copy's own
            actions point at (href="#tool"). */}
        <div id="tool">
          <ResumeScanTool defaultRole="Credit analyst / credit risk" t={t} />
        </div>
        {content.sections.map((section) => renderSection(section, content, t))}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
