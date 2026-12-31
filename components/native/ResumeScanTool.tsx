"use client";

// The resume scan tool, shared by the home page and the site's tool_variant
// pages: the visitor drops a PDF or DOCX; lib/ats parses it in the browser and
// grades it against the 12 rules the site publishes; the marksheet is the
// picture of the result. Every word the tool writes comes from
// lib/ui-strings.ts. The page passes `defaultRole` to preset the Target role
// select — the IB tool_variant page presets the investment banking lexicon;
// the home page leaves the select on General.
import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, DragEvent, FormEvent, MouseEvent } from "react";
import {
  Dropzone,
  Field,
  Fields,
  PrimaryAction,
  ToolFrame,
} from "@/components/Layout";
import {
  ROLES,
  scanResume,
  type Band,
  type RuleFinding,
  type RuleId,
  type ScanOutcome,
} from "@/lib/ats/rules";
import { fill, type UiStrings } from "@/lib/ui-strings";
import { OfferCard, type PaywallOffer } from "@/components/Paywall";
import { scanResumeText, PE_ROLE } from "@/lib/ats/rules";

type ReportOutcome = Extract<ScanOutcome, { kind: "report" }>;
type UnscannableOutcome = Extract<ScanOutcome, { kind: "unscannable" }>;
type ErrorOutcome = Extract<ScanOutcome, { kind: "error" }>;

const ERROR_CODES: Record<ErrorOutcome["code"], string> = {
  unsupported: "unsupported_format",
  "too-large": "too_large",
  unreadable: "unreadable",
};

const ERROR_TITLES: Record<ErrorOutcome["code"], (t: UiStrings) => string> = {
  unsupported: (t) => t.errorUnsupportedTitle,
  "too-large": (t) => t.errorTooLargeTitle,
  unreadable: (t) => t.errorUnreadableTitle,
};

const ERROR_BODIES: Record<ErrorOutcome["code"], (t: UiStrings) => string> = {
  unsupported: (t) => t.errorUnsupported,
  "too-large": (t) => t.errorTooLarge,
  unreadable: (t) => t.errorUnreadable,
};

function ruleTitle(id: RuleId, t: UiStrings): string {
  switch (id) {
    case "machine-readable":
      return t.ruleMachineReadable;
    case "headings":
      return t.ruleHeadings;
    case "single-column":
      return t.ruleSingleColumn;
    case "no-tables":
      return t.ruleNoTables;
    case "contact-body":
      return t.ruleContactBody;
    case "dates":
      return t.ruleDates;
    case "one-page":
      return t.ruleOnePage;
    case "fonts":
      return t.ruleFonts;
    case "no-images":
      return t.ruleNoImages;
    case "verbs":
      return t.ruleVerbs;
    case "quantified":
      return t.ruleQuantified;
    case "keywords":
      return t.ruleKeywords;
  }
}

function ruleFix(id: RuleId, t: UiStrings): string {
  switch (id) {
    case "machine-readable":
      return t.fixMachineReadable;
    case "headings":
      return t.fixHeadings;
    case "single-column":
      return t.fixSingleColumn;
    case "no-tables":
      return t.fixNoTables;
    case "contact-body":
      return t.fixContactBody;
    case "dates":
      return t.fixDates;
    case "one-page":
      return t.fixOnePage;
    case "fonts":
      return t.fixFonts;
    case "no-images":
      return t.fixNoImages;
    case "verbs":
      return t.fixVerbs;
    case "quantified":
      return t.fixQuantified;
    case "keywords":
      return t.fixKeywords;
  }
}

function bandName(band: Band, t: UiStrings): string {
  switch (band) {
    case "ready":
      return t.bandReady;
    case "close":
      return t.bandClose;
    case "fixable":
      return t.bandFixable;
    case "rebuild":
      return t.bandRebuild;
  }
}

const titleCase = (value: string) => value.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
const shortList = (items: string[], limit = 4) => items.slice(0, limit).map(titleCase).join(", ");

