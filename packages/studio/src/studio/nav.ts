// Moving between views, from anywhere: one event that the panel grid (Workspace.tsx) answers.
// Double-click a pattern → openView('roll', true); an instrument → openView('device', true).
// With full = true the view comes up full size, and Esc or ← in its header goes back to where you were.
export type ViewId = 'seq' | 'roll' | 'device' | 'mixer' | 'fx' | 'scope' | 'library';

export interface OpenView {
  view: ViewId;
  full?: boolean;
}

export function openView(view: ViewId, full = false) {
  dispatchEvent(new CustomEvent<OpenView>('fwm:open-view', { detail: { view, full } }));
}
