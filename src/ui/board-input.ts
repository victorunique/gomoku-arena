import { hitIndex, type PanOffset } from './board-geometry';

export type BoardInputCallbacks = {
  readonly getContentGroup: () => SVGGElement;
  readonly isZoomed: () => boolean;
  readonly getScale: () => number;
  readonly getPan: () => PanOffset;
  readonly onPanChange: (next: PanOffset) => void;
  readonly onHover: (index: number | null) => void;
  readonly onMouseClick: (index: number) => void;
  readonly onTouchTap: (index: number) => void;
};

type ActivePointer = {
  readonly id: number;
  readonly type: string;
  readonly startX: number;
  readonly startY: number;
  readonly startIndex: number | null;
  readonly startPan: PanOffset;
  cancelled: boolean;
  panning: boolean;
};

const DRAG_THRESHOLD_PX = 8;

function clientToIndex(group: SVGGElement, clientX: number, clientY: number): number | null {
  const ctm = group.getScreenCTM();
  if (ctm === null) return null;
  let inv: DOMMatrix;
  try {
    inv = ctm.inverse();
  } catch {
    return null;
  }
  const u = clientX * inv.a + clientY * inv.c + inv.e;
  const v = clientX * inv.b + clientY * inv.d + inv.f;
  return hitIndex(u, v);
}

function updatePanning(
  stage: HTMLElement,
  cb: BoardInputCallbacks,
  active: ActivePointer,
  dx: number,
  dy: number,
): void {
  const rect = stage.getBoundingClientRect();
  const unit = rect.width / 15;
  const scale = Math.max(1, cb.getScale());
  cb.onPanChange({ x: active.startPan.x + dx / (unit * scale), y: active.startPan.y + dy / (unit * scale) });
}

class BoardPointerController {
  private readonly stage: HTMLElement;
  private readonly cb: BoardInputCallbacks;
  private active: ActivePointer | null = null;
  private readonly downPointers = new Set<number>();

  public constructor(stage: HTMLElement, cb: BoardInputCallbacks) {
    this.stage = stage;
    this.cb = cb;
  }

  public onDown(e: PointerEvent): void {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    this.downPointers.add(e.pointerId);
    if (this.downPointers.size > 1) {
      if (this.active !== null) this.active.cancelled = true;
      return;
    }
    this.active = {
      id: e.pointerId,
      type: e.pointerType,
      startX: e.clientX,
      startY: e.clientY,
      startIndex: clientToIndex(this.cb.getContentGroup(), e.clientX, e.clientY),
      startPan: this.cb.getPan(),
      cancelled: false,
      panning: false,
    };
  }

  public onMove(e: PointerEvent): void {
    if (e.pointerType === 'mouse' && this.active === null) {
      this.cb.onHover(clientToIndex(this.cb.getContentGroup(), e.clientX, e.clientY));
      return;
    }
    if (this.active === null || this.active.id !== e.pointerId) return;
    const dx = e.clientX - this.active.startX;
    const dy = e.clientY - this.active.startY;
    if (Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
      this.active.cancelled = true;
      if (this.cb.isZoomed()) this.active.panning = true;
    }
    if (this.active.panning) updatePanning(this.stage, this.cb, this.active, dx, dy);
  }

  public onUp(e: PointerEvent): void {
    this.downPointers.delete(e.pointerId);
    if (this.active === null || this.active.id !== e.pointerId) return;
    const cur = this.active;
    this.active = null;
    if (cur.cancelled || cur.panning || cur.startIndex === null) return;
    if (clientToIndex(this.cb.getContentGroup(), e.clientX, e.clientY) !== cur.startIndex) return;
    if (cur.type === 'mouse') this.cb.onMouseClick(cur.startIndex);
    else this.cb.onTouchTap(cur.startIndex);
  }

  public onCancel(e: PointerEvent): void {
    this.downPointers.delete(e.pointerId);
    if (this.active?.id === e.pointerId) this.active = null;
  }
}

export function bindBoardInput(stage: HTMLElement, cb: BoardInputCallbacks): () => void {
  const ac = new AbortController();
  const { signal } = ac;
  const ctrl = new BoardPointerController(stage, cb);
  stage.addEventListener('pointerdown', (e) => ctrl.onDown(e), { signal });
  stage.addEventListener('pointermove', (e) => ctrl.onMove(e), { signal });
  stage.addEventListener('pointerup', (e) => ctrl.onUp(e), { signal });
  stage.addEventListener('pointercancel', (e) => ctrl.onCancel(e), { signal });
  stage.addEventListener('pointerleave', () => cb.onHover(null), { signal });
  return () => ac.abort();
}
