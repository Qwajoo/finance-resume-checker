"use client";

// The home page: the free finance-resume ATS scan. The visitor drops a PDF or
// DOCX; lib/ats parses it in the browser and grades it against the 12 rules the
// page publishes; the marksheet is the picture of the result. The scan tool
// itself is the shared ResumeScanTool (the IB tool_variant page runs the same
// engine preset to its role); the copy below the tool renders from
// content/home.json in its approved order.
import { Fragment, type ReactNode } from "react";
import {
  Closing,
  Faq,
  HeroTool,
  inline,
  Points,
  Section,
} from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor, type UiStrings } from "@/lib/ui-strings";
import type { PageContent, PageSection } from "@/lib/content";
import ResumeScanTool from "./ResumeScanTool";
import RewriteTool from "./RewriteTool";
import type { NativeRouteProps } from "./registry";

const paragraphs = (text: string): ReactNode[] =>
  text
    .split(/\n{2,}/)
    .filter((part) => part.trim().length > 0)
    .map((part, index) => <p key={index}>{inline(part)}</p>);

function renderSection(section: PageSection, content: PageContent, t: UiStrings): ReactNode {
  if (section.id === "closing") {
    const cta = content.ctas[0];
    return (
      <Closing
        key={section.id}
        id={section.id}
        title={section.title}
        line={inline(section.body)}
        action={
          <a className="ss-primary" href={cta?.href ?? "#tool"}>
            {cta?.label ?? t.scanPrimary}
          </a>
        }
      />
    );
  }
  return (
    <Section key={section.id} id={section.id === "tool" ? "tool-section" : section.id} title={section.title}>
      {paragraphs(section.body)}
      {section.id === "paid" ? <RewriteTool t={t} /> : null}
      {section.steps?.length && section.id === "worked-example" ? (
        <div className="ss-scroll">
          <table>
            <tbody>
              {section.steps.map((step) => (
                <tr key={step.title}>
                  <th scope="row">{step.title}</th>
                  <td>
                    {step.body.split("\n").map((line, lineIndex, all) => (
                      <Fragment key={lineIndex}>
                        {line}
                        {lineIndex < all.length - 1 ? <br /> : null}
                      </Fragment>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : section.steps?.length ? (
        <Points
          ordered
          items={section.steps.map((step) => ({ title: step.title, text: step.body, key: step.title }))}
        />
      ) : null}
      {section.items?.length ? (
        <Points
          items={section.items.map((item) => ({ title: item.title, text: item.body, key: item.title }))}
        />
      ) : null}
      {section.table ? (
        <>
          <div className="ss-scroll">
          <table>
            {section.table.caption ? <caption>{section.table.caption}</caption> : null}
            <thead>
              <tr>
                {section.table.columns.map((column) => (
                  <th key={column} scope="col">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {section.table.rows.map((row, index) => (
                <tr key={index}>
                  {row.cells.map((cell, cellIndex) => (
                    <td key={cellIndex}>{inline(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {section.table.lastCheckedAt ? (
          <p className="ss-table-note">
            Rules last checked{" "}
            <time dateTime={section.table.lastCheckedAt}>
              {new Date(`${section.table.lastCheckedAt}T00:00:00Z`).toLocaleDateString("en-US", {
                timeZone: "UTC",
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
            </time>
            .
          </p>
        ) : null}
        </>
      ) : null}
      {section.id === "faq" && content.faq?.length ? (
        <Faq items={content.faq.map((entry) => ({ question: entry.question, answer: entry.answer }))} />
      ) : null}
    </Section>
  );
}

export default function HomePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <a className="ss-skip" href="#main">
        {t.skipLink}
      </a>
      <SiteHeader config={config} />
      <main id="main">
        <HeroTool id="tool" title={content.h1} intro={content.heroText}>
          <ResumeScanTool t={t} />
        </HeroTool>
        {content.sections.map((section) => renderSection(section, content, t))}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