/** One honest line of what the rule saw in this resume. */
function evidence(rule: RuleFinding, t: UiStrings): string {
  const c = rule.counts;
  switch (rule.id) {
    case "machine-readable":
      return fill(t.evWords, { words: c.words ?? 0 });
    case "headings":
      return rule.passed
        ? fill(t.evHeadingsFound, { list: shortList(rule.found) })
        : t.evHeadingsNone;
    case "single-column":
      return rule.passed
        ? t.evColumnsClear
        : fill(t.evColumnsFound, { n: c.columnRows || c.docxColumns || 0 });
    case "no-tables":
      return rule.passed ? t.evTablesClear : fill(t.evTablesFound, { n: c.tables ?? 0 });
    case "contact-body":
      if (rule.passed) return t.evContactOk;
      return c.headerOnly
        ? t.evContactHeader
        : fill(t.evContactMissing, { list: rule.missing.join(", ") });
    case "dates":
      if (rule.found.length === 0) return t.evDatesNone;
      return rule.passed
        ? fill(t.evDatesOne, { list: rule.found.join(", ") })
        : fill(t.evDatesMixed, { list: rule.found.join(", ") });
    case "one-page":
      if ((c.pages ?? 1) > 1) return fill(t.evLengthLong, { pages: c.pages ?? 1 });
      return rule.passed
        ? fill(t.evLengthOk, { words: c.words ?? 0, pages: c.pages ?? 1 })
        : fill(t.evLengthThin, { words: c.words ?? 0 });
    case "fonts":
      if (rule.missing.length) return fill(t.evFontsBad, { list: rule.missing.join(", ") });
      if ((c.fonts ?? 0) === 0) return t.evFontsNone;
      return fill(t.evFontsOk, { list: rule.found.join(", ") });
    case "no-images":
      return rule.passed ? t.evImagesOk : fill(t.evImagesFound, { n: c.images ?? 0 });
    case "verbs":
      if ((c.bullets ?? 0) === 0) return t.evVerbsFew;
      return rule.passed
        ? fill(t.evVerbsOk, { bullets: c.bullets ?? 0, strong: c.strongVerbs ?? 0 })
        : fill(t.evVerbsWeak, { bullets: c.bullets ?? 0, strong: c.strongVerbs ?? 0 });
    case "quantified":
      return rule.passed
        ? fill(t.evQuantOk, { n: c.metrics ?? 0, list: rule.found.join(", ") })
        : t.evQuantNone;
    case "keywords":
      return rule.passed
        ? fill(t.evKeywordsOk, { n: c.keywords ?? 0, list: rule.found.join(", ") })
        : fill(t.evKeywordsFew, { n: c.keywords ?? 0 });
  }
}

/** The machine-readable twin of the sheet, in the collapsed details. */
function reportJson(outcome: ReportOutcome, t: UiStrings) {
  const { report } = outcome;
  return {
    file: outcome.fileName,
    score: report.score,
    band: report.band,
    words: report.words,
    pages: report.pages,
    rules: report.rules.map((rule) => ({
      id: rule.id,
      title: ruleTitle(rule.id, t),
      passed: rule.passed,
      points: rule.passed ? rule.points : 0,
      of: rule.points,
      evidence: evidence(rule, t),
      fix: rule.passed ? null : ruleFix(rule.id, t),
    })),
    findings: report.rules
      .filter((rule) => !rule.passed)
      .map((rule) => ({
        rule: rule.id,
        title: ruleTitle(rule.id, t),
        finding: evidence(rule, t),
        fix: ruleFix(rule.id, t),
      })),
  };
}

