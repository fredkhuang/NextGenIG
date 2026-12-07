"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { type SubmitState, submitEntry } from "./actions";

// Corrections are made from a site's popup on the map (components/correction-dialog.tsx).
type Kind = "new_site" | "tip";

const input = "w-full rounded-md border border-border-strong bg-bg px-2 py-1.5 text-sm";
const STATUSES = ["development", "construction", "commissioning", "production", "active", "delayed", "inactive", "canceled"];

export function SubmitForm({ industries }: { industries: string[] }) {
  const [kind, setKind] = useState<Kind>("new_site");
  const [state, action, pending] = useActionState<SubmitState, FormData>(submitEntry, { status: "idle" });

  if (state.status === "sent") {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="rounded-lg bg-support-subtle p-6">{state.message}</p>
        <div className="flex flex-wrap gap-3">
          <Link href="/" className="rounded-md bg-primary px-4 py-2 font-semibold text-on-primary">Back to the map</Link>
          <button type="button" onClick={() => window.location.reload()} className="rounded-md border border-primary px-4 py-2 font-semibold text-primary">
            Submit another
          </button>
        </div>
      </div>
    );
  }

  const kinds: [Kind, string, string][] = [
    ["new_site", "New site", "A startup factory, pilot or demo site we're missing"],
    ["tip", "News tip", "A link to news about a tracked company"],
  ];

  return (
    <form action={action} className="flex flex-col gap-6">
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="mb-2 font-semibold">What are you sending?</legend>
        {kinds.map(([k, title, desc]) => (
          <label key={k} className={`flex cursor-pointer flex-col rounded-lg border p-3 ${kind === k ? "border-primary bg-bg-subtle" : "border-border"}`}>
            <span className="flex items-center gap-2 font-semibold">
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} />
              {title}
            </span>
            <span className="text-sm text-muted">{desc}</span>
          </label>
        ))}
      </fieldset>

      <Group title="Company">
        <Field label={kind === "tip" ? "Company (optional)" : "Company name *"}><input name="company_name" required={kind === "new_site"} className={input} /></Field>
        {kind === "new_site" && (
          <>
            <Field label="Company website"><input name="website" type="url" placeholder="https://" className={input} /></Field>
            <Field label="Industry">
              <select name="industry" className={input} defaultValue=""><option value="">—</option>{industries.map((i) => <option key={i}>{i}</option>)}</select>
            </Field>
          </>
        )}
      </Group>

      {kind !== "tip" && (
        <Group title="Site">
          <Field label="Street address"><input name="address" className={input} /></Field>
          <Field label={kind === "new_site" ? "City *" : "City"}><input name="city" className={input} /></Field>
          <Field label="State / province"><input name="state" className={input} /></Field>
          <Field label="Country">
            <select name="country" className={input} defaultValue="United States">
              <option>United States</option><option>Canada</option><option>Mexico</option>
            </select>
          </Field>
          <Field label="Status">
            <select name="status" className={input} defaultValue=""><option value="">—</option>{STATUSES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</select>
          </Field>
          <Field label="Site type">
            <select name="site_type" className={input} defaultValue=""><option value="">—</option><option>Demo</option><option>Pilot</option><option>Full Size</option></select>
          </Field>
          <Field label="Manufacturing">
            <select name="mfg_type" className={input} defaultValue=""><option value="">—</option><option>Discrete</option><option>Process</option></select>
          </Field>
          <Field label="Square feet (initial phase)"><input name="sqft" inputMode="numeric" className={input} /></Field>
          <Field label="Investment ($ millions)"><input name="cost_mm" inputMode="decimal" className={input} /></Field>
          <Field label="Full-time jobs (initial phase)"><input name="full_time_jobs" inputMode="numeric" className={input} /></Field>
          <Field label="Production start"><input name="production_date" type="date" className={input} /></Field>
          <Field label="That date is">
            <select name="production_status" className={input} defaultValue="planned"><option value="planned">Planned</option><option value="actual">Actual</option></select>
          </Field>
        </Group>
      )}

      <Group title="Source">
        <Field label="Link to the announcement or article *" wide><input name="source_url" type="url" required placeholder="https://" className={input} /></Field>
        <Field label="Anything else we should know?" wide><textarea name="notes" rows={3} maxLength={2000} className={input} /></Field>
      </Group>

      <Group title="About you (optional)">
        <Field label="Name"><input name="submitter_name" autoComplete="name" className={input} /></Field>
        <Field label="Email, if we may follow up"><input name="submitter_email" type="email" autoComplete="email" className={input} /></Field>
      </Group>

      {/* Honeypot for bots; hidden from people and assistive tech */}
      <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>Company fax<input name="company_fax" tabIndex={-1} autoComplete="off" /></label>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="rounded-md bg-primary px-4 py-2 font-semibold text-on-primary disabled:opacity-60">
          {pending ? "Sending…" : "Send for review"}
        </button>
        {state.status === "error" && <p role="alert" className="text-sm text-accent-fill">{state.message}</p>}
      </div>
    </form>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="grid gap-3 sm:grid-cols-2">
      <legend className="mb-1 font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}

function Field({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return <label className={`flex flex-col gap-1 text-sm ${wide ? "sm:col-span-2" : ""}`}><span className="font-medium">{label}</span>{children}</label>;
}
