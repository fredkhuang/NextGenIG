import "server-only";
import { createHash } from "node:crypto";
import type postgres from "postgres";
import { canonicalUrl, normalizeName, sameCompany, sourceDomain } from "@/lib/dedupe";
import type { AnnouncementDraft, Diff, QueuePayload } from "@/lib/queue/types";

// Submissions are written through the insert-only submit_writer login (lib/submit-db.ts) after the
// BotID check. All lookups go through the narrow intake.* views.
type Sql = postgres.Sql;

// Salted with a server-only secret so stored hashes can't be reversed into IPs.
export const hashIp = (ip: string | null) =>
  ip ? createHash("sha256").update(`${ip}|${process.env.SUBMIT_IP_SALT ?? process.env.SUBMIT_DATABASE_URL ?? "ngig"}`).digest("hex").slice(0, 32) : null;

export const RATE_LIMIT_PER_HOUR = 5;

export async function rateLimited(sql: Sql, ipHash: string | null) {
  if (!ipHash) return false;
  const [{ n }] = await sql<{ n: number }[]>`select intake.recent_submissions(${ipHash}) as n`;
  return n >= RATE_LIMIT_PER_HOUR;
}

type CompanyRow = { id: string; name: string; normalized_name: string };
type SiteRow = {
  id: string; company_id: string; address: string | null; city: string | null; state: string | null; country: string | null;
  status: string | null; mfg_type: string | null; site_type: string | null; sqft: number | null; cost_mm: number | null; full_time_jobs: number | null;
};
const companiesOf = (sql: Sql) => sql<CompanyRow[]>`select id, name, normalized_name from intake.companies`;
const siteById = async (sql: Sql, id: string) => (await sql<SiteRow[]>`
  select id, company_id, address, city, state, country, status, mfg_type, site_type,
         sqft::float8 as sqft, cost_mm::float8 as cost_mm, full_time_jobs
  from intake.sites where id = ${id}`)[0] ?? null;

export type SubmissionInput = {
  kind: "new_site" | "correction" | "tip";
  site_id: string | null;
  company_name: string | null;
  website: string | null;
  industry: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  status: string | null;
  mfg_type: string | null;
  site_type: string | null;
  sqft: number | null;
  cost_mm: number | null;
  full_time_jobs: number | null;
  production_date: string | null;
  production_status: "planned" | "actual" | null;
  source_url: string;
  notes: string | null;
};

export type ProposalRow = {
  kind: QueuePayload["kind"]; entity_type: "company" | "site" | "announcement"; op: "create" | "update";
  target_id: string | null; matched_company_id: string | null; changes: QueuePayload; rationale: string;
};

