// The /investment-banking-cover-letter/ guide: content-only page in the same
// family as /finance-resume-template/ and /finance-resume-keywords/ — page-head,
// Section and Points from the layout kit, SiteHeader and SiteFooter around
// them. Every word renders verbatim from
// content/investment-banking-cover-letter.json; no generator, upload or price
// is added here, only links back to the existing free checker and sibling guides.
import type { ReactNode } from "react";
import type { PageSection } from "@/lib/content";
import { uiStringsFor } from "@/lib/ui-strings";
import { inline, Points, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";

const LINK_TARGETS: { phrase: string; href: string }[] = [
  { phrase: "investment banking resume checker", href: "/investment-banking-resume-checker/" },
  { phrase: "investment banking resume example", href: "/investment-banking-resume-example/" },
  { phrase: "finance resume keywords", href: "/finance-resume-keywords/" },
];

function linkifyFirst(text: string): ReactNode {
  const lower = text.toLowerCase();
  let first: { at: number; phrase: string; href: string } | null = null;
  for (const target of LINK_TARGETS) {
    const at = lower.indexOf(target.phrase);
    if (at >= 0 && (!first || at < first.at)) first = { at, ...target };
  }
  if (!first) return inline(text);
  return (
    <>
      {inline(text.slice(0, first.at))}
      <a href={first.href}>{text.slice(first.at, first.at + first.phrase.length)}</a>
      {linkifyFirst(text.slice(first.at + first.phrase.length))}
    </>
  );
}

const paragraphNodes = (text: string): ReactNode[] =>
  text
    .split(/\n{2,}/)
    .filter((part) => part.trim().length > 0)
    .map((part, index) => <p key={index}>{linkifyFirst(part)}</p>);

function renderSection(section: PageSection, isLast: boolean): ReactNode {
  return (
    <Section key={section.id} id={section.id} title={section.title}>
      {(section.anchors ?? []).map((anchor) => (
        <span key={anchor} id={anchor} />
      ))}
      {paragraphNodes(section.body)}
      {section.items?.length ? (
        <Points
          items={section.items.map((item) => ({
            title: item.title,
            text: item.body,
            key: item.title,
          }))}
        />
      ) : null}
      {isLast ? (
        <p className="related-pages">
          Keep building the application: run the{" "}
          <a href="/investment-banking-resume-checker/">investment banking resume checker</a>, read{" "}
          <a href="/investment-banking-resume-example/">the investment banking resume example</a>, or review{" "}
          <a href="/finance-resume-keywords/">finance resume keywords</a>.
        </p>
      ) : null}
    </Section>
  );
}

export default function IBCoverLetterPage({ content, config }: NativeRouteProps) {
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
          <p className="page-lead">{linkifyFirst(content.heroText)}</p>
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
        {content.sections.map((section, index) =>
          renderSection(section, index === content.sections.length - 1),
        )}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
