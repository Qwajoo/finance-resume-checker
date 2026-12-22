// /contact/: the working message form is the page's first thing (role:
// contact). Beside it, what to write about; below, what this site cannot
// help with. Every word renders from content/contact.json or
// lib/ui-strings.ts; the form posts to the site's own Worker, which stores
// the message in its database and the status line reports whether it landed.
"use client";

import { useState, type FormEvent } from "react";
import { Section, inline } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor, type UiStrings } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";

type Item = { title: string; body: string };
type ContactSection = { id: string; title: string; body: string; items?: Item[] };

function Items({ items }: { items: Item[] }) {
  return (
    <div className="points">
      {items.map((item) => (
        <div key={item.title} className="point">
          <h3>{item.title}</h3>
          <p>{inline(item.body)}</p>
        </div>
      ))}
    </div>
  );
}

function ContactForm({ t }: { t: UiStrings }) {
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get("email") ?? "").trim();
    const message = String(data.get("message") ?? "").trim();
    if (!email || !message) {
      setStatus({ ok: false, text: t.contactMissing });
      return;
    }
    setSending(true);
    setStatus(null);
    try {
      const response = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: String(data.get("name") ?? "").trim(),
          email,
          message,
        }),
      });
      const answer = (await response.json().catch(() => null)) as { ok?: boolean } | null;
      if (response.ok && answer?.ok) {
        setStatus({ ok: true, text: t.contactSent });
        form.reset();
      } else {
        setStatus({ ok: false, text: t.contactFailed });
      }
    } catch {
      setStatus({ ok: false, text: t.contactFailed });
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="contact-panel" data-shipsite-contact onSubmit={submit} noValidate>
      <div className="contact-field">
        <label htmlFor="contact-name">
          {t.contactNameLabel} <span className="contact-optional" aria-hidden="true" />
        </label>
        <input id="contact-name" name="name" type="text" autoComplete="name" />
      </div>
      <div className="contact-field">
        <label htmlFor="contact-email">{t.contactEmailLabel}</label>
        <input id="contact-email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="contact-field">
        <label htmlFor="contact-message">{t.contactMessageLabel}</label>
        <textarea id="contact-message" name="message" required />
      </div>
      <button className="ss-btn ss-btn-primary contact-submit" type="submit" disabled={sending} aria-busy={sending}>
        {sending ? t.contactSending : t.contactSubmit}
      </button>
      <p className="contact-status" data-shipsite-status role="status" aria-live="polite" data-ok={status?.ok ? "" : undefined} data-error={status && !status.ok ? "" : undefined}>
        {status?.text ?? ""}
      </p>
    </form>
  );
}

export default function ContactPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const whatToWrite = content.sections.find((section) => section.id === "what-to-write") as ContactSection | undefined;
  const limits = content.sections.find((section) => section.id === "limits") as ContactSection | undefined;
  return (
    <>
      <a className="ss-skip" href="#main">
        {t.skipLink}
      </a>
      <SiteHeader config={config} current={route} />
      <main id="main">
        <article>
          <header className="page-head">
            <h1>{content.h1}</h1>
            <p className="page-lead">{inline(content.heroText)}</p>
          </header>
          <div className="contact-grid">
            <ContactForm t={t} />
            {whatToWrite ? (
              <Section id={whatToWrite.id} title={whatToWrite.title}>
                <Items items={whatToWrite.items ?? []} />
              </Section>
            ) : null}
          </div>
          {limits ? (
            <Section id={limits.id} title={limits.title}>
              <Items items={limits.items ?? []} />
            </Section>
          ) : null}
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
