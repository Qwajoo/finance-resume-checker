"use client";

// The cloud bullet rewrite (frc-rewrite), the paid companion to the scan on
// the home page's paid section: the visitor pastes the bullets the scan
// flagged, picks the desk they are targeting, and the Worker's rewriter
// returns them in institutional wording. The scan above stays on-device and
// free; this one is honest about needing a plan (401/402 are states, not
// errors to hide). Every word comes from lib/ui-strings.ts.
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Field, PrimaryAction, ToolFrame } from "@/components/Layout";
import { fill, type UiStrings } from "@/lib/ui-strings";
import { OfferCard, type PaywallOffer } from "@/components/Paywall";

type Rewrite = { original: string; rewritten: string; rule: string };
type Fail =
  | { kind: "auth" }
  | { kind: "quota" }
  | { kind: "key" }
  | { kind: "toolong" }
  | { kind: "generic" };

const INDUSTRY_OPTIONS = [
  { value: "ib", labelKey: "rewriteIb" },
  { value: "pe", labelKey: "rewritePe" },
  { value: "hf", labelKey: "rewriteHf" },
  { value: "quant", labelKey: "rewriteQuant" },
] as const;

const industryLabel = (value: string, t: UiStrings): string => {
  switch (value) {
    case "pe": return t.rewritePe;
    case "hf": return t.rewriteHf;
    case "quant": return t.rewriteQuant;
    default: return t.rewriteIb;
  }
};

