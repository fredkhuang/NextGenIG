"use client";

import { useActionState, useEffect, useRef } from "react";
import { type SubmitState, submitEntry } from "@/app/submit/actions";
import type { MapSite } from "@/lib/public-data";

const input = "w-full rounded-md border border-border-strong bg-bg px-2 py-1.5 text-sm";
const STATUSES = ["development", "construction", "commissioning", "production", "active", "delayed", "inactive", "canceled"];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** "Suggest a correction" over the map: a modal dialog for one site, sent to the review queue. */
export function CorrectionDialog({ site, onClose }: { site: MapSite; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, action, pending] = useActionState<SubmitState, FormData>(submitEntry, { status: "idle" });

  // No close() in cleanup: closing fires onClose, which would unmount the dialog straight after the
  // dev-mode double effect run. Unmounting removes the element (and its modal state) anyway.
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  const place = [site.city, site.state].filter(Boolean).join(", ");
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose(); }} // click on the backdrop
      aria-labelledby="correction-title"
      className="m-auto w-[min(40rem,calc(100vw-2rem))] rounded-lg bg-bg p-0 text-fg shadow-xl backdrop:bg-black/40"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <header className="flex items-start gap-3 border-b border-border px-5 py-4">
          <div className="flex-1">
            <h2 id="correction-title" className="text-xl text-primary">Suggest a correction</h2>
            <p className="text-sm text-muted">{site.company} · {place}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md px-2 text-2xl leading-none text-muted hover:text-fg">×</button>
        </header>

        {state.status === "sent" ? (
          <div className="flex flex-col gap-4 p-5">
            <p role="status" className="rounded-lg bg-support-subtle p-4">{state.message}</p>
            <button type="button" onClick={onClose} className="self-start rounded-md bg-primary px-4 py-2 font-semibold text-on-primary">Back to the map</button>
          </div>
        ) : (
          <form action={action} className="flex flex-col gap-5 overflow-y-auto p-5">
            <input type="hidden" name="kind" value="correction" />
            <input type="hidden" name="site_id" value={site.id} />
            <p className="text-sm text-muted">Fill in only what&apos;s different. Current values are shown in grey. Every correction is checked against its source before the map changes.</p>

            <fieldset className="grid gap-3 sm:grid-cols-2">
              <legend className="mb-1 font-semibold">Site</legend>
              <Field label="Status">
                <select name="status" className={input} defaultValue="">
                  <option value="">{site.status ? `Currently: ${cap(site.status)}` : "—"}</option>
                  {STATUSES.map((s) => <option key={s} value={s}>{cap(s)}</option>)}
                </select>
              </Field>
              <Field label="Site type">
                <select name="site_type" className={input} defaultValue="">
                  <option value="">{site.site_type ? `Currently: ${site.site_type}` : "—"}</option>
                  <option>Demo</option><option>Pilot</option><option>Full Size</option>
                </select>
              </Field>
              <Field label="City"><input name="city" placeholder={site.city ?? ""} className={input} /></Field>
              <Field label="State / province"><input name="state" placeholder={site.state ?? ""} className={input} /></Field>
              <Field label="Square feet (initial phase)"><input name="sqft" inputMode="numeric" placeholder={site.sqft?.toLocaleString("en-US") ?? ""} className={input} /></Field>
              <Field label="Full-time jobs (initial phase)"><input name="full_time_jobs" inputMode="numeric" placeholder={site.full_time_jobs?.toLocaleString("en-US") ?? ""} className={input} /></Field>
              <Field label="Investment ($ millions)"><input name="cost_mm" inputMode="decimal" placeholder={site.cost_mm?.toLocaleString("en-US") ?? ""} className={input} /></Field>
              <Field label="Production start"><input name="production_date" type="date" className={input} /></Field>
              <Field label="That date is">
                <select name="production_status" className={input} defaultValue="planned"><option value="planned">Planned</option><option value="actual">Actual</option></select>
              </Field>
            </fieldset>

            <fieldset className="grid gap-3">
              <legend className="mb-1 font-semibold">Source</legend>
              <Field label="Link to the announcement or article *"><input name="source_url" type="url" required placeholder="https://" className={input} /></Field>
              <Field label="Anything else we should know?"><textarea name="notes" rows={3} maxLength={2000} className={input} /></Field>
            </fieldset>

            <fieldset className="grid gap-3 sm:grid-cols-2">
              <legend className="mb-1 font-semibold">About you (optional)</legend>
              <Field label="Name"><input name="submitter_name" autoComplete="name" className={input} /></Field>
              <Field label="Email, if we may follow up"><input name="submitter_email" type="email" autoComplete="email" className={input} /></Field>
            </fieldset>

            {/* Honeypot for bots; hidden from people and assistive tech */}
            <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
              <label>Company fax<input name="company_fax" tabIndex={-1} autoComplete="off" /></label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" disabled={pending} className="rounded-md bg-primary px-4 py-2 font-semibold text-on-primary disabled:opacity-60">
                {pending ? "Sending…" : "Send for review"}
              </button>
              <button type="button" onClick={onClose} className="text-sm text-muted underline">Cancel</button>
              {state.status === "error" && <p role="alert" className="text-sm text-accent-fill">{state.message}</p>}
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="flex flex-col gap-1 text-sm"><span className="font-medium">{label}</span>{children}</label>;
}
