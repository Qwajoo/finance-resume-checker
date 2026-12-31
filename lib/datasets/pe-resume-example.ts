// Synthetic Maya Chen resume pair used by the private equity resume checker.
// Both drafts share one contact block, headings and date style; only the bullet
// openings, numbers and PE terminology change, so the 12-rule re-check shows a
// genuine before/after delta rather than a changed file format.

export const PE_BEFORE_BULLETS = [
  "Responsible for screening inbound deal flow in industrial services, reviewing information memoranda and summarizing market size, customer concentration and margin findings for senior team members.",
  "Worked on a financial model for a $185M industrial distribution acquisition, testing financing assumptions, exit multiples and downside headroom under base and stress scenarios.",
  "Assisted with internal approval memorandum sections and coordinated third-party commercial and accounting diligence workstreams and advisor follow-up lists.",
  "Helped with quarterly company board packs and tracked monthly KPI reporting across revenue growth, gross margin and working capital balances.",
  "Involved in reviewing outbound acquisition targets in the DACH region and updating pipeline trackers and contact logs for weekly partner meetings.",
  "Tasked with peer valuation tables and transaction benchmarks and helped keep virtual data room indexes, Q&A logs and document folders organized.",
  "Supported preparation of pages of client pitch materials and internal market updates for live and speculative sell-side discussions across Europe.",
];

export const PE_AFTER_BULLETS = [
  "Screened 45+ inbound deal sourcing opportunities and shortlisted 6 platform targets for partner review, tightening screening criteria to EBITDA margins above 15%.",
  "Built the LBO operating and debt model for a $185M industrial distribution buyout, structuring a 4.5x leverage case and 18% base-case IRR with downside sensitivities.",
  "Authored commercial and market sections of a 45-page investment committee memorandum recommending a $310M equity commitment after coordinating due diligence across three advisors.",
  "Led quarterly portfolio monitoring across 4 holdings, isolating pricing and procurement value creation initiatives that lifted EBITDA margin by 220 bps.",
  "Sourced and triaged 60+ proprietary targets through sector mapping and founder outreach, building a qualified acquisition pipeline for two portfolio platforms.",
  "Modelled 20 comparable companies and 14 precedent transactions to frame valuation ranges presented in three investment committee meetings.",
  "Prepared 25 pages of pitch book and board materials for live transactions, cutting weekly pipeline and reporting preparation time by 35%.",
];

function buildResume(bullets: readonly string[], skills: string): string {
  const buyout = bullets.slice(0, 4);
  const advisory = bullets.slice(4, 7);
  return [
    "MAYA CHEN",
    "New York, NY | (555) 014-8821 | maya.chen@example.com | linkedin.com/in/mayachen",
    "Summary",
    "Private equity associate with three years of buy-side investing experience at a $2.4 billion middle-market fund covering industrial services, distribution and niche manufacturing platforms, plus two years of M&A execution at a global investment bank.",
    "Work Experience",
    "Northbridge Capital — Private Equity Associate | Jul 2024 – Present",
    ...buyout.map((line) => `- ${line}`),
    "Bancroft Advisory — M&A Analyst | Jul 2022 – Jun 2024",
    ...advisory.map((line) => `- ${line}`),
    "Education",
    "Wharton School, University of Pennsylvania — B.S. in Economics | Sep 2018 – May 2022",
    "Skills",
    skills,
  ].join("\n");
}

export const PE_SAMPLE_RESUME = buildResume(
  PE_BEFORE_BULLETS,
  "Excel, PowerPoint, financial modelling, valuation, market research, data room administration",
);
export const PE_SAMPLE_REVISED_RESUME = buildResume(
  PE_AFTER_BULLETS,
  "LBO modelling, comparable companies, precedent transactions, due diligence, investment committee materials, portfolio monitoring",
);

export const PE_DEAL_LIFECYCLE_ROWS = [
  {
    stage: "Sourcing and screening",
    before: PE_BEFORE_BULLETS[0],
    after: PE_AFTER_BULLETS[0],
  },
  {
    stage: "Valuation and LBO modelling",
    before: PE_BEFORE_BULLETS[1],
    after: PE_AFTER_BULLETS[1],
  },
  {
    stage: "Diligence and IC memo",
    before: PE_BEFORE_BULLETS[2],
    after: PE_AFTER_BULLETS[2],
  },
  {
    stage: "Execution and closing",
    before: PE_BEFORE_BULLETS[5],
    after: PE_AFTER_BULLETS[6],
  },
  {
    stage: "Portfolio monitoring",
    before: PE_BEFORE_BULLETS[3],
    after: PE_AFTER_BULLETS[3],
  },
];
