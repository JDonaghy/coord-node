/** Status-bar slice: transient left-hand message. Owned by the status-bar region. */
export type StatusBarEvent = { type: "status/message"; text: string };

export interface StatusBarState {
  message: string;
}

export const initialStatusBar: StatusBarState = { message: "" };

export function reduceStatusBar(s: StatusBarState, e: { type: string }): StatusBarState {
  const ev = e as StatusBarEvent;
  return ev.type === "status/message" ? { message: ev.text } : s;
}
