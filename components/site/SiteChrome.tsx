"use client";

// The site's chrome: the header row and the footer columns every page renders.
// Pages pass the site config in as a prop; the active nav item comes from
// usePathname, so aria-current never depends on a page passing its route.
// Every word comes from lib/ui-strings.ts or the config prop — this file
// writes none itself.
import { Brand, Footer, Header } from "@/components/Layout";
import type { SiteConfig } from "@/lib/site-config";
import { fill, uiStringsFor, type UiStrings } from "@/lib/ui-strings";
import { AccountArea } from "@/components/AccountArea";
import { usePathname } from "next/navigation";

const withoutTrailingSlash = (path: string) =>
  path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;

/** The account area's words, from the strings (the file writes none itself). */
function accountLabels(t: UiStrings) {
  return {
    google: t.accountGoogle,
    email: t.accountEmail,
    emailLink: t.accountEmailLink,
    sent: t.accountSent,
    retry: t.accountRetry,
    close: t.accountClose,
    signIn: t.accountSignIn,
    comingSoon: t.accountComingSoon,
    signOut: t.accountSignOut,
    upgrade: t.accountUpgrade,
    account: t.accountLabel,
    plan: (name: string) => fill(t.accountPlan, { plan: name }),
  };
}

/** The tier id a session carries, mapped to its plan name from the strings. */
const planNameFor = (t: UiStrings) => (id: string) =>
  id === "single_polish" ? t.planPro : id === "season_pass" ? t.planProYearly : t.planFree;

export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath?: string }) {
  const t = uiStringsFor(config.language);
  const pathname = usePathname();
  const here = withoutTrailingSlash(currentPath ?? pathname ?? "");
  return (
    <Header
      brand={
        <Brand
          name={config.brandName}
          logo={
            config.brandLogo ? (
              <img src={config.brandLogo} alt="" width={26} height={26} />
            ) : undefined
          }
        />
      }
      links={config.nav.map((item) => (
        <a
          key={item.href}
          href={item.href}
          aria-current={here === withoutTrailingSlash(item.href) ? "page" : undefined}
        >
          {item.label}
        </a>
      ))}
      // Sign-in is live (the Google keys are bound on both Workers; GET
      // /api/auth/config answers sign_in_ready): the account area sits at the
      // row's right end, and the phone menu lists the same account as a column.
      actions={
        <AccountArea labels={accountLabels(t)} planName={planNameFor(t)} pricingHref="/pricing/" />
      }
      // The second-level menu holds the guide pages that do not fit the row.
      // The owner (2026): its label is "Guides" and it carries no sign-in
      // controls — the account area lives at the row's right end only.
      group={{ label: t.accountGroupLabel, links: [] }}
      menuLabel={t.menuLabel}
    />
  );
}

export function SiteFooter({ config }: { config: SiteConfig }) {
  const t = uiStringsFor(config.language);
  const groups = config.footerGroups ?? [];
  return (
    <Footer
      smallprint={
        <>
          {config.footerNote ? <p>{config.footerNote}</p> : null}
          <p>{fill(t.footerCopyright, { year: String(new Date().getFullYear()) })}</p>
        </>
      }
    >
      {groups.map((group) => (
        <div key={group.title} className="ss-footer-group">
          <h3>{group.title}</h3>
          <ul>
            {group.links.map((link) => (
              <li key={link.href}>
                <a href={link.href}>{link.label}</a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Footer>
  );
}
