"use client";

import { useEffect } from "react";
import siteConfig from "../lib/site-config.json";

type AnalyticsTags = {
  ga4?: string;
  gtm?: string;
  clarity?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string };
};

type GtagWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
};

/** Markers already appended this session, so a client re-render never
 *  double-loads a tag (the DOM check below covers hard navigations). */
const loaded = new Set<string>();

/**
 * Renders nothing. On a production build only it reads the site's
 * analyticsTags and appends each vendor's tag to the head: the vendor's
 * bootstrap runs as ordinary code in this effect, then the tag's own
 * script loads async. Never runs on a preview build, so no measurement
 * traffic is sent from previews.
 */
export default function Analytics() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    const tags = siteConfig.analyticsTags as AnalyticsTags | undefined;
    if (!tags) return;
    const head = document.head;
    const w = window as GtagWindow;

    const addScript = (src: string, marker: string, attrs?: Record<string, string>) => {
      if (loaded.has(marker)) return;
      if (head.querySelector(`script[data-analytics-tag="${marker}"]`)) {
        loaded.add(marker);
        return;
      }
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.setAttribute("data-analytics-tag", marker);
      for (const [name, value] of Object.entries(attrs ?? {})) {
        script.setAttribute(name, value);
      }
      head.appendChild(script);
      loaded.add(marker);
    };

    if (tags.ga4) {
      w.dataLayer = w.dataLayer || [];
      w.gtag = function gtag() {
        w.dataLayer!.push(arguments);
      };
      w.gtag("js", new Date());
      w.gtag("config", tags.ga4);
      addScript(
        `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tags.ga4)}`,
        "ga4",
      );
    }

    if (tags.gtm) {
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      addScript(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tags.gtm)}`, "gtm");
    }

    if (tags.clarity) {
      w.clarity =
        w.clarity ||
        function clarity(...args: unknown[]) {
          const fn = w.clarity as NonNullable<GtagWindow["clarity"]>;
          fn.q = fn.q || [];
          fn.q.push(args);
        };
      addScript(`https://www.clarity.ms/tag/${encodeURIComponent(tags.clarity)}`, "clarity");
    }

    if (tags.cloudflare) {
      addScript("https://static.cloudflareinsights.com/beacon.min.js", "cloudflare", {
        "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }),
      });
    }

    if (tags.plausible?.src) {
      try {
        const url = new URL(tags.plausible.src);
        if (url.protocol !== "https:") throw new Error("plausible src must be https");
        const attrs: Record<string, string> = {};
        if (tags.plausible.domain) attrs["data-domain"] = tags.plausible.domain;
        addScript(url.toString(), "plausible", attrs);
      } catch {
        // An invalid or non-https Plausible URL is skipped, never half-loaded.
      }
    }
  }, []);

  return null;
}
