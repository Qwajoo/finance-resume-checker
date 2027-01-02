import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import EquityResearchPage from "./EquityResearchPage";
import IBResumeCheckerPage from "./IBResumeCheckerPage";
import PEResumeCheckerPage from "./PEResumeCheckerPage";
import FinanceResumeTemplatePage from "./FinanceResumeTemplatePage";
import IBResumeExamplePage from "./IBResumeExamplePage";
import ContactPage from "./ContactPage";
import CookiesPage from "./CookiesPage";
import PricingPage from "./PricingPage";
import PrivacyPage from "./PrivacyPage";
import RefundPage from "./RefundPage";
import TermsPage from "./TermsPage";
import FinanceResumeKeywordsPage from "./FinanceResumeKeywordsPage";
import IBCoverLetterPage from "./IBCoverLetterPage";
import FinancialAnalystResumeExamplePage from "./FinancialAnalystResumeExamplePage";
import ResumeJobDescriptionMatchPage from "./ResumeJobDescriptionMatchPage";
import CreditAnalystResumeCheckerPage from "./CreditAnalystResumeCheckerPage";
import InvestmentBankingDealSheetPage from "./InvestmentBankingDealSheetPage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/ats/": EquityResearchPage,
  "/investment-banking-resume-checker/": IBResumeCheckerPage,
  "/private-equity-resume-checker/": PEResumeCheckerPage,
  "/finance-resume-template/": FinanceResumeTemplatePage,
  "/investment-banking-resume-example/": IBResumeExamplePage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/refund/": RefundPage,
  "/terms/": TermsPage,
  "/finance-resume-keywords/": FinanceResumeKeywordsPage,
  "/investment-banking-cover-letter/": IBCoverLetterPage,
  "/financial-analyst-resume-example/": FinancialAnalystResumeExamplePage,
  "/resume-job-description-match/": ResumeJobDescriptionMatchPage,
  "/credit-analyst-resume-checker/": CreditAnalystResumeCheckerPage,
  "/investment-banking-deal-sheet-template/": InvestmentBankingDealSheetPage,
};

