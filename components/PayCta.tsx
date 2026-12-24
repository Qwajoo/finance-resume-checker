"use client";

// The site's buy buttons. The anchor is part of the page's server-rendered
// HTML (so the checkout link exists before hydration); once the Worker's
// /api/pay/status has answered, a control that does not actually sell —
// keys not connected or sales paused — is removed from the DOM, so no
// visitor ever meets a dead checkout control. The Worker's /api/pay/checkout
// enforces the same rule server-side, whatever the page renders.
import { useEffect, useState } from "react";
import type { ReactNode } from "react";

export type PayCtaProps = {
  /** The pricing contract's tier id ("single_polish", "season_pass"). */
  plan: string;
  /** The funnel's offer id (data-shipsite-offer). */
  offer?: string;
  /** Where in the funnel this control sits (data-shipsite-moment). */
  moment?: "page" | "result" | "export" | "wait" | "limit" | "return";
  className?: string;
  children: ReactNode;
};

export default function PayCta({ plan, offer, moment = "page", className, children }: PayCtaProps) {
  const [state, setState] = useState<"unknown" | "ready" | "off">("unknown");
  useEffect(() => {
    let alive = true;
    fetch("/api/pay/status")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((s) => {
        if (alive) setState(s && s.ready && s.salesPaused === false ? "ready" : "off");
      })
      .catch(() => {
        if (alive) setState("off");
      });
    return () => {
      alive = false;
    };
  }, []);
  if (state === "off") return null;
  const params = new URLSearchParams({ plan });
  if (offer) params.set("offer", offer);
  return (
    <a
      href={`/api/pay/checkout?${params.toString()}`}
      rel="nofollow"
      data-shipsite-checkout=""
      data-product={plan}
      data-shipsite-cta=""
      data-shipsite-moment={moment}
      data-shipsite-offer={offer ?? ""}
      className={className}
    >
      {children}
    </a>
  );
}
