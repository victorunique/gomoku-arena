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

function createGridLayer(): SVGGElement {
  const g = el('g', { class: 'svg-grid' });
  for (let i = 0; i < BOARD_SIZE; i += 1) {
    const pos = String(i + 0.5);
    const width = i === 0 || i === BOARD_SIZE - 1 ? '0.055' : '0.036';
    g.append(
      el('line', { x1: '0.5', y1: pos, x2: '14.5', y2: pos, stroke: 'var(--line)', 'stroke-width': width }),
      el('line', { x1: pos, y1: '0.5', x2: pos, y2: '14.5', stroke: 'var(--line)', 'stroke-width': width }),
    );
  }
  for (const [x, y] of STAR_POINTS) {
    g.append(el('circle', { cx: String(x + 0.5), cy: String(14.5 - y), r: '0.1', fill: 'var(--line)' }));
  }
  return g;
}

function createStoneNode(index: number, stone: Stone, animate: boolean): SVGCircleElement {
  const [cx, cy] = indexToSvg(index);
  const fill = stone === 1 ? 'var(--stone-black)' : 'var(--stone-white)';
  const stroke = stone === 1 ? 'var(--stone-dark-rim)' : 'var(--stone-light-rim)';
  return el('circle', {
    cx: String(cx),
    cy: String(cy),
    r: '0.425',
    fill,
    stroke,
    'stroke-width': '0.045',
    class: animate ? 'stone-animate' : '',
  });
}

function renderHintMarker(layer: SVGGElement, at: number | null): void {
  if (at === null) return;
  const [cx, cy] = indexToSvg(at);
  const d = `M ${cx} ${cy - 0.44} L ${cx + 0.44} ${cy} L ${cx} ${cy + 0.44} L ${cx - 0.44} ${cy} Z`;
  layer.append(
    el('path', {
      d,
      fill: 'none',
      stroke: 'var(--action)',
      'stroke-width': '0.075',
      'stroke-dasharray': '0.14 0.09',
    }),
    el('circle', { cx: String(cx), cy: String(cy), r: '0.09', fill: 'var(--action)' }),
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
      'fill-opacity': isTouchPreview ? '0.52' : '0.35',
      stroke: isTouchPreview ? 'var(--action)' : 'var(--line)',
      'stroke-width': isTouchPreview ? '0.075' : '0.04',
    }),
  );
}

function renderWinningLines(layer: SVGGElement, lines: readonly (readonly number[])[]): void {
  for (const line of lines) {
    if (line.length < 5) continue;
    const [x1, y1] = indexToSvg(line[0] ?? 0);
    const [x2, y2] = indexToSvg(line[line.length - 1] ?? 0);
    layer.append(el('line', { x1: String(x1), y1: String(y1), x2: String(x2), y2: String(y2), stroke: 'var(--action)', 'stroke-width': '0.11', 'stroke-linecap': 'round' }));
    for (const idx of line) {
      const [cx, cy] = indexToSvg(idx);
      layer.append(el('circle', { cx: String(cx), cy: String(cy), r: '0.45', fill: 'none', stroke: 'var(--action)', 'stroke-width': '0.075' }));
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
  layer.append(el('path', { d, fill: 'none', stroke: 'var(--action)', 'stroke-width': '0.075', 'stroke-linecap': 'round' }));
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
    this.svg.append(this.contentGroup);
  }

  private renderLastMarker(last: number | null, board: Uint8Array): void {
    if (last === null) return;
    const [cx, cy] = indexToSvg(last);
    this.overlayLayer.append(
      el('circle', {
        cx: String(cx),
        cy: String(cy),
        r: '0.14',
        fill: 'none',
        stroke: board[last] === 1 ? '#FFFFFF' : '#050716',
        'stroke-width': '0.07',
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
