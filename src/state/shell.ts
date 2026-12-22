/** Shell slice: which activity-bar panel is active. */
export type ShellEvent = { type: "shell/panel"; panel: string };

export interface ShellState {
  activePanel: string;
}

export const initialShell: ShellState = { activePanel: "panel:board" };

export function reduceShell(s: ShellState, e: { type: string }): ShellState {
  const ev = e as ShellEvent;
  if (ev.type === "shell/panel" && ev.panel !== s.activePanel) return { activePanel: ev.panel };
  return s;
}
