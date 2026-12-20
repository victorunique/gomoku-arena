import { BOARD_SIZE, CELL_COUNT } from '../domain/board';
import type { Stone } from '../domain/types';
import type { PanOffset } from './board-geometry';

const SVG_NS = 'http://www.w3.org/2000/svg';
const STAR_POINTS: ReadonlyArray<readonly [number, number]> = [
  [3, 3],
  [3, 11],
  [7, 7],
  [11, 3],
  [11, 11],
];

export type BoardRenderData = {
  readonly board: Uint8Array;
  readonly last: number | null;
  readonly winningLines: readonly (readonly number[])[];
  readonly hintAt: number | null;
  readonly hoverAt: number | null;
  readonly previewAt: number | null;
  readonly previewStone: Stone | null;
  readonly focusAt: number | null;
  readonly showFocus: boolean;
  readonly scale: number;
  readonly pan: PanOffset;
};

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

function indexToSvg(index: number): readonly [number, number] {
  return [(index % BOARD_SIZE) + 0.5, 14.5 - Math.floor(index / BOARD_SIZE)];
}

function createBoardDefs(): SVGDefsElement {
  const defs = el('defs', {});
  defs.innerHTML = [
    '<linearGradient id="wood-bg" x1="0%" y1="0%" x2="100%" y2="100%">',
    '<stop offset="0%" stop-color="#F7DFAF"/>',
    '<stop offset="100%" stop-color="#E9C27D"/>',
    '</linearGradient>',
    '<radialGradient id="stone-b" cx="32%" cy="28%" r="68%">',
    '<stop offset="0%" stop-color="#5B657C"/>',
    '<stop offset="45%" stop-color="#232938"/>',
    '<stop offset="100%" stop-color="#0E1119"/>',
    '</radialGradient>',
    '<radialGradient id="stone-w" cx="32%" cy="28%" r="70%">',
    '<stop offset="0%" stop-color="#FFFFFF"/>',
    '<stop offset="68%" stop-color="#EFF4FA"/>',
    '<stop offset="100%" stop-color="#CCD7E6"/>',
    '</radialGradient>',
  ].join('');
  return defs;
}

function createGridLayer(): SVGGElement {
  const g = el('g', { class: 'svg-grid' });
  g.append(el('rect', { x: '0', y: '0', width: String(BOARD_SIZE), height: String(BOARD_SIZE), fill: 'url(#wood-bg)' }));
  for (let i = 0; i < BOARD_SIZE; i += 1) {
    const pos = String(i + 0.5);
    const width = i === 0 || i === BOARD_SIZE - 1 ? '0.06' : '0.038';
    g.append(
      el('line', { x1: '0.5', y1: pos, x2: '14.5', y2: pos, stroke: 'var(--line)', 'stroke-width': width }),
      el('line', { x1: pos, y1: '0.5', x2: pos, y2: '14.5', stroke: 'var(--line)', 'stroke-width': width }),
    );
  }
  for (const [x, y] of STAR_POINTS) {
    g.append(el('circle', { cx: String(x + 0.5), cy: String(14.5 - y), r: '0.11', fill: 'var(--line)' }));
  }
  return g;
}

function createStoneNode(index: number, stone: Stone, animate: boolean): SVGGElement {
  const [cx, cy] = indexToSvg(index);
  const g = el('g', { class: animate ? 'stone-animate' : '' });
  g.append(
    el('circle', {
      cx: String(cx + 0.04),
      cy: String(cy + 0.06),
      r: '0.42',
      fill: 'rgba(61, 36, 16, 0.28)',
    }),
    el('circle', {
      cx: String(cx),
      cy: String(cy),
      r: '0.425',
      fill: stone === 1 ? 'url(#stone-b)' : 'url(#stone-w)',
      stroke: stone === 1 ? '#141822' : '#96A3B5',
      'stroke-width': '0.035',
    }),
  );
  return g;
}

function renderHintMarker(layer: SVGGElement, at: number | null): void {
  if (at === null) return;
  const [cx, cy] = indexToSvg(at);
  const d = `M ${cx} ${cy - 0.44} L ${cx + 0.44} ${cy} L ${cx} ${cy + 0.44} L ${cx - 0.44} ${cy} Z`;
  layer.append(
    el('path', { d, fill: 'rgba(15, 138, 112, 0.14)', stroke: 'var(--hint-accent)', 'stroke-width': '0.085', 'stroke-dasharray': '0.15 0.09' }),
    el('circle', { cx: String(cx), cy: String(cy), r: '0.1', fill: 'var(--hint-accent)' }),
  );
}

