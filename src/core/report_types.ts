/** Wire types for `GET /report` (catalogue) and `GET /report/{id}` (a run). Fields beyond the ones the panel reads are tolerated. */

export interface ReportParamDef {
  id: string;
  label: string;
  /** "choice" (a picker over `choices`) or "text". Anything else is treated as text. */
  kind: string;
  choices: string[];
  default: string;
  help: string;
  /** A `choice` whose `choices` are presets, not a whitelist (`since`: any duration is valid). */
  free_form: boolean;
}

export interface ReportRowIdentity {
  repo_column: string;
  issue_column: string;
}

export interface ReportDef {
  id: string;
  title: string;
  description: string;
  /** Optional grouping for the sidebar tree. Absent on daemons that do not send it; such reports land in "Other". */
  group?: string;
  params: ReportParamDef[];
  row_identity: ReportRowIdentity | null;
}

export interface ReportColumnMeta {
  id: string;
  label: string;
  /** "text" | "int" | "float" | "timestamp" | "duration" | "money" | "list" | "enum"; unknown kinds render as plain text. */
  kind: string;
  align: string;
  weight: number;
}

export interface ReportResult {
  report_id: string;
  generated_at: number;
  window: number[];
  /** Column ids in display order. */
  columns: string[];
  column_meta: ReportColumnMeta[];
  /** One object per row, keyed by column id. */
  rows: Record<string, unknown>[];
  notes: string[];
  totals: Record<string, unknown> | null;
}

export type CatalogueOutcome = { kind: "catalogue"; reports: ReportDef[] } | { kind: "no-service" } | { kind: "error"; message: string };
export type RunOutcome = { kind: "result"; result: ReportResult } | { kind: "no-service" } | { kind: "error"; message: string };

/** The report engine, as the panel sees it. A daemon-side surface: there is no local fallback. */
export interface ReportHost {
  catalogue(): Promise<CatalogueOutcome>;
  run(id: string, params: Record<string, string>): Promise<RunOutcome>;
}

/** The host used when no board service is configured. */
export const noReportHost: ReportHost = {
  catalogue: async () => ({ kind: "no-service" }),
  run: async () => ({ kind: "no-service" }),
};