function Mark({ passed }: { passed: boolean }) {
  return passed ? (
    <svg className="mark" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      <path
        d="M3 8.5 6.5 12 13 4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ) : (
    <svg className="mark mark-fail" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      <path d="m4 4 8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

function ReportSheet({ outcome, t }: { outcome: ReportOutcome; t: UiStrings }) {
  const report = outcome.report;
  const failed = report.rules.filter((rule) => !rule.passed);
  const jsonUrl = useMemo(
    () =>
      URL.createObjectURL(
        new Blob([JSON.stringify(reportJson(outcome, t), null, 2)], { type: "application/json" }),
      ),
    [outcome, t],
  );
  useEffect(() => () => URL.revokeObjectURL(jsonUrl), [jsonUrl]);
  return (
    <article className="sheet">
      <header className="sheet-head">
        <h3 className="sheet-title">{t.resultTitle}</h3>
        <p className="sheet-stamp" data-band={report.band}>
          <span className="sheet-score">{report.score}</span>
          <span className="sheet-of">/100</span>
          <span className="sheet-band">{bandName(report.band, t)}</span>
        </p>
      </header>
      <p className="sheet-file">{fill(t.resultFileLine, { name: outcome.fileName, words: report.words })}</p>
      <p className="sheet-summary">
        {failed.length === 0
          ? t.resultAllClear
          : fill(t.resultSummary, { failed: failed.length, total: report.rules.length })}
      </p>
      <div className="marksheet-scroll">
        <ol className="marksheet">
          {report.rules.map((rule) => (
            <li key={rule.id} data-passed={rule.passed ? "" : undefined}>
              <Mark passed={rule.passed} />
              <div className="marksheet-copy">
                <p className="marksheet-rule">
                  <span className={rule.passed ? undefined : "marksheet-fail"}>{ruleTitle(rule.id, t)}</span>
                  <span className="marksheet-points">
                    {fill(t.resultPoints, { points: rule.passed ? rule.points : 0 })}
                  </span>
                </p>
                <p className="marksheet-evidence">{evidence(rule, t)}</p>
                {rule.passed ? null : (
                  <p className="marksheet-fix">
                    <strong>{t.resultFixLabel}</strong> {ruleFix(rule.id, t)}
                  </p>
                )}
              </div>
              <span className="marksheet-state" data-passed={rule.passed ? "" : undefined}>
                {rule.passed ? t.resultPass : t.resultFail}
              </span>
            </li>
          ))}
        </ol>
      </div>
      <p className="sheet-device">{t.resultOnDevice}</p>
      <details className="sheet-json">
        <summary>{t.resultJson}</summary>
        <pre>
          <code>{JSON.stringify(reportJson(outcome, t), null, 2)}</code>
        </pre>
      </details>
      <p className="sheet-actions">
        <a className="sheet-download" data-shipsite-export="json" download="finance-resume-report.json" href={jsonUrl}>
          {t.resultDownload}
        </a>
      </p>
    </article>
  );
}

function UnscannableSheet({ outcome, t }: { outcome: UnscannableOutcome; t: UiStrings }) {
  return (
    <article className="sheet sheet-issue">
      <h3 className="sheet-title">{t.unscannableTitle}</h3>
      <p>{fill(t.errorNoText, { name: outcome.fileName })}</p>
      <p className="marksheet-fix">
        <strong>{t.resultFixLabel}</strong> {t.fixMachineReadable}
      </p>
      <p className="sheet-device">{t.resultOnDevice}</p>
    </article>
  );
}

function ErrorSheet({ outcome, t }: { outcome: ErrorOutcome; t: UiStrings }) {
  return (
    <article className="sheet sheet-issue">
      <h3 className="sheet-title">{ERROR_TITLES[outcome.code](t)}</h3>
      <p>{fill(ERROR_BODIES[outcome.code](t), { name: outcome.fileName })}</p>
      <p className="sheet-device">{t.resultOnDevice}</p>
    </article>
  );
}

const tick = (ms: number) => new Promise<void>((resolve) => {
  setTimeout(resolve, ms);
});

export default function ResumeScanTool({
  defaultRole = "",
  t,
  peContext = false,
  sampleText = "",
  revisedSampleText = "",
}: {
  defaultRole?: string;
  t: UiStrings;
  peContext?: boolean;
  sampleText?: string;
  revisedSampleText?: string;
}) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [role, setRole] = useState(defaultRole || (peContext ? PE_ROLE : ""));
  const [draftText, setDraftText] = useState("");
  const [startScore, setStartScore] = useState<number | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<{ pct: number; label: string } | null>(null);
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);
  // The result-position offer only shows while the Worker actually sells:
  // /api/pay/status must report this project's products (test checkout on the
  // preview, live on production). Until hydration answers, no checkout is
  // drawn, so an unconnected Worker never shows a dead buy button.
  const [salesReady, setSalesReady] = useState(false);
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
    return () => {
      alive = false;
    };
  }, []);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<File | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);

  const ready = Boolean(fileName) && !busy;
  const state = busy
    ? ("working" as const)
    : outcome === null
      ? ("idle" as const)
      : outcome.kind === "report"
        ? ("success" as const)
        : outcome.kind === "unscannable"
          ? ("result" as const)
          : ("error" as const);
  const errorCode = outcome?.kind === "error" ? ERROR_CODES[outcome.code] : undefined;

  const applyFile = (file: File) => {
    fileRef.current = file;
    setFileName(file.name);
    setOutcome(null);
    setStartScore(null);
    setDraftText("");
  };

  const onChoose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) applyFile(file);
  };

  const runScan = async () => {
    const file = fileRef.current;
    if (!file) return;
    setBusy(true);
    setOutcome(null);
    setStage({ pct: 15, label: t.progressReading });
    try {
      await tick(220);
      const bytes = new Uint8Array(await file.arrayBuffer());
      setStage({ pct: 55, label: t.progressExtracting });
      await tick(240);
      setStage({ pct: 85, label: t.progressScoring });
      const result = await scanResume(file.name, bytes, role || undefined);
      setStage({ pct: 100, label: t.progressScoring });
      setOutcome(result);
      if (result.kind === "report") {
        setStartScore(result.report.score);
        if (peContext && result.text) setDraftText(result.text);
      }
      setBusy(false);
      setTimeout(() => setStage(null), 400);
      resultRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    } catch {
      setBusy(false);
      setStage(null);
      setOutcome({ kind: "error", code: "unreadable", fileName: file.name });
    }
  };

  const onScanClick = () => {
    if (busy) return;
    if (!fileRef.current) {
      // Not ready: the press answers by pointing at the first empty input.
      inputRef.current?.focus();
      inputRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    void runScan();
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onScanClick();
  };

  const runDraftCheck = (text: string, resetBaseline = false) => {
    if (text.trim().length < 40) return;
    const result = scanResumeText(text, role || undefined);
    setOutcome(result);
    if (result.kind === "report" && (resetBaseline || startScore === null)) {
      setStartScore(result.report.score);
    }
  };

  const onLoadExample = () => {
    if (!sampleText) return;
    fileRef.current = null;
    setFileName(null);
    setDraftText(sampleText);
    runDraftCheck(sampleText, true);
  };

  const onLoadRevisedExample = () => {
    if (!revisedSampleText) return;
    setDraftText(revisedSampleText);
    runDraftCheck(revisedSampleText);
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (event.dataTransfer.types.includes("Files")) setOver(true);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setOver(false);
    const file = event.dataTransfer.files?.[0];
    if (file) applyFile(file);
  };

  // The whole upload area opens the picker: the cursor says clickable, so a click anywhere in it
  // (not on the choose-file label, which does it natively) must reach the file input.
  const onAreaClick = (event: MouseEvent<HTMLDivElement>) => {
    if (busy) return;
    if ((event.target as HTMLElement).closest("label")) return;
    inputRef.current?.click();
  };

  const primaryLabel = busy ? t.scanWorking : ready ? t.scanPrimary : t.scanNotReady;

  // The PRD's result-position offer: the entry plan's checkout straight from
  // the marksheet, the Season Pass beside it as the comparison (never the
  // primary button here). The words come from the ui-strings above; the
  // checkout link is the pricing contract's own.
  const resultOffer: PaywallOffer = {
    id: "single-polish",
    tierId: "single-polish",
    button: t.offerButton,
    terms: t.offerTerms,
    href: "/api/pay/checkout?plan=single-polish",
  };

  const fileInput = (
    <input
      ref={inputRef}
      type="file"
      name="resume"
      data-tool-input="resume"
      accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      className="ss-file-input"
      onChange={onChoose}
    />
  );

  const scanForm = (
    <form noValidate onSubmit={onSubmit} className="ss-form-contents" aria-busy={busy || undefined}>
      <div className="ss-drop-wrap" onClick={onAreaClick} onDragOver={onDragOver} onDragLeave={() => setOver(false)} onDrop={onDrop}>
        <Dropzone over={over} file={fileInput} choose={fileName ? t.replaceFile : t.chooseFile}>
          {busy && stage ? (
            <div className="ss-progress">
              <div
                className="ss-progress-track"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={stage.pct}
                aria-label={stage.label}
              >
                <div className="ss-progress-fill" style={{ width: `${stage.pct}%` }} />
              </div>
              <p className="ss-progress-stage">{stage.label}</p>
            </div>
          ) : (
            <div className="ss-drop-copy">
              <p className="ss-drop-title">{fileName ?? t.dropTitle}</p>
              <p className="ss-drop-hint">{t.dropHint}</p>
            </div>
          )}
        </Dropzone>
      </div>
      <div className="capability-actions" data-jtbd-action="scan-resume">
        <PrimaryAction
          className="primary"
          aria-disabled={ready ? undefined : true}
          aria-busy={busy || undefined}
          onClick={onScanClick}
        >
          {primaryLabel}
        </PrimaryAction>
      </div>
      <Fields>
        <Field className="ss-role-row" label={t.roleLabel} htmlFor="scan-role">
          <select
            id="scan-role"
            name="role"
            data-tool-input="role"
            value={role}
            onChange={(event) => setRole(event.target.value)}
          >
            <option value="">{t.roleGeneral}</option>
            {peContext && !ROLES.includes(PE_ROLE) ? <option value={PE_ROLE}>{PE_ROLE}</option> : null}
            {ROLES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </Field>
      </Fields>
    </form>
  );

  const result = outcome ? (
    <div ref={resultRef} data-tool-output aria-live="polite">
      {outcome.kind === "report" ? <ReportSheet outcome={outcome} t={t} /> : null}
      {outcome.kind === "report" && salesReady ? (
        <OfferCard
          moment="result"
          offer={resultOffer}
          title={t.offerResultTitle}
          bullets={[t.offerBullet1, t.offerBullet2, t.offerBullet3]}
          workaround={t.offerCompare}
        />
      ) : null}
      {outcome.kind === "unscannable" ? <UnscannableSheet outcome={outcome} t={t} /> : null}
      {outcome.kind === "error" ? <ErrorSheet outcome={outcome} t={t} /> : null}
    </div>
  ) : null;

  return (
    <div data-capability="finance-resume-ats-scan" data-operation="scan" data-state={state}>
      <ToolFrame
        id="scan"
        label={t.ariaTool}
        state={state}
        error={errorCode}
        input={scanForm}
        result={result}
      />
      {peContext ? (
        <div className="pe-editor-panel">
          <div className="pe-sample-row">
            <button type="button" className="pe-sample-btn" onClick={onLoadExample}>
              {t.peLoadSample}
            </button>
          </div>
          {draftText ? (
            <section className="pe-editor" aria-label={t.peEditorTitle}>
              <h3>{t.peEditorTitle}</h3>
              <p>{t.peEditorHint}</p>
              {startScore !== null && outcome?.kind === "report" ? (
                <p className="pe-score-compare" data-pe-score-compare>
                  <span>
                    {t.peScoreStart}: <strong>{startScore}</strong>
                  </span>
                  <span>
                    {t.peScoreLatest}: <strong>{outcome.report.score}</strong>
                  </span>
                  <span>
                    {t.peScoreDelta}:{" "}
                    <strong>
                      {outcome.report.score - startScore > 0
                        ? `+${outcome.report.score - startScore}`
                        : outcome.report.score - startScore}
                    </strong>
                  </span>
                </p>
              ) : null}
              <Field label={t.peEditorLabel} htmlFor="pe-revise-text">
                <textarea
                  id="pe-revise-text"
                  rows={12}
                  value={draftText}
                  onChange={(event) => setDraftText(event.target.value)}
                  data-tool-input="pe-revise"
                />
              </Field>
              <div className="pe-editor-buttons">
                {revisedSampleText ? (
                  <button type="button" className="pe-sample-btn" onClick={onLoadRevisedExample}>
                    {t.peApplyRevised}
                  </button>
                ) : null}
                <PrimaryAction className="primary" onClick={() => runDraftCheck(draftText)}>
                  {t.peRecheck}
                </PrimaryAction>
              </div>
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