function renderGhostMarker(layer: SVGGElement, at: number | null, stone: Stone | null, isTouchPreview: boolean): void {
  if (at === null || stone === null) return;
  const [cx, cy] = indexToSvg(at);
  const fill = stone === 1 ? 'var(--stone-black)' : 'var(--stone-white)';
  layer.append(
    el('circle', {
      cx: String(cx),
      cy: String(cy),
      r: '0.41',
      fill,
      'fill-opacity': isTouchPreview ? '0.55' : '0.35',
      stroke: isTouchPreview ? 'var(--action)' : 'var(--accent-blue)',
      'stroke-width': isTouchPreview ? '0.085' : '0.045',
    }),
  );
}

function renderWinningLines(layer: SVGGElement, lines: readonly (readonly number[])[]): void {
  for (const line of lines) {
    if (line.length < 5) continue;
    const [x1, y1] = indexToSvg(line[0] ?? 0);
    const [x2, y2] = indexToSvg(line[line.length - 1] ?? 0);
    layer.append(el('line', { x1: String(x1), y1: String(y1), x2: String(x2), y2: String(y2), stroke: '#FFFFFF', 'stroke-width': '0.2', 'stroke-linecap': 'round', opacity: '0.8' }));
    layer.append(el('line', { x1: String(x1), y1: String(y1), x2: String(x2), y2: String(y2), stroke: 'var(--action)', 'stroke-width': '0.12', 'stroke-linecap': 'round' }));
    for (const idx of line) {
      const [cx, cy] = indexToSvg(idx);
      layer.append(el('circle', { cx: String(cx), cy: String(cy), r: '0.45', fill: 'none', stroke: 'var(--action)', 'stroke-width': '0.085' }));
    }
  }
}

function renderFocusBracket(layer: SVGGElement, at: number | null, show: boolean): void {
  if (!show || at === null) return;
  const [cx, cy] = indexToSvg(at);
  const r = 0.46;
  const b = 0.16;
  const d = [
    `M ${cx - r} ${cy - r + b} V ${cy - r} H ${cx - r + b}`,
    `M ${cx + r - b} ${cy - r} H ${cx + r} V ${cy - r + b}`,
    `M ${cx - r} ${cy + r - b} V ${cy + r} H ${cx - r + b}`,
    `M ${cx + r - b} ${cy + r} H ${cx + r} V ${cy + r - b}`,
  ].join(' ');
  layer.append(el('path', { d, fill: 'none', stroke: 'var(--accent-blue)', 'stroke-width': '0.085', 'stroke-linecap': 'round' }));
}

export class BoardSvg {
  public readonly svg: SVGSVGElement;
  public readonly contentGroup: SVGGElement;
  private readonly stonesLayer: SVGGElement;
  private readonly overlayLayer: SVGGElement;
  private prevLast: number | null = null;

  public constructor() {
    this.svg = el('svg', {
      viewBox: `0 0 ${BOARD_SIZE} ${BOARD_SIZE}`,
      class: 'board-svg',
      'aria-hidden': 'true',
    });
    this.contentGroup = el('g', { class: 'board-content' });
    this.stonesLayer = el('g', { class: 'board-stones' });
    this.overlayLayer = el('g', { class: 'board-overlays' });
    this.contentGroup.append(createGridLayer(), this.stonesLayer, this.overlayLayer);
    this.svg.append(createBoardDefs(), this.contentGroup);
  }

  private renderLastMarker(last: number | null, board: Uint8Array): void {
    if (last === null) return;
    const [cx, cy] = indexToSvg(last);
    this.overlayLayer.append(
      el('circle', {
        cx: String(cx),
        cy: String(cy),
        r: '0.14',
        fill: 'var(--last-dot)',
        stroke: board[last] === 1 ? '#FFFFFF' : 'rgba(255, 255, 255, 0.7)',
        'stroke-width': '0.045',
      }),
    );
  }

  public render(data: BoardRenderData): void {
    const tf = data.scale <= 1 ? '' : `translate(7.5 7.5) scale(${data.scale}) translate(${data.pan.x - 7.5} ${data.pan.y - 7.5})`;
    this.contentGroup.setAttribute('transform', tf);
    this.stonesLayer.replaceChildren();
    for (let i = 0; i < CELL_COUNT; i += 1) {
      const val = data.board[i];
      if (val === 1 || val === 2) this.stonesLayer.append(createStoneNode(i, val, i === data.last && data.last !== this.prevLast));
    }
    this.prevLast = data.last;
    this.overlayLayer.replaceChildren();
    renderHintMarker(this.overlayLayer, data.hintAt);
    renderGhostMarker(this.overlayLayer, data.previewAt ?? data.hoverAt, data.previewStone, data.previewAt !== null);
    renderWinningLines(this.overlayLayer, data.winningLines);
    this.renderLastMarker(data.last, data.board);
    renderFocusBracket(this.overlayLayer, data.focusAt, data.showFocus);
  }
}
