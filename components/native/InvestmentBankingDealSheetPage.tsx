import type { ReactNode } from "react";
import { Faq, inline, Points, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import type { PageContent, PageSection } from "@/lib/content";
import TemplateCopyBlock from "./TemplateCopyBlock";
import type { NativeRouteProps } from "./registry";

const paragraphs = (text: string): ReactNode[] =>
  text
    .split(/\n{2,}/)
    .filter((part) => part.trim().length > 0)
    .map((part, index) => <p key={index}>{inline(part)}</p>);

function renderSection(section: PageSection) {
  const items = section.items ?? [];
  const templateItems = items.filter((item) => Boolean(item.template));
  const noteItems = items.filter((item) => !item.template);

  return (
    <Section key={section.id} id={section.id} title={section.title}>
      {(section.anchors ?? []).map((anchor) => (
        <span key={anchor} id={anchor} />
      ))}
      {paragraphs(section.body)}

      {templateItems.map((item, index) => (
        <div key={item.title} className="ss-template-item">
          <h3>{item.title}</h3>
          <p>{inline(item.body)}</p>
          <TemplateCopyBlock
            text={item.template ?? item.body}
            copyLabel={item.copyLabel ?? "Copy the deal sheet"}
            headerNote={section.id === "examples" ? "Fictional / illustrative sample · replace every detail" : "Plain text · paste into Word, Google Docs or a notes editor"}
          />
          {section.id === "template" && index === 0 ? (
            <div className="ss-template-item">
              <label htmlFor="deal-sheet-editor">
                <strong>Edit a working copy here</strong> — replace the bracketed fields below, then select and copy your version. Your edits stay in this browser tab only.
              </label>
              <textarea
                id="deal-sheet-editor"
                className="ss-template-text"
                defaultValue={item.template ?? item.body}
                rows={24}
                style={{ width: "100%", marginTop: "10px" }}
              />
            </div>
          ) : null}
        </div>
      ))}

      {section.steps?.length ? (
        <ol>
          {section.steps.map((step) => (
            <li key={step.title}>
              <h3>{step.title}</h3>
              <p>{inline(step.body)}</p>
            </li>
          ))}
        </ol>
      ) : null}

      {noteItems.length ? (
        <Points
          items={noteItems.map((item) => ({
            title: item.title,
            text: item.body,
            key: item.title,
          }))}
        />
      ) : null}

      {section.id === "checklist" ? (
        <>
          <div className="ss-action-row ss-template-cta">
            <a className="ss-primary" href="/investment-banking-resume-checker/">
              Run the investment banking resume checker
            </a>
            <a className="ss-secondary" href="/#tool">
              Use the free resume check
            </a>
          </div>
          <p className="related-pages">
            Put the finished sheet beside your resume, then run the{" "}
            <a href="/investment-banking-resume-checker/">investment banking resume checker</a>{" "}
            or the{" "}
            <a href="/#tool">free finance resume check on the homepage</a>{" "}
            before you submit.
          </p>
        </>
      ) : null}
    </Section>
  );
}

export default function InvestmentBankingDealSheetPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <a className="ss-skip" href="#main">
        {t.skipLink}
      </a>
      <SiteHeader config={config} />
      <main id="main">
        <header className="page-head">
          {content.eyebrow ? <p className="eyebrow">{content.eyebrow}</p> : null}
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
        {content.sections.map((section) => renderSection(section))}
        {content.faq?.length ? (
          <Section id="faq" title="Questions about investment banking deal sheets">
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
