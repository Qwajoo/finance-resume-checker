// The site's chrome: the header row and the footer columns every page renders.
// Pages pass the site config and the route they sit on. Every word comes from
// lib/ui-strings.ts or lib/site-config.json — this file writes none itself.
import { Brand, Footer, Header } from "@/components/Layout";
import type { Route, SiteConfig } from "@/lib/site-config";
import { fill, uiStringsFor } from "@/lib/ui-strings";

export function SiteHeader({ config, current }: { config: SiteConfig; current?: Route | string }) {
  const t = uiStringsFor(config.language);
  const currentHref = typeof current === "string" ? current : current?.path;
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
        <a key={item.href} href={item.href} aria-current={currentHref === item.href ? "page" : undefined}>
          {item.label}
        </a>
      ))}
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
