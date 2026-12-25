"use client";

// The copyable template text on /finance-resume-template/: the plain-text
// resume body rendered exactly as the approved copy wrote it, with one copy
// action beside it. The button reports its own state (copied / failed) in its
// label, so nothing else on the page has to change.
import { useState } from "react";

export default function TemplateCopyBlock({ text, copyLabel }: { text: string; copyLabel: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("done");
    } catch {
      setState("failed");
    }
  }

  return (
    <div className="ss-template-copy">
      <pre className="ss-template-text">{text}</pre>
      <div className="ss-action">
        <button
          type="button"
          className="ss-secondary"
          onClick={copy}
          aria-live="polite"
        >
          {state === "done" ? "Copied" : state === "failed" ? "Copy failed — select the text" : copyLabel}
        </button>
      </div>
    </div>
  );
}
