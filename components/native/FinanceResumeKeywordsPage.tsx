// The /finance-resume-keywords/ page: a content guide in the same family as
// /finance-resume-template/ — page-head, Section and Points from the layout
// kit, SiteChrome around them, and the site's existing ResumeScanTool embedded
// where the approved copy's "checker" section says the checker runs on this
// page. The approved copy renders verbatim from
// content/finance-resume-keywords.json; the page adds no words of its own
// except the one anchor the internal-link work requires (the copy already
// names the investment banking resume checker).
import type { ReactNode } from "react";
import { inline, Points, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor, type UiStrings } from "@/lib/ui-strings";
import type { PageContent, PageSection } from "@/lib/content";
import ResumeScanTool from "./ResumeScanTool";
import type { NativeRouteProps } from "./registry";

const paragraphNodes = (text: string): ReactNode[] =>
  text
    .split(/\n{2,}/)
    .filter((part) => part.trim().length > 0)
    .map((part, index) => <p key={index}>{linkifyChecker(part)}</p>);

// The closing section's plain mention of the investment banking resume
// checker becomes the page's link back to that page — same words, anchored.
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
      {paragraphNodes(section.body)}
      {section.id === "checker" ? (
        <>
          <p className="related-pages">
            <a href="/ats/">Check your equity research resume against the analyst preset</a>.
          </p>
          <p className="related-pages">
            Targeting private equity instead? Check your resume with the{" "}
            <a href="/private-equity-resume-checker/">private equity resume checker</a>.
          </p>
          <p className="related-pages">
            Also writing the letter? Read{" "}
            <a href="/investment-banking-cover-letter/">how an investment banking cover letter pairs with your resume</a>.
          </p>
          <p className="related-pages">
            Found your role's vocabulary? Tailor to one posting with the{" "}
            <a href="/resume-job-description-match/">resume job description match guide</a>.
          </p>
        </>
      ) : null}
      {section.id === "checker" ? <ResumeScanTool t={t} /> : null}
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

export default function FinanceResumeKeywordsPage({ content, config }: NativeRouteProps) {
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
        {content.sections.map((section) => renderSection(section, t))}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
