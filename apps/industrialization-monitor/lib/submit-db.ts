import "server-only";
import postgres from "postgres";

// Insert-only connection for the public submission form. The `submit_writer` login can read the
// intake.* lookup views, call intake.recent_submissions(), and insert pending submissions/proposals.
// Nothing else (supabase/migrations/*_submit_writer.sql). Transaction-mode pooler: no prepared statements.
let sql: postgres.Sql | null = null;

export function submitDb() {
  const url = process.env.SUBMIT_DATABASE_URL;
  if (!url) throw new Error("SUBMIT_DATABASE_URL is not configured");
  sql ??= postgres(url, { prepare: false, max: 3, idle_timeout: 20, connect_timeout: 10 });
  return sql;
}
