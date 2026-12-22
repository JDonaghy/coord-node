/** Detail slice (issue/assignment detail pane). Owned by the detail region. */
export type DetailEvent = { type: "detail/section"; section: "overview" | "assignments" };

export interface DetailState {
  section: "overview" | "assignments";
}

export const initialDetail: DetailState = { section: "overview" };

export function reduceDetail(s: DetailState, e: { type: string }): DetailState {
  const ev = e as DetailEvent;
  return ev.type === "detail/section" ? { section: ev.section } : s;
}
