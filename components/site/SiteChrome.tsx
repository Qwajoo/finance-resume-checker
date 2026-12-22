"use client";

// The site's chrome: the header row and the footer columns every page renders.
// Pages pass the site config in as a prop; the active nav item comes from
// usePathname, so aria-current never depends on a page passing its route.
// Every word comes from lib/ui-strings.ts or the config prop — this file
// writes none itself.
import { AccountArea } from "@/components/AccountArea";
import { Brand, Footer, Header } from "@/components/Layout";
import type { SiteConfig } from "@/lib/site-config";
import { fill, uiStringsFor } from "@/lib/ui-strings";
import { usePathname } from "next/navigation";

const withoutTrailingSlash = (path: string) =>
  path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;

export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath?: string }) {
  const t = uiStringsFor(config.language);
  const pathname = usePathname();
  const here = withoutTrailingSlash(currentPath ?? pathname ?? "");
  const planName = (planId: string) => {
    if (planId === "free") return t.planFree;
    if (planId.startsWith("pro_yearly")) return t.planProYearly;
    if (planId.startsWith("pro")) return t.planPro;
    if (planId.startsWith("pass")) return t.planPass;
    return planId;
  };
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
      actions={
        // Free-first launch: no account exists to sign into and nothing is for
        // sale yet, so the header carries no sign-in or checkout control.
        config.freeFirstLaunch ? undefined : (
          <AccountArea pricingHref="/pricing/" planName={planName} />
        )
      }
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
