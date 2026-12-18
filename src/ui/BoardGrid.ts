import { BOARD_SIZE, CENTER_INDEX } from '../domain/board';
import { cellAriaLabel } from './en-GB';

export type BoardGridCallbacks = {
  readonly onFocusChange: (index: number, visible: boolean) => void;
  readonly onActivate: (index: number) => void;
  readonly onEscape: () => void;
};

function moveFocusByArrow(current: number, key: string): number | null {
  const x = current % BOARD_SIZE;
  const y = Math.floor(current / BOARD_SIZE);
  if (key === 'ArrowLeft') return x > 0 ? current - 1 : current;
  if (key === 'ArrowRight') return x < BOARD_SIZE - 1 ? current + 1 : current;
  if (key === 'ArrowUp') return y < BOARD_SIZE - 1 ? current + BOARD_SIZE : current;
  if (key === 'ArrowDown') return y > 0 ? current - BOARD_SIZE : current;
  return null;
}

export class BoardGrid {
  public readonly root: HTMLDivElement;
  private readonly cells: HTMLButtonElement[] = new Array<HTMLButtonElement>(BOARD_SIZE * BOARD_SIZE);
  private focusIndex = CENTER_INDEX;
  private readonly callbacks: BoardGridCallbacks;

  public constructor(callbacks: BoardGridCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'board-grid';
    this.root.setAttribute('role', 'grid');
    this.root.setAttribute('aria-label', 'Gomoku 15 by 15 board');
    this.buildCells();
  }

  private buildCells(): void {
    for (let y = BOARD_SIZE - 1; y >= 0; y -= 1) {
      const row = document.createElement('div');
      row.className = 'board-row';
      row.setAttribute('role', 'row');
      for (let x = 0; x < BOARD_SIZE; x += 1) {
        const idx = y * BOARD_SIZE + x;
        const btn = this.createCellButton(idx);
        this.cells[idx] = btn;
        row.append(btn);
      }
      this.root.append(row);
    }
  }

  private createCellButton(idx: number): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'board-cell';
    btn.setAttribute('role', 'gridcell');
    btn.tabIndex = idx === this.focusIndex ? 0 : -1;
    btn.dataset['index'] = String(idx);
    btn.setAttribute('aria-label', cellAriaLabel(idx, 0, false));
    btn.addEventListener('focus', () => this.callbacks.onFocusChange(idx, true));
    btn.addEventListener('blur', () => this.callbacks.onFocusChange(this.focusIndex, false));
    btn.addEventListener('keydown', (e) => this.handleKeyDown(idx, e));
    return btn;
  }

  private handleKeyDown(idx: number, event: KeyboardEvent): void {
    const next = moveFocusByArrow(idx, event.key);
    if (next !== null) {
      event.preventDefault();
      this.setFocusIndex(next, true);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!event.repeat) this.callbacks.onActivate(idx);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.callbacks.onEscape();
    }
  }

  public getFocusIndex(): number {
    return this.focusIndex;
  }

  public setFocusIndex(index: number, moveDomFocus: boolean): void {
    const prev = this.cells[this.focusIndex];
    const next = this.cells[index];
    if (prev !== undefined) prev.tabIndex = -1;
    this.focusIndex = index;
    if (next !== undefined) {
      next.tabIndex = 0;
      if (moveDomFocus) next.focus();
    }
    this.callbacks.onFocusChange(index, moveDomFocus);
  }

  public focusCurrent(): void {
    this.cells[this.focusIndex]?.focus();
  }

  public sync(board: Uint8Array, last: number | null): void {
    for (let i = 0; i < this.cells.length; i += 1) {
      const btn = this.cells[i];
      if (btn === undefined) continue;
      const label = cellAriaLabel(i, board[i] ?? 0, i === last);
      if (btn.getAttribute('aria-label') !== label) {
        btn.setAttribute('aria-label', label);
      }
    }
  }
}
