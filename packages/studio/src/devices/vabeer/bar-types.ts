// The boundary between VA_BEER's face (VaBeer.tsx) and its bar scene (scene.ts).

/** One choice in a tile pop-up (UI rule 4), or a separator. */
export type Tile = { sep: true } | { sep?: false; label: string; tip?: string; on?: boolean; icon?: string; pick(): void };

/** One link from a box to a param, as the bar shows it (`i` = its index in the store's routes). */
export interface BarRoute {
  src: string;
  key: string;
  amt: number;
  i: number;
}

/** A point or a box in the bar's own pixels (1600 × 900). */
export interface Pt {
  x: number;
  y: number;
}
export interface Box extends Pt {
  w: number;
  h: number;
}

/** What the face gives the bar. Values are in physical units (seconds, %, the option index), as in the mock-up. */
export interface BarIO {
  /** The face's root element (its tokens). */
  root(): HTMLElement;
  meta: Record<string, { label: string; min: number; max: number }>;
  /** What you set. */
  base(): Record<string, number>;
  /** What you hear right now (moved by the boxes): the engine's values, or `base` while it is off. */
  view(): Record<string, number>;
  set(id: string, value: number): void;
  /** Presence: which control this person holds (null = let go). */
  touch(id: string | null): void;
  canLink(src: string, id: string): boolean;
  addRoute(src: string, id: string): void;
  setRouteAmt(i: number, amt: number): void;
  removeRoute(i: number): void;
  routes(): BarRoute[];
  /** The engine's pictures of the sound (devices/vabeer.rs `viz`), or null while it is off. */
  viz(): Float32Array | null;
  live(): boolean;
  /** A note is sounding. */
  held(): boolean;
  bpm(): number;
  /** The first touch starts the sound. */
  wake(): void;
  /** A picture (the manual): a couple of frames a second is plenty. */
  still(): boolean;
  tip(t: { title: string; more: string; box: Box } | null): void;
  /** A part of the bar the studio covers (the panel's badge), in bar pixels: no control goes there. */
  keepOut(): Box | null;
  openTiles(at: Pt, items: Tile[]): void;
  closeTiles(): void;
}

export interface Bar {
  /** Where the clickable parts were drawn last frame (tests drag them). */
  spots: Record<string, Pt>;
  /** Where the drinkers' labels went last frame (tests check none sits on the board). */
  labels(): (Box & { text: string })[];
  board: Box;
  geo(): { x1: number; x2: number; g1: number; g2: number; headY: number; bodyY: number; counterY: number; backY: number; frontY: number };
  /** Which page the board shows: 0–3 the beers, foam, buzz; 'e1' … 'l3' a box's settings. */
  setBoard(tab: number | string): void;
  /** Something under the pointer shows its ⋯ (tests). */
  hint(): boolean;
  tileIcon(canvas: HTMLCanvasElement, id?: string): void;
  hitAt(x: number, y: number): { tip?: string; targets?: string[] } | null;
  destroy(): void;
}
