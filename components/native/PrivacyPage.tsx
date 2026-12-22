// /privacy/: the privacy policy as a plain readable document in the site's
// system (role: legal). The approved copy renders verbatim from
// content/privacy.json; no imagery, one heading style.
import LegalDoc from "./LegalDoc";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { inline } from "@/components/Layout";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";

export default function PrivacyPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <a className="ss-skip" href="#main">
        {t.skipLink}
      </a>
      <SiteHeader config={config} current={route} />
      <main id="main">
        <header className="page-head">
          <h1>{content.h1}</h1>
          <p className="page-lead">{inline(content.heroText)}</p>
        </header>
        <LegalDoc content={content} />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