/** Turns a submission into review-queue proposals. */
export async function proposalsFor(sql: Sql, s: SubmissionInput): Promise<ProposalRow[]> {
  const source = { source_url: s.source_url, canonical_url: canonicalUrl(s.source_url), source_domain: sourceDomain(s.source_url) };
  const today = new Date().toISOString().slice(0, 10);
  const note = s.notes ? ` Submitter's note: "${s.notes}"` : "";
  const production = (companyId: string, siteId: string | null): AnnouncementDraft | null =>
    s.production_date ? {
      company_id: companyId, site_id: siteId, type: "production_start", announced_on: today,
      milestone_date: s.production_date, milestone_status: s.production_status ?? "planned",
      amount_usd: null, award_status: null, funding_stage: null, title: null, summary: "Community submission",
      ...source, evidence_quote: null, parties: [],
    } : null;

  if (s.kind === "tip") {
    return [{
      kind: "tip", entity_type: "announcement", op: "create", target_id: null, matched_company_id: null,
      changes: { kind: "tip", url: s.source_url, notes: s.notes, company_name: s.company_name },
      rationale: `News tip${s.company_name ? ` about ${s.company_name}` : ""}.${note}`,
    }];
  }

  // A "new site" for a tracked company in a city where it already has a site is really a correction.
  if (s.kind === "new_site" && s.company_name && s.city) {
    const companies = await companiesOf(sql);
    const company = companies.find((c) => c.normalized_name === normalizeName(s.company_name)) ?? companies.find((c) => sameCompany(c.name, s.company_name!));
    if (company) {
      const existing = await sql<{ id: string; state: string | null }[]>`
        select id, state from intake.sites where company_id = ${company.id} and lower(city) = lower(${s.city})`;
      const same = existing.find((x) => !s.state || !x.state || x.state.toLowerCase() === s.state.toLowerCase());
      if (same) return proposalsFor(sql, { ...s, kind: "correction", site_id: same.id });
    }
  }

  if (s.kind === "correction" && s.site_id) {
    const site = await siteById(sql, s.site_id);
    if (!site) throw new Error("That site no longer exists.");
    const set: Diff = {};
    for (const k of ["address", "city", "state", "country", "status", "mfg_type", "site_type", "sqft", "cost_mm", "full_time_jobs"] as const) {
      if (s[k] != null && s[k] !== site[k]) set[k] = { old: site[k], new: s[k] };
    }
    const rows: ProposalRow[] = [];
    if (Object.keys(set).length) {
      rows.push({
        kind: "site_update", entity_type: "site", op: "update", target_id: site.id, matched_company_id: site.company_id,
        changes: { kind: "site_update", site_id: site.id, set }, rationale: `Community correction.${note}`,
      });
    }
    const prod = production(site.company_id, site.id);
    if (prod) {
      rows.push({
        kind: "new_announcement", entity_type: "announcement", op: "create", target_id: null, matched_company_id: site.company_id,
        changes: { kind: "new_announcement", create: prod }, rationale: `Community correction: production ${prod.milestone_status} ${prod.milestone_date}.${note}`,
      });
    }
    if (!rows.length) {
      rows.push({
        kind: "tip", entity_type: "announcement", op: "create", target_id: null, matched_company_id: site.company_id,
        changes: { kind: "tip", url: s.source_url, notes: s.notes, company_name: s.company_name },
        rationale: `Correction with no field changes, only a note and source.${note}`,
      });
    }
    return rows;
  }

  // New site: attach to an existing company when the name matches, otherwise propose a new company.
  const name = s.company_name!;
  const [companies, aliases] = await Promise.all([
    companiesOf(sql),
    sql<{ company_id: string; normalized_alias: string }[]>`select company_id, normalized_alias from intake.company_aliases`,
  ]);
  const norm = normalizeName(name);
  const match = companies.find((c) => c.normalized_name === norm)
    ?? companies.find((c) => c.id === aliases.find((a) => a.normalized_alias === norm)?.company_id)
    ?? companies.find((c) => sameCompany(c.name, name));
  const site = {
    address: s.address, city: s.city, county: null, state: s.state, country: s.country ?? "United States", name: null,
    status: s.status, mfg_type: s.mfg_type, site_type: s.site_type, sqft: s.sqft, cost_mm: s.cost_mm, full_time_jobs: s.full_time_jobs,
    is_published: true,
  };
  const announced = (companyId: string): AnnouncementDraft => ({
    company_id: companyId, site_id: null, type: "site_announced", announced_on: today, milestone_date: null, milestone_status: null,
    amount_usd: null, award_status: null, funding_stage: null, title: null, summary: "Community submission", ...source, evidence_quote: null, parties: [],
  });

  if (match) {
    const prod = production(match.id, null);
    return [{
      kind: "possible_new_site", entity_type: "site", op: "create", target_id: null, matched_company_id: match.id,
      changes: { kind: "possible_new_site", site: { ...site, company_id: match.id }, announcements: [announced(match.id), ...(prod ? [prod] : [])] },
      rationale: `Community submission of a new ${match.name} site${match.name !== name ? ` (submitted as "${name}")` : ""}.${note}`,
    }];
  }
  const strip = ({ company_id: _c, site_id: _s, ...a }: AnnouncementDraft) => a;
  const prod = production("", null);
  return [{
    kind: "new_company", entity_type: "company", op: "create", target_id: null, matched_company_id: null,
    changes: {
      kind: "new_company",
      company: { name, website: s.website, industry: s.industry, hq_city: null, hq_state: null, hq_country: null },
      site,
      announcements: [strip(announced("")), ...(prod ? [strip(prod)] : [])],
    },
    rationale: `Community submission of a company not yet tracked.${note}`,
  }];
}