export default function RewriteTool({ t }: { t: UiStrings }) {
  const [bullets, setBullets] = useState("");
  const [industry, setIndustry] = useState("ib");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Rewrite[] | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [fail, setFail] = useState<Fail | null>(null);
  const [salesReady, setSalesReady] = useState(false);
  const [signInReady, setSignInReady] = useState(false);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);

  // Sales state, the same rule as the scan: no checkout is drawn until
  // /api/pay/status reports this project actually sells.
  useEffect(() => {
    let alive = true;
    fetch("/api/pay/status")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((s) => {
        if (alive) setSalesReady(Boolean(s && s.ready && s.salesPaused === false));
      })
      .catch(() => {
        if (alive) setSalesReady(false);
      });
    fetch("/api/auth/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => {
        if (alive) setSignInReady(Boolean(c && c.sign_in_ready));
      })
      .catch(() => {
        /* sign-in link stays hidden */
      });
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => {
        if (alive) setSignedIn(Boolean(m && m.signed_in));
      })
      .catch(() => {
        if (alive) setSignedIn(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const hasText = bullets.trim().length > 0;
  const state = busy
    ? ("working" as const)
    : fail
      ? ("error" as const)
      : result
        ? ("success" as const)
        : ("idle" as const);
  const errorCode = fail?.kind === "toolong" ? "too_long" : fail ? fail.kind : undefined;

  const offer: PaywallOffer = {
    id: "single-polish",
    tierId: "single-polish",
    button: t.offerButton,
    terms: t.offerTerms,
    href: "/api/pay/checkout?plan=single-polish",
  };

  const jobIdRef = useRef<string>("");
  const run = async () => {
    const text = bullets.trim();
    if (!text || busy) return;
    if (!jobIdRef.current) {
      jobIdRef.current = typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    }
    setBusy(true);
    setFail(null);
    if (signedIn === false) {
      setBusy(false);
      setFail({ kind: "auth" });
      return;
    }
    try {
      const response = await fetch("/api/rewrite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resume_text: text, industry, job_id: jobIdRef.current }),
      });
      if (response.ok) {
        const data = await response.json();
        const list = Array.isArray(data?.rewrites) ? data.rewrites : [];
        if (!list.length) throw new Error("empty");
        jobIdRef.current = "";
        setResult(list);
        setRemaining(typeof data?.remaining === "number" ? data.remaining : null);
        setTimeout(
          () => resultRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
          0,
        );
      } else if (response.status === 401) {
        setFail({ kind: "auth" });
      } else if (response.status === 402) {
        setFail({ kind: "quota" });
      } else if (response.status === 503) {
        setFail({ kind: "key" });
      } else if (response.status === 413 || response.status === 422) {
        setFail({ kind: "toolong" });
      } else {
        setFail({ kind: "generic" });
      }
    } catch {
      setFail({ kind: "generic" });
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!hasText) {
      // Not ready: the press answers by pointing at the empty input.
      areaRef.current?.focus();
      return;
    }
    void run();
  };

  const failBody = fail
    ? fail.kind === "auth"
      ? t.rewriteErrorAuth
      : fail.kind === "quota"
        ? t.rewriteErrorQuota
        : fail.kind === "key"
          ? t.rewriteErrorKey
          : fail.kind === "toolong"
            ? t.rewriteErrorTooLong
            : t.rewriteErrorGeneric
    : "";

  const form = (
    <form noValidate onSubmit={onSubmit} className="ss-form-contents" aria-busy={busy || undefined}>
      <Field className="ss-rewrite-field" label={t.rewriteLabel} htmlFor="rewrite-bullets">
        <textarea
          id="rewrite-bullets"
          name="bullets"
          data-tool-input="flagged-bullets"
          ref={areaRef}
          rows={5}
          value={bullets}
          onChange={(event) => {
            setBullets(event.target.value);
            if (fail) setFail(null);
          }}
          aria-describedby="rewrite-hint"
        />
        <p className="ss-field-hint" id="rewrite-hint">{t.rewriteHint}</p>
      </Field>
      <Field className="ss-role-row" label={t.rewriteIndustryLabel} htmlFor="rewrite-industry">
        <select
          id="rewrite-industry"
          name="industry"
          data-tool-input="industry"
          value={industry}
          onChange={(event) => setIndustry(event.target.value)}
        >
          {INDUSTRY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {industryLabel(option.value, t)}
            </option>
          ))}
        </select>
      </Field>
      <div className="capability-actions" data-jtbd-action="rewrite-bullets">
        <PrimaryAction
          type="submit"
          className="primary"
          aria-disabled={hasText && !busy ? undefined : true}
          aria-busy={busy || undefined}
        >
          {busy ? t.rewriteWorking : hasText ? t.rewritePrimary : t.rewriteNotReady}
        </PrimaryAction>
      </div>
      <p className="ss-field-hint ss-rewrite-note">{t.rewriteFreeNote}</p>
    </form>
  );

  const blocked = fail?.kind === "auth" || fail?.kind === "quota";
  const output = result || fail ? (
    <div ref={resultRef} data-tool-output aria-live="polite">
      {fail ? (
        <>
          <p
            data-tool-blocker={
              fail.kind === "auth" ? "auth_required" : fail.kind === "quota" ? "quota_exhausted" : fail.kind === "key" ? "api_key_missing" : "rewrite_failed"
            }
            className="sheet-device"
            role="alert"
          >
            {failBody}
          </p>
          {fail.kind === "auth" && signedIn === false && signInReady ? (
            <p className="ss-rewrite-note">
              <a className="ss-quiet-link" href="/api/auth/google/start">
                {t.rewriteSignInLabel}
              </a>
            </p>
          ) : null}
          {blocked && salesReady ? (
            <OfferCard
              moment="limit"
              offer={offer}
              title={t.rewriteLimitTitle}
              bullets={[t.offerBullet1, t.offerBullet2]}
              workaround={t.rewriteLimitWorkaround}
            />
          ) : null}
        </>
      ) : null}
      {result ? (
        <article className="sheet sheet-report">
          <h3 className="sheet-title">{t.rewriteResultTitle}</h3>
          <ol className="rewrite-list">
            {result.map((entry, index) => (
              <li key={index} className="rewrite-pair">
                <p className="rewrite-before">{entry.original}</p>
                <p className="rewrite-after">{entry.rewritten}</p>
              </li>
            ))}
          </ol>
          {remaining !== null ? (
            <p className="sheet-device">{fill(t.rewriteRemaining, { remaining: String(remaining) })}</p>
          ) : null}
        </article>
      ) : null}
    </div>
  ) : null;

  return (
    <div data-capability="frc-rewrite" data-operation="rewrite" data-state={state}>
      <ToolFrame
        id="rewrite"
        label={t.rewriteHeading}
        state={state}
        error={errorCode}
        input={form}
        result={output}
      />
    </div>
  );
}
