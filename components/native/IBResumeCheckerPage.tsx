// The /investment-banking-resume-checker/ page: a tool_variant of the home's
// free ATS scan — the same engine, the same 12 published rules and the same
// shared ResumeScanTool, opened preset to the investment banking lexicon (the
// Target role select arrives on "Investment banking analyst"). The approved
// copy renders verbatim from content/investment-banking-resume-checker.json;
// the page adds no words of its own. It sits in the /pricing/ page family:
// page-head, Section, Points, Faq and Closing from the layout kit, SiteChrome
// around them, and the frozen copy's order (tool first, questions late, the
// rescan section as the page's closing action back to the tool).
import type { ReactNode } from "react";
import { Closing, Faq, inline, Points, Section } from "@/components/Layout";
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
  // The last content section is the page's closing entry: one line and one
  // action saying the tool's own verb, back to the tool on this page.
  if (section.id === "rescan") {
    return (
      <Closing
        key={section.id}
        id={section.id}
        title={section.title}
        line={inline(section.body)}
        action={
          <a className="ss-primary" href="#tool">
            {t.scanPrimary}
          </a>
        }
      />
    );
  }
  return (
    <Section key={section.id} id={section.id} title={section.title}>
      {paragraphs(section.body)}
      {section.id === "tool" ? (
        <>
          <ResumeScanTool defaultRole="Investment banking analyst" t={t} />
          {content.ctas[0] ? (
            <p>
              <a href={content.ctas[0].href}>{content.ctas[0].label}</a>
            </p>
          ) : null}
        </>
      ) : null}
      {section.id === "faq" && content.faq?.length ? (
        <>
          <Faq
            items={content.faq.map((entry) => ({
              question: entry.question,
              answer: inline(entry.answer),
              key: entry.question,
            }))}
          />
          <p className="related-pages">
            Writing a cover letter too? See{" "}
            <a href="/investment-banking-cover-letter/">
              how an investment banking cover letter pairs with your resume
            </a>
            .
          </p>
          <p className="related-pages">
            Preparing transaction experience for interviews? Use our{" "}
            <a href="/investment-banking-deal-sheet-template/">
              investment banking deal sheet template
            </a>{" "}
            with field guidance, fictional examples and a pre-submission checklist.
          </p>
        </>
      ) : null}
      {section.items?.length && (section.id === "tool" || section.id === "industry-lexicon") ? (
        <div className="ss-scroll">
          <table>
            <tbody>
              {section.items.map((item) => (
                <tr key={item.title}>
                  <th scope="row">{item.title}</th>
                  <td>{inline(item.body)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : section.items?.length ? (
        <Points
          items={section.items.map((item) => ({ title: item.title, text: item.body, key: item.title }))}
        />
      ) : null}
      {section.id === "industry-lexicon" ? (
        <p className="related-pages">
          Applying to private equity roles too? Run the same scan with the{" "}
          <a href="/private-equity-resume-checker/">private equity resume checker</a>.
        </p>
      ) : null}
    </Section>
  );
}

export default function IBResumeCheckerPage({ content, config }: NativeRouteProps) {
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
        </header>
        {content.sections.map((section) => renderSection(section, content, t))}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
