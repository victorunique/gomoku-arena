import { BOARD_SIZE } from '../domain/board';

export type LayoutMode = 'desktop' | 'tablet-two-col' | 'tablet-single' | 'compact-landscape' | 'mobile';

export type PanOffset = {
  readonly x: number;
  readonly y: number;
};

export function hitIndex(u: number, v: number): number | null {
  if (!Number.isFinite(u) || !Number.isFinite(v)) return null;
  if (u < 0 || u > BOARD_SIZE || v < 0 || v > BOARD_SIZE) return null;
  const closest = (q: number): number => Math.max(0, Math.min(BOARD_SIZE - 1, Math.ceil(q) - 1));
  return closest(BOARD_SIZE - v) * BOARD_SIZE + closest(u);
}

export function computeLayoutMode(width: number, height: number): LayoutMode {
  if (width >= 960 && height >= 600) return 'desktop';
  if (width >= 600 && width < 960 && height >= 600) {
    return width >= 716 ? 'tablet-two-col' : 'tablet-single';
  }
  if (width > height && width >= 484) return 'compact-landscape';
  return 'mobile';
}

export function computeBoardSize(width: number, height: number, mode: LayoutMode): number {
  if (mode === 'desktop') {
    const contentW = Math.min(1200, width) - 48;
    const sidebarW = Math.min(320, Math.max(280, Math.round(width * 0.26)));
    return Math.max(360, Math.min(760, contentW - sidebarW - 24, height - 110));
  }
  if (mode === 'tablet-two-col') {
    return Math.max(420, Math.min(680, width - 240 - 56, height - 110));
  }
  if (mode === 'tablet-single') {
    return Math.max(320, Math.min(680, width - 48, height - 290));
  }
  if (mode === 'compact-landscape') {
    return Math.max(260, Math.min(height - 32, width - 192 - 48));
  }
  const pad = width <= 340 ? 24 : 32;
  return Math.max(260, Math.min(520, width - pad, height - 260));
}

export function computeZoomScale(boardSize: number): number {
  const minForTarget = (32 * BOARD_SIZE) / Math.max(1, boardSize);
  return Math.max(1.6, Math.ceil(minForTarget * 20) / 20);
}

export function clampPan(pan: PanOffset, scale: number): PanOffset {
  if (scale <= 1) return { x: 0, y: 0 };
  const maxOffset = (BOARD_SIZE * (scale - 1)) / (2 * scale);
  const clamp = (v: number): number => Math.max(-maxOffset, Math.min(maxOffset, v));
  return { x: clamp(pan.x), y: clamp(pan.y) };
}

export function panToCenterIndex(index: number, scale: number): PanOffset {
  const x = index % BOARD_SIZE;
  const y = Math.floor(index / BOARD_SIZE);
  const svgX = x + 0.5;
  const svgY = 14.5 - y;
  return clampPan({ x: 7.5 - svgX, y: 7.5 - svgY }, scale);
}
