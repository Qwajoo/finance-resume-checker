"use client";

// The site's buy buttons. A checkout control only shows when the Worker
// actually sells (its /api/pay/status answers ready with this project's
// products): on the preview that is the test checkout, on production the live
// one — and where the owner has not connected payment keys yet, nothing
// renders, so no visitor ever meets a dead checkout control.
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
  /** Shown in place of the buy control when the Worker is not selling yet (no live keys, sales paused). */
  fallback?: ReactNode;
};

export default function PayCta({ plan, offer, moment = "page", className, children, fallback }: PayCtaProps) {
  const [state, setState] = useState<"loading" | "ready" | "off">("loading");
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
  if (state === "off" && fallback) return <>{fallback}</>;
  if (state !== "ready") return null;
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
