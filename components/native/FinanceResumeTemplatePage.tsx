// The /finance-resume-template/ page: a content guide in the same family as
// /investment-banking-resume-checker/ — page-head, Section, Points and Faq
// from the layout kit, SiteChrome around them, and the site's existing
// ResumeScanTool embedded where the approved copy's "verify" section says the
// checker runs on this page. The approved copy renders verbatim from
// content/finance-resume-template.json; the page adds no words of its own
// except the copy button's own label and the two anchors the internal-link
// work requires (the finance-analyst example on the home page and the
// investment banking resume checker, both named in the copy already).
import type { ReactNode } from "react";
import { Faq, inline, Points, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor, type UiStrings } from "@/lib/ui-strings";
import type { PageContent, PageSection } from "@/lib/content";
import ResumeScanTool from "./ResumeScanTool";
import TemplateCopyBlock from "./TemplateCopyBlock";
import type { NativeRouteProps } from "./registry";

const paragraphs = (text: string): ReactNode[] =>
  text
    .split(/\n{2,}/)
    .filter((part) => part.trim().length > 0)
    .map((part, index) => <p key={index}>{linkifyChecker(part)}</p>);

// The checklist's plain mention of the investment banking resume checker
// becomes the page's link back to that page — same words, anchored.
const CHECKER_PHRASE = "investment banking resume checker";
const CHECKER_HREF = "/investment-banking-resume-checker/";

function linkifyChecker(text: string): ReactNode {
  const at = text.indexOf(CHECKER_PHRASE);
  if (at < 0) return inline(text);
  return (
    <>
      {inline(text.slice(0, at))}
      <a href={CHECKER_HREF}>{CHECKER_PHRASE}</a>
      {inline(text.slice(at + CHECKER_PHRASE.length))}
    </>
  );
}

function renderSection(section: PageSection, content: PageContent, t: UiStrings): ReactNode {
  return (
    <Section key={section.id} id={section.id} title={section.title}>
      {paragraphs(section.body)}
      {section.id === "verify" ? (
        <p className="related-pages">
          Applying to private equity? Pair this template with the{" "}
          <a href="/private-equity-resume-checker/">private equity resume checker</a>.
        </p>
      ) : null}
      {section.id === "verify" ? <ResumeScanTool t={t} /> : null}
      {section.items?.length ? (        section.id === "template" || section.id === "full-template" ? (
          <div className="ss-points">
            {section.items.map((item) =>
              item.title === "Template text" || item.title.endsWith("— copy everything") ? (
                <div key={item.title} className="ss-point">
                  <h3>{item.title}</h3>
                  <TemplateCopyBlock text={item.body} copyLabel="Copy the template" />
                </div>
              ) : (
                <div key={item.title} className="ss-point">
                  <h3>{item.title}</h3>
                  <p>{linkifyChecker(item.body)}</p>
                </div>
              ),
            )}
          </div>
        ) : (
          <Points
            items={section.items.map((item) => ({
              title: item.title,
              text: item.body,
              key: item.title,
            }))}
          />
        )
      ) : null}
    </Section>
  );
}

export default function FinanceResumeTemplatePage({ content, config }: NativeRouteProps) {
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
          <Section id="faq" title="Questions about the template">
            <Faq
              items={content.faq.map((entry) => ({
                question: entry.question,
                answer: linkifyChecker(entry.answer),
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
