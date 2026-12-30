// The four legal pages (privacy, terms, cookies, refund) are drawn the same
// way: a plain, readable document in the site's system — one style of heading,
// no imagery, the approved copy in its order. This is that document; each page
// is its own route file that sets the shell around it.
import type { ReactNode } from "react";

import { Section, inline, Points } from "@/components/Layout";
import type { PageContent, PageSection } from "@/lib/content";

function paragraphs(text: string): ReactNode[] {
  return text
    .split(/\n{2,}/)
    .filter((part) => part.trim().length > 0)
    .map((part, index) => <p key={index}>{inline(part)}</p>);
}

function renderSection(section: PageSection): ReactNode {
  const body =
    section.id === "how-to-request"
      ? (() => {
          const sentences = section.body.split(/(?<=\.)\s+/).filter((part) => part.trim().length > 0);
          const chunks: string[] = [];
          for (let i = 0; i < sentences.length; i += 2) {
            chunks.push(sentences.slice(i, i + 2).join(" "));
          }
          return chunks.map((part, index) => <p key={index}>{inline(part)}</p>);
        })()
      : paragraphs(section.body);
  return (
    <Section key={section.id} id={section.id} title={section.title}>
      {body}
      {section.steps?.length ? (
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
      ) : null}
    </Section>
  );
}

export default function LegalDoc({ content }: { content: PageContent }) {
  return <article className="legal-doc">{content.sections.map(renderSection)}</article>;
}
