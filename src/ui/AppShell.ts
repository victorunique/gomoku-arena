import type { AppState } from '../app/commands';
import type { AppController } from '../app/controller';
import { CENTER_INDEX } from '../domain/board';
import type { Stone } from '../domain/types';
import { renderAppBar } from './AppBar';
import { renderArenaControls, renderCompactHeader, renderPanControls, renderTurnHeader, type ArenaCallbacks } from './ArenaPanel';
import {
  clampPan,
  computeBoardSize,
  computeLayoutMode,
  computeZoomScale,
  panToCenterIndex,
  type LayoutMode,
  type PanOffset,
} from './board-geometry';
import { bindBoardInput } from './board-input';
import { BoardGrid } from './BoardGrid';
import { BoardSvg } from './BoardSvg';
import { renderActiveDialog, type DialogCallbacks } from './Dialogs';
import { buttonEl, h } from './dom';
import { COPY } from './en-GB';
import { renderResumeView } from './ResumeView';
import { renderSetupView } from './SetupView';

export class AppShell {
  private readonly root: HTMLElement;
  private readonly ctrl: AppController;
  private readonly boardSvg = new BoardSvg();
  private readonly boardGrid: BoardGrid;
  private readonly boardStage: HTMLDivElement;
  private readonly announcer: HTMLDivElement;
  private readonly unbindInput: () => void;
  private readonly unsubCtrl: () => void;
  private readonly resizeObserver: ResizeObserver;
  private readonly keyHandler: (e: KeyboardEvent) => void;

  private layout: LayoutMode = 'desktop';
  private narrow = false;
  private boardSize = 600;
  private zoomed = false;
  private pan: PanOffset = { x: 0, y: 0 };
  private hoverAt: number | null = null;
  private previewAt: number | null = null;
  private focusAt = CENTER_INDEX;
  private showFocus = false;
  private showWhy = false;
  private lastBoardRev = -1;

