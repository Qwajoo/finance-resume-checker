// The /private-equity-resume-checker/ page: a tool_variant in the same family
// as /investment-banking-resume-checker/ — page-head, Section, Points and Faq
// from the layout kit, SiteChrome around them, and the site's existing
// 12-rule ResumeScanTool in the "tool" section. The copy in
// content/private-equity-resume-checker.json renders verbatim (markdown links
// in its bodies resolve through inline()); the tool's preset stays on the
// site's General finance role, matching the copy's own statement that the PE
// framing is context rather than a separate PE-specific scoring engine.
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
      {section.id === "tool" ? <ResumeScanTool t={t} /> : null}
      {paragraphs(section.body)}
      {section.items?.length ? (
        <Points
          items={section.items.map((item) => ({
            title: item.title,
            text: item.body,
            key: item.title,
          }))}
        />
      ) : null}
    </Section>
  );
}

export default function PEResumeCheckerPage({ content, config }: NativeRouteProps) {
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
        {content.sections.map((section) => renderSection(section, content, t))}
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
      </main>
      <SiteFooter config={config} />
    </>
  );
}
