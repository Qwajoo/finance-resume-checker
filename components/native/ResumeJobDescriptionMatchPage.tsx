// The /resume-job-description-match/ page: a how-to guide in the same family
// as /financial-analyst-resume-example/ — page-head, Section, Points and Faq
// from the layout kit, SiteChrome around them, and the site's existing
// ResumeScanTool embedded where the copy's verification section says the free
// check runs. The approved copy renders verbatim from
// content/resume-job-description-match.json; the page adds no words of its
// own except the anchors the internal-link work requires — the two pages the
// copy already names by phrase (the finance resume keywords page, the
// financial analyst resume example).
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
    .map((part, index) => <p key={index}>{linkify(part)}</p>);

// The copy's own phrases naming sibling pages become the page's links back to
// them — same words, anchored.
const LINKED_PHRASES: Array<[string, string]> = [
  ["finance resume keywords page", "/finance-resume-keywords/"],
  ["financial analyst resume example", "/financial-analyst-resume-example/"],
];

function linkify(text: string): ReactNode {
  let best: { phrase: string; href: string; at: number } | null = null;
  for (const [phrase, href] of LINKED_PHRASES) {
    const at = text.indexOf(phrase);
    if (at >= 0 && (!best || at < best.at)) best = { phrase, href, at };
  }
  if (!best) return inline(text);
  return (
    <>
      {linkify(text.slice(0, best.at))}
      <a href={best.href}>{best.phrase}</a>
      {linkify(text.slice(best.at + best.phrase.length))}
    </>
  );
}

function renderSection(section: PageSection, t: UiStrings): ReactNode {
  return (
    <Section key={section.id} id={section.id} title={section.title}>
      {paragraphs(section.body)}
      {section.id === "verify" ? (
        <>
          <ResumeScanTool t={t} />
          <p className="related-pages">
            Applying for credit analyst roles too? Run the same 12-rule scan preset for credit work at the{" "}
            <a href="/credit-analyst-resume-checker/">credit analyst resume checker</a>.
          </p>
        </>
      ) : null}
      {section.items?.length ? (
        <Points
          items={section.items.map((item) => ({
            title: item.title,
            text: linkify(item.body),
            key: item.title,
          }))}
        />
      ) : null}
    </Section>
  );
}

export default function ResumeJobDescriptionMatchPage({ content, config }: NativeRouteProps) {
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
        {content.faq?.length ? (
          <Section id="faq" title="Questions about matching a resume to a job description">
            <Faq
              items={content.faq.map((entry) => ({
                question: entry.question,
                answer: linkify(entry.answer),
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
