"use client";

// The copyable template text on /finance-resume-template/: the plain-text
// resume body rendered exactly as the approved copy wrote it, with one copy
// action beside it. The button reports its own state (copied / failed) in its
// label, so nothing else on the page has to change.
import { useState } from "react";

export default function TemplateCopyBlock({
  text,
  copyLabel,
  headerNote,
}: {
  text: string;
  copyLabel: string;
  headerNote?: string;
}) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("done");
    } catch {
      setState("failed");
    }
  }

  const button = (
    <button
      type="button"
      className="ss-secondary"
      onClick={copy}
      aria-live="polite"
    >
      {state === "done" ? "Copied" : state === "failed" ? "Copy failed — select the text" : copyLabel}
    </button>
  );

  return (
    <div className="ss-template-copy">
      {headerNote ? (
        <div className="ss-template-bar">
          <span className="ss-template-note">{headerNote}</span>
          {button}
        </div>
      ) : null}
      <pre className="ss-template-text">{text}</pre>
      {headerNote ? null : <div className="ss-action">{button}</div>}
    </div>
  );
}