  public constructor(root: HTMLElement, ctrl: AppController) {
    this.root = root;
    this.ctrl = ctrl;
    this.announcer = h('div', 'sr-only');
    this.announcer.setAttribute('aria-live', 'polite');
    this.announcer.setAttribute('aria-atomic', 'true');
    this.boardGrid = this.createBoardGrid();
    this.boardStage = h('div', 'board-stage', [this.boardSvg.svg, this.boardGrid.root]);
    this.boardStage.dataset['testid'] = 'board-stage';
    this.unbindInput = this.attachBoardInput();
    this.keyHandler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.ctrl.getState().dialog !== null) this.ctrl.closeDialog();
    };
    window.addEventListener('keydown', this.keyHandler);
    this.resizeObserver = new ResizeObserver(() => this.measureViewport());
    this.resizeObserver.observe(document.documentElement);
    this.measureViewport();
    this.unsubCtrl = this.ctrl.subscribe(() => this.render());
    this.render();
  }

  private createBoardGrid(): BoardGrid {
    return new BoardGrid({
      onFocusChange: (idx, visible) => {
        this.focusAt = idx;
        this.showFocus = visible;
        if (this.zoomed && visible) this.pan = panToCenterIndex(idx, this.currentScale());
        this.syncBoard();
      },
      onActivate: (idx) => {
        this.previewAt = null;
        void this.ctrl.placeStone(idx);
      },
      onEscape: () => {
        this.previewAt = null;
        this.syncBoard();
      },
    });
  }

  private attachBoardInput(): () => void {
    return bindBoardInput(this.boardStage, {
      getContentGroup: () => this.boardSvg.contentGroup,
      isZoomed: () => this.zoomed,
      getScale: () => this.currentScale(),
      getPan: () => this.pan,
      onPanChange: (next) => {
        this.pan = clampPan(next, this.currentScale());
        this.syncBoard();
      },
      onHover: (idx) => {
        if (this.hoverAt === idx) return;
        this.hoverAt = idx;
        this.syncBoard();
      },
      onMouseClick: (idx) => {
        this.previewAt = null;
        void this.ctrl.placeStone(idx);
      },
      onTouchTap: (idx) => this.handleTouchTap(idx),
    });
  }

  private currentScale(): number {
    return this.zoomed ? computeZoomScale(this.boardSize) : 1;
  }

  private isDarkTheme(state: AppState): boolean {
    if (state.prefs.theme === 'dark') return true;
    if (state.prefs.theme === 'light') return false;
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  private measureViewport(): void {
    const w = window.innerWidth;
    const hVal = window.innerHeight;
    const nextLayout = computeLayoutMode(w, hVal);
    const nextNarrow = w <= 340;
    const nextSize = computeBoardSize(w, hVal, nextLayout);
    const changed = nextLayout !== this.layout || nextNarrow !== this.narrow || Math.abs(nextSize - this.boardSize) > 2;
    this.layout = nextLayout;
    this.narrow = nextNarrow;
    this.boardSize = nextSize;
    if (changed) {
      this.previewAt = null;
      this.pan = clampPan(this.pan, this.currentScale());
      this.render();
    }
  }

  private handleTouchTap(idx: number): void {
    const pos = this.ctrl.getState().position;
    if (pos === null) return;
    if (pos.board[idx] !== 0) {
      this.previewAt = null;
      this.ctrl.setNotice('That spot is taken.');
      return;
    }
    if (this.previewAt === idx) {
      this.previewAt = null;
      void this.ctrl.placeStone(idx);
      return;
    }
    this.previewAt = idx;
    this.render();
  }

  private activeStone(state: AppState): Stone | null {
    const turn = state.position?.turn;
    if (turn === undefined || !('stone' in turn)) return null;
    return turn.stone;
  }

  private syncBoard(): void {
    const state = this.ctrl.getState();
    const pos = state.position;
    if (pos === null) return;
    this.boardStage.style.width = `${this.boardSize}px`;
    this.boardStage.style.height = `${this.boardSize}px`;
    this.boardStage.dataset['zoomed'] = String(this.zoomed);

    const lines = pos.turn.phase === 'END' && pos.turn.outcome.kind === 'five' ? pos.turn.outcome.lines : [];
    const hoverValid = this.hoverAt !== null && pos.board[this.hoverAt] === 0 && !state.isThinking ? this.hoverAt : null;

    this.boardSvg.render({
      board: pos.board,
      last: pos.last,
      winningLines: lines,
      hintAt: state.hint?.at ?? null,
      hoverAt: hoverValid,
      previewAt: this.previewAt,
      previewStone: this.activeStone(state),
      focusAt: this.focusAt,
      showFocus: this.showFocus,
      scale: this.currentScale(),
      pan: this.pan,
    });
    this.boardGrid.sync(pos.board, pos.last);
  }

  private renderBanners(state: AppState): HTMLElement[] {
    const out: HTMLElement[] = [];
    if (state.storageUnavailable) {
      out.push(h('div', 'banner-warn', [h('span', undefined, [COPY.storageWarn])]));
    }
    if (state.protectedRecord) {
      out.push(h('div', 'banner-warn', [h('span', undefined, [COPY.protectedWarn])]));
    }
    if (state.degradedEngine) {
      out.push(
        h('div', 'banner-warn', [
          h('span', undefined, [COPY.degradedWarn]),
          buttonEl(COPY.retry, () => this.ctrl.retryEngine(), { testId: 'btn-retry-engine' }),
        ]),
      );
    }
    return out;
  }

  private buildArenaCallbacks(): ArenaCallbacks {
    return {
      onChooseColour: (s) => void this.ctrl.chooseColour(s),
      onAddTwo: () => void this.ctrl.addTwoStones(),
      onUndo: () => void this.ctrl.requestUndo(),
      onHint: () => this.ctrl.toggleHint(),
      onNewGame: () => this.ctrl.openDialog('leave'),
      onPlayAgain: () => {
        this.zoomed = false;
        this.pan = { x: 0, y: 0 };
        void this.ctrl.playAgain();
      },
      onGameSetup: () => void this.ctrl.leaveToSetup(),
      onMore: () => this.ctrl.openDialog('more'),
      onHelp: () => this.ctrl.openDialog('help'),
      onToggleZoom: () => this.toggleZoom(),
      onPan: (dir) => this.panStep(dir),
      onToggleWhy: () => {
        this.showWhy = !this.showWhy;
        this.render();
      },
    };
  }

  private toggleZoom(): void {
    this.zoomed = !this.zoomed;
    this.previewAt = null;
    const anchor = this.focusAt ?? this.ctrl.getState().position?.last ?? CENTER_INDEX;
    this.pan = this.zoomed ? panToCenterIndex(anchor, this.currentScale()) : { x: 0, y: 0 };
    this.render();
  }

  private panStep(dir: 'left' | 'up' | 'down' | 'right'): void {
    if (!this.zoomed) return;
    const step = 2;
    const dx = dir === 'left' ? step : dir === 'right' ? -step : 0;
    const dy = dir === 'up' ? step : dir === 'down' ? -step : 0;
    this.pan = clampPan({ x: this.pan.x + dx, y: this.pan.y + dy }, this.currentScale());
    this.syncBoard();
  }

  private buildDialogCallbacks(isDark: boolean): DialogCallbacks {
    return {
      onClose: () => this.ctrl.closeDialog(),
      onLeave: () => void this.ctrl.leaveToSetup(),
      onConfirmUndo: () => void this.ctrl.confirmLocalUndo(),
      onOfferDraw: () => void this.ctrl.offerDraw(),
      onRespondDraw: (a) => void this.ctrl.respondDrawOffer(a),
      onOpenResign: () => this.ctrl.openDialog('resign'),
      onConfirmResign: () => void this.ctrl.confirmResign(),
      onOpenClearData: () => this.ctrl.openDialog('clear-data'),
      onConfirmClearData: () => void this.ctrl.confirmClearLocalData(),
      onToggleSound: () => void this.ctrl.toggleSound(),
      onToggleTheme: () => void this.ctrl.setTheme(isDark ? 'light' : 'dark'),
      onOpenLeave: () => this.ctrl.openDialog('leave'),
      onReloadConflict: () => void this.ctrl.reloadFromConflict(),
    };
  }

  private syncRevisionEffects(rev: number, last: number | null): void {
    if (rev === this.lastBoardRev) return;
    this.lastBoardRev = rev;
    this.previewAt = null;
    if (this.zoomed && last !== null) this.pan = panToCenterIndex(last, this.currentScale());
  }

  private renderPlayScreen(state: AppState): HTMLElement {
    const { record, position } = state;
    if (record === null || position === null) return h('div');
    this.syncRevisionEffects(record.revision, position.last);
    const cb = this.buildArenaCallbacks();
    const viewData = { state, record, position, layout: this.layout, narrow: this.narrow, zoomed: this.zoomed, previewAt: this.previewAt, showWhy: this.showWhy, cb };
    const boardColNodes: Node[] = this.zoomed ? [this.boardStage, renderPanControls(cb.onPan)] : [this.boardStage];
    const arena = h('main', 'arena');
    arena.dataset['layout'] = this.layout;
    if (this.layout === 'mobile' || this.layout === 'tablet-single') {
      arena.append(renderTurnHeader(viewData), h('div', 'arena-board-col', boardColNodes), renderArenaControls(viewData));
    } else {
      const panelNodes: Node[] = this.layout === 'compact-landscape' ? [renderCompactHeader(cb)] : [];
      panelNodes.push(renderTurnHeader(viewData), renderArenaControls(viewData));
      arena.append(h('div', 'arena-board-col', boardColNodes), h('aside', 'arena-panel-col', panelNodes));
    }
    this.syncBoard();
    return arena;
  }

  private renderMainScreen(state: AppState): HTMLElement {
    if (state.screen === 'setup') {
      return renderSetupView({
        mode: state.setupMode,
        level: state.setupLevel,
        opening: state.setupOpening,
        firstPlayer: state.setupFirstPlayer,
        compact: this.layout === 'mobile' || this.layout === 'tablet-single',
        narrow: this.narrow,
        onModeChange: (m) => this.ctrl.setSetupMode(m),
        onLevelChange: (l) => this.ctrl.setSetupLevel(l),
        onOpeningChange: (o) => this.ctrl.setSetupOpening(o),
        onFirstPlayerChange: (s) => this.ctrl.setSetupFirstPlayer(s),
        onStart: () => void this.ctrl.startNewGame(),
      });
    }
    if (state.screen === 'resume' && state.savedSummary !== null) {
      return renderResumeView({
        summary: state.savedSummary,
        onResume: () => this.ctrl.resumeSavedGame(),
        onNewGame: () => this.ctrl.openDialog('leave'),
      });
    }
    return this.renderPlayScreen(state);
  }

  public render(): void {
    const state = this.ctrl.getState();
    const isDark = this.isDarkTheme(state);
    const hadBoardFocus = this.showFocus || this.boardStage.contains(document.activeElement);
    document.documentElement.dataset['theme'] = isDark ? 'dark' : 'light';
    if (state.announcement !== '' && this.announcer.textContent !== state.announcement) {
      this.announcer.textContent = state.announcement;
    }
    const shell = h('div', 'app-shell');
    shell.dataset['layout'] = this.layout;
    shell.dataset['narrow'] = String(this.narrow);
    shell.append(
      renderAppBar({
        isDark,
        soundOn: state.prefs.sound,
        compactIcons: this.layout === 'mobile',
        onHelp: () => this.ctrl.openDialog('help'),
        onToggleSound: () => void this.ctrl.toggleSound(),
        onToggleTheme: () => void this.ctrl.setTheme(isDark ? 'light' : 'dark'),
      }),
      ...this.renderBanners(state),
      this.renderMainScreen(state),
    );
    const modal = renderActiveDialog(state, isDark, this.buildDialogCallbacks(isDark));
    const restoreBoardFocus = hadBoardFocus && state.screen === 'play' && modal === null;
    this.root.replaceChildren(shell, this.announcer);
    if (modal !== null) this.root.append(modal);
    if (restoreBoardFocus) this.boardGrid.focusCurrent();
  }

  public dispose(): void {
    this.unbindInput();
    this.unsubCtrl();
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.keyHandler);
  }
}
