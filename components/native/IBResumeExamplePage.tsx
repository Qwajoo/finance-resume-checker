// The /investment-banking-resume-example/ page: a content guide in the same
// family as /finance-resume-template/ — page-head, Section, Points and Faq
// from the layout kit, SiteChrome around them, the same copyable plain-text
// block (TemplateCopyBlock) and the site's existing ResumeScanTool embedded
// where the approved copy's "check the example" section says the checker runs.
// The approved copy renders verbatim from
// content/investment-banking-resume-example.json; the page adds no words of
// its own except the copy button's own label and the anchors the internal-link
// work requires (the investment banking resume checker, named in the copy
// already, and the published scoring rules on the home page).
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
    .map((part, index) => <p key={index}>{inline(part)}</p>);

// The copy's plain mention of the investment banking resume checker becomes
// the page's link back to that page — same words, anchored.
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

function renderSection(section: PageSection, t: UiStrings): ReactNode {
  return (
    <Section key={section.id} id={section.id} title={section.title}>
      {paragraphs(section.body)}
      {section.id === "check-the-example" ? <ResumeScanTool defaultRole="Investment banking analyst" t={t} /> : null}
      {section.items?.length
        ? section.id === "full-example"
          ? (
              <div className="ss-points">
                {section.items.map((item) =>
                  item.title === "Example text — copy everything" ? (
                    <div key={item.title} className="ss-point">
                      <h3>{item.title}</h3>
                      <TemplateCopyBlock text={item.body} copyLabel="Copy the example" />
                    </div>
                  ) : (
                    <div key={item.title} className="ss-point">
                      <h3>{item.title}</h3>
                      <p>{inline(item.body)}</p>
                    </div>
                  ),
                )}
              </div>
            )
          : (
              <Points
                items={section.items.map((item) => ({
                  title: item.title,
                  text: item.body,
                  key: item.title,
                }))}
              />
            )
        : null}
    </Section>
  );
}

export default function IBResumeExamplePage({ content, config }: NativeRouteProps) {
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
          <p className="page-lead">{linkifyChecker(content.heroText)}</p>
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
        {content.sections.map((section) => renderSection(section, t))}
        <p className="related-pages">
          Pair your resume with a letter: read{" "}
          <a href="/investment-banking-cover-letter/">how an investment banking cover letter pairs with your resume</a>. Checking
          private equity and banking side by side? Run the same scan with the{" "}
          <a href="/private-equity-resume-checker/">private equity resume checker</a>. Building a deal list for your resume or interview prep? Use the{" "}
          <a href="/investment-banking-deal-sheet-template/">investment banking deal sheet template</a> to organize transaction details and your specific role.
        </p>
        {content.faq?.length ? (
          <Section id="faq" title="Questions about this example">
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
