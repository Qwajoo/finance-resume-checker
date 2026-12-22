// The pricing page: the four plans side by side, what separates them, and the
// billing questions. Sales are paused for this launch (publicSalesAllowed is
// false in lib/site-config.json), so the page states every plan and price but
// renders no checkout control; the free check needs no card and its button
// leads straight back to the tool. Every word renders from content/pricing.json
// or lib/ui-strings.ts.
import { Section, inline } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import type { PageContent, PageSection, PageTable } from "@/lib/content";
import { uiStringsFor, type UiStrings } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";

const LEADING_PRICE = /^(\$\d[\d.]*)/;

/** The approved card prose opens with the price sentence; the dollar figure
 *  becomes the card's headline price and the sentence's remainder the period
 *  label, so the price is stated once per card — big where the eye lands. */
function splitPrice(body: string) {
  const figure = body.match(LEADING_PRICE)?.[1] ?? "";
  let end = body.indexOf(". ");
  if (end === -1) end = body.length;
  else end += 1;
  const first = body.slice(0, end);
  const term = figure
    ? first.slice(figure.length).replace(/^[,\s—–-]+/, "").replace(/[.\s]+$/, "")
    : "";
  return { figure, term, rest: body.slice(end).trim() };
}

function PlanCards({ section, t }: { section: PageSection; t: UiStrings }) {
  const plans = section.items ?? [];
  return (
    <div className="plan-grid">
      {plans.map((item) => {
        const price = splitPrice(item.body);
        const featured = /save\s+\d+%/.test(price.term);
        return (
          <article key={item.title} className="plan-card" data-featured={featured ? "" : undefined}>
            <h3 className="plan-name">{item.title}</h3>
            <p className="plan-price">
              <span className="plan-figure">{price.figure || "—"}</span>
              {price.term ? <span className="plan-term">{price.term}</span> : null}
            </p>
            <p className="plan-body">{inline(price.rest)}</p>
            {item.title === "Free" ? (
              <a className="ss-btn ss-btn-primary plan-cta" href="/">
                {t.scanPrimary}
              </a>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}

function ComparisonTable({ table }: { table: PageTable }) {
  const checked = table.lastCheckedAt
    ? new Date(`${table.lastCheckedAt}T00:00:00Z`).toLocaleDateString("en-US", {
        timeZone: "UTC",
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : undefined;
  return (
    <figure className="ss-table-wrap">
      <div className="ss-scroll">
        <table className="ss-table">
          <caption className="ss-only">{table.caption}</caption>
          <thead>
            <tr>
              <th scope="col" className="ss-only">Plan</th>
              {table.columns.map((column) => (
                <th key={column} scope="col">{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row) => (
              <tr key={row.recordKey ?? row.cells[0]}>
                <th scope="row">{row.cells[0]}</th>
                {row.cells.slice(1).map((cell, i) => (
                  <td key={`${row.recordKey}-${i}`}>{inline(cell)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {checked ? (
        <figcaption className="ss-table-note">
          Prices last checked <time dateTime={table.lastCheckedAt}>{checked}</time>.
        </figcaption>
      ) : null}
    </figure>
  );
}

function renderSection(section: PageSection, content: PageContent, t: UiStrings) {
  if (section.id === "plans") {
    return (
      <Section key={section.id} id={section.id} title={section.title} lead={section.body || undefined}>
        <PlanCards section={section} t={t} />
        <p className="plan-note">Sales are paused in this launch: the prices above are what the checkout will charge when it opens. The free check needs no card.</p>
      </Section>
    );
  }
  if (section.id === "comparison" && section.table) {
    return (
      <Section key={section.id} id={section.id} title={section.title} lead={section.body || undefined}>
        <ComparisonTable table={section.table} />
      </Section>
    );
  }
  return (
    <Section key={section.id} id={section.id} title={section.title} lead={section.body || undefined}>
      {inline(section.body)}
    </Section>
  );
}

export default function PricingPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const faq = content.faq ?? [];
  const lastSection = content.sections[content.sections.length - 1];
  return (
    <>
      <a className="ss-skip" href="#main">{t.skipLink}</a>
      <SiteHeader config={config} current={route} />
      <main id="main">
        <header className="page-head">
          <h1>{content.h1}</h1>
          <p className="page-lead">{inline(content.heroText)}</p>
        </header>
        {content.sections.map((section) =>
          section.id === lastSection.id && faq.length ? (
            <Section key={section.id} id={section.id} title={section.title} lead={section.body || undefined}>
              <FaqList faq={faq} />
            </Section>
          ) : (
            renderSection(section, content, t)
          ),
        )}
      </main>
      <SiteFooter config={config} />
    </>
  );
}

function FaqList({ faq }: { faq: { question: string; answer: string }[] }) {
  return <PlanFaq faq={faq} />;
}

import { Faq } from "@/components/Layout";

function PlanFaq({ faq }: { faq: { question: string; answer: string }[] }) {
  return (
    <Faq
      items={faq.map((entry) => ({
        question: entry.question,
        answer: inline(entry.answer),
        key: entry.question,
      }))}
    />
  );
}
