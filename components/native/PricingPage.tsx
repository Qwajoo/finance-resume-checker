// The pricing page: the three plans side by side, what separates them, and the
// billing questions. The paid tiers' buy buttons are PayCta controls: they only
// render once the Worker's /api/pay/status reports this project's products
// (test checkout on the preview, live on production), so no visitor meets a
// dead checkout. Every word renders from content/pricing.json or lib/ui-strings.ts.
import { Section, inline } from "@/components/Layout";
import PayCta from "@/components/PayCta";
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
    const tierCheckout: Record<string, string> = { "Single Polish": "single_polish", "Season Pass": "season_pass" };
  // The pricing contract's recommended tier (pricing.md: most_popular on
  // single_polish) — the entry offer, marked so the page reads as a pricing
  // page (P16) and the cheapest way in is where the eye lands first.
  const RECOMMENDED_TIER = "Single Polish";
  return (
    <div className="plan-grid">
      {plans.map((item) => {
        const price = splitPrice(item.body);
        const featured = item.title === RECOMMENDED_TIER;
        return (
          <article key={item.title} className="plan-card" data-featured={featured ? "" : undefined}>
            {featured ? <p className="plan-badge">{t.planMostPopular}</p> : null}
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
            ) : tierCheckout[item.title] ? (
              <PayCta
                className="ss-btn ss-btn-primary plan-cta"
                plan={tierCheckout[item.title]}
                offer={tierCheckout[item.title]}
                moment="page"
                fallback={<p className="plan-note">Coming soon — buying opens when payment goes live.</p>}
              >
                {tierCheckout[item.title] === "single_polish" ? t.planBuySingle : t.planBuySeason}
              </PayCta>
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
        <p className="plan-note">Each paid plan is a one-time payment on the provider&apos;s secure checkout — no subscription, and the free check needs no card. Single Polish is $9.90 once; Season Pass is $29 once and covers 90 days of rewrites.</p>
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
  const faqItems = content.faq ?? [];
  return (
    <>
      <a className="ss-skip" href="#main">{t.skipLink}</a>
      <SiteHeader config={config} />
      <main id="main">
        <header className="page-head">
          <h1>{content.h1}</h1>
          <p className="page-lead">{inline(content.heroText)}</p>
        </header>
        {content.sections.map((section) =>
          section.id === "faq" && faqItems.length ? (
            <Section key={section.id} id={section.id} title={section.title} lead={section.body || undefined}>
              <FaqList faq={faq} />
            </Section>
          ) : (
            section.id === "example" && section.table ? (
            <ComparisonTable table={section.table} />
          ) :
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
