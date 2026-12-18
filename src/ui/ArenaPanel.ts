import type { AppState } from '../app/commands';
import { deriveControls } from '../app/controls';
import { indexToCoord } from '../domain/board';
import { otherSeat } from '../domain/opening';
import type { Position, RecordV1, Seat, Stone } from '../domain/types';
import type { LayoutMode } from './board-geometry';
import { buttonEl, h, stoneDot } from './dom';
import {
  COPY,
  hintReasonText,
  levelLabel,
  openingStepPrompt,
  outcomeDetail,
  outcomeHeadline,
  seatName,
  stoneLabel,
} from './en-GB';
import { arrowIcon, brandLogoIcon, helpIcon, hintIcon, moreIcon, restartIcon, undoIcon, zoomIcon } from './icons';

export type ArenaCallbacks = {
  readonly onChooseColour: (stone: Stone) => void;
  readonly onAddTwo: () => void;
  readonly onUndo: () => void;
  readonly onHint: () => void;
  readonly onNewGame: () => void;
  readonly onPlayAgain: () => void;
  readonly onGameSetup: () => void;
  readonly onMore: () => void;
  readonly onHelp: () => void;
  readonly onToggleZoom: () => void;
  readonly onPan: (dir: 'left' | 'up' | 'down' | 'right') => void;
  readonly onToggleWhy: () => void;
};

export type ArenaViewData = {
  readonly state: AppState;
  readonly record: RecordV1;
  readonly position: Position;
  readonly layout: LayoutMode;
  readonly narrow: boolean;
  readonly zoomed: boolean;
  readonly previewAt: number | null;
  readonly showWhy: boolean;
  readonly cb: ArenaCallbacks;
};

function renderKicker(record: RecordV1, position: Position): HTMLElement {
  const modeStr =
    record.mode === 'cpu' ? `VS COMPUTER · ${levelLabel(record.difficulty).toUpperCase()}` : 'TWO PLAYERS';
  const phaseStr = position.turn.phase !== 'S5' && position.turn.phase !== 'END' ? ' / SWAP2' : '';
  return h('div', 'mode-kicker', [`${modeStr}${phaseStr}`]);
}

function thinkingHeading(phase: string): { title: string; sub: string } {
  const title = phase === 'S2' || phase === 'S4' ? 'Computer is deciding...' : 'Computer is thinking...';
  return { title, sub: 'Please wait for the computer.' };
}

function headingAndSubtitle(data: ArenaViewData): { title: string; sub: string } {
  const { record, position, state } = data;
  const { turn } = position;
  if (turn.phase === 'END') {
    return { title: outcomeHeadline(record.mode, turn.outcome), sub: outcomeDetail(record.mode, turn.outcome) };
  }
  if (state.isThinking) return thinkingHeading(turn.phase);
  const actorName = seatName(record.mode, turn.actor);
  if (turn.phase === 'S1' || turn.phase === 'S3') {
    const prefix = turn.phase === 'S1' ? `Opening · ${turn.step} of 3` : `Adding stones · ${turn.step} of 2`;
    return { title: `${actorName}: ${openingStepPrompt(turn.phase, turn.step)}`, sub: prefix };
  }
  if (!('stone' in turn)) {
    return { title: `${actorName}: ${COPY.chooseColour}`, sub: COPY.whitePlaysNext };
  }
  const turnTitle = record.mode === 'cpu' && turn.actor === 'P1' ? 'Your turn' : `${actorName}'s turn`;
  return { title: turnTitle, sub: `Place a ${turn.stone === 1 ? 'black' : 'white'} stone.` };
}

function renderStepDots(total: number, current: number): HTMLElement {
  const wrap = h('div', 'step-dots');
  for (let i = 1; i <= total; i += 1) {
    const dot = h('span', 'step-dot');
    dot.dataset['state'] = i < current ? 'done' : i === current ? 'current' : 'todo';
    wrap.append(dot);
  }
  return wrap;
}

function renderPlayerCard(record: RecordV1, seat: Seat, stone: Stone, active: boolean): HTMLElement {
  const card = h('div', 'player-card', [
    h('span', 'player-chip', [stoneDot(stone), seatName(record.mode, seat)]),
    h('span', 'mode-kicker', [stoneLabel(stone)]),
  ]);
  card.dataset['active'] = String(active);
  return card;
}

function renderIdentitySection(data: ArenaViewData): HTMLElement | null {
  const { record, position, layout, zoomed, cb } = data;
  if (position.black === null || position.white === null) return null;
  const activeSeat = position.turn.phase === 'S5' ? position.turn.actor : null;

  if (layout === 'mobile' || layout === 'tablet-single') {
    const zoomBtn = buttonEl(zoomed ? COPY.showFullBoard : COPY.zoomIn, cb.onToggleZoom, {
      className: 'btn-ghost',
      icon: zoomIcon(zoomed),
      testId: 'btn-zoom',
    });
    return h('div', 'player-cards-inline', [
      h('span', 'player-chip', [stoneDot(1), seatName(record.mode, position.black)]),
      h('span', 'player-chip', [stoneDot(2), seatName(record.mode, position.white)]),
      zoomBtn,
    ]);
  }
  return h('div', 'player-cards', [
    renderPlayerCard(record, position.black, 1, activeSeat === position.black),
    renderPlayerCard(record, position.white, 2, activeSeat === position.white),
  ]);
}

function renderChoiceSection(data: ArenaViewData): HTMLElement {
  const { record, position, cb } = data;
  const { turn } = position;
  const actor = turn.phase === 'S2' || turn.phase === 'S4' ? seatName(record.mode, turn.actor) : '';
  const blackBtn = buttonEl(COPY.playBlack, () => cb.onChooseColour(1), {
    className: 'btn-full',
    icon: stoneDot(1),
    ariaLabel: `${actor}, ${COPY.playBlack}`,
    testId: 'btn-choose-black',
  });
  const whiteBtn = buttonEl(COPY.playWhite, () => cb.onChooseColour(2), {
    className: 'btn-full',
    icon: stoneDot(2),
    ariaLabel: `${actor}, ${COPY.playWhite}`,
    testId: 'btn-choose-white',
  });
  const nodes: Node[] = [blackBtn, whiteBtn];
  if (turn.phase === 'S2') {
    const chooserAfter = seatName(record.mode, otherSeat(turn.actor));
    nodes.push(
      h('div', 'choice-divider', ['or']),
      buttonEl(COPY.addTwo, cb.onAddTwo, { className: 'btn-full', testId: 'btn-add-two' }),
      h('p', 'turn-sub', [`Place white, then black. ${chooserAfter} will choose a colour.`]),
    );
  }
  return h('div', 'choice-stack', nodes);
}

function renderStatusBox(data: ArenaViewData): HTMLElement | null {
  const { state, position, previewAt } = data;
  if (previewAt !== null && (position.turn.phase === 'S1' || position.turn.phase === 'S3' || position.turn.phase === 'S5')) {
    return h('div', 'status-box', [
      h('span', 'player-chip', [stoneDot(position.turn.stone), `Tap again to place at ${indexToCoord(previewAt)}.`]),
    ]);
  }
  if (state.isHintLoading) {
    return h('div', 'status-box', [COPY.findingMove]);
  }
  if (state.hint !== null && position.turn.phase === 'S5') {
    return h('div', 'status-box', [hintReasonText(state.hint.reason, state.hint.at, position.turn.stone)]);
  }
  if (state.notice !== null) {
    return h('div', 'notice-bar', [state.notice]);
  }
  return null;
}

export function renderPanControls(onPan: (dir: 'left' | 'up' | 'down' | 'right') => void): HTMLElement {
  return h('div', 'pan-controls', [
    buttonEl('', () => onPan('left'), { icon: arrowIcon('left'), ariaLabel: 'Pan left', iconOnly: true, testId: 'pan-left' }),
    buttonEl('', () => onPan('up'), { icon: arrowIcon('up'), ariaLabel: 'Pan up', iconOnly: true, testId: 'pan-up' }),
    buttonEl('', () => onPan('down'), { icon: arrowIcon('down'), ariaLabel: 'Pan down', iconOnly: true, testId: 'pan-down' }),
    buttonEl('', () => onPan('right'), { icon: arrowIcon('right'), ariaLabel: 'Pan right', iconOnly: true, testId: 'pan-right' }),
  ]);
}

function renderActionButtons(data: ArenaViewData): HTMLElement {
  const { state, record, position, narrow, zoomed, cb } = data;
  const controls = deriveControls(record, position, state.isThinking, state.hint !== null);
  const undoBtn = buttonEl(COPY.undo, cb.onUndo, { icon: undoIcon(), disabled: !controls.canUndo, testId: 'btn-undo' });
  const hasHint = state.hint !== null;
  const hintBtn = buttonEl(hasHint ? COPY.hideHint : COPY.hint, cb.onHint, {
    className: hasHint ? 'btn-accent-outline' : '',
    icon: hintIcon(),
    disabled: !controls.canHint,
    testId: 'btn-hint',
  });
  const moreBtn = buttonEl(narrow ? '' : COPY.more, cb.onMore, { icon: moreIcon(), ariaLabel: COPY.more, iconOnly: narrow, testId: 'btn-more' });
  if (narrow) return h('div', 'actions-compact-row', [undoBtn, hintBtn, moreBtn]);
  const newGameBtn = buttonEl(COPY.newGame, cb.onNewGame, { icon: restartIcon(), className: 'btn-full', testId: 'btn-new-game' });
  const zoomBtn = buttonEl(zoomed ? COPY.showFullBoard : COPY.zoomIn, cb.onToggleZoom, { className: 'btn-ghost', icon: zoomIcon(zoomed), testId: 'btn-zoom-side' });
  return h('div', 'choice-stack', [h('div', 'actions-grid', [undoBtn, hintBtn]), newGameBtn, h('div', 'actions-meta-row', [zoomBtn, moreBtn])]);
}

export function renderTurnHeader(data: ArenaViewData): HTMLElement {
  const { position, showWhy, cb } = data;
  const { title, sub } = headingAndSubtitle(data);
  const heading = h('h1', 'turn-heading', [title]);
  heading.dataset['testid'] = 'turn-heading';
  const nodes: Node[] = [renderKicker(data.record, position), heading, h('p', 'turn-sub', [sub])];

  if (position.turn.phase === 'S1' || position.turn.phase === 'S3') {
    const total = position.turn.phase === 'S1' ? 3 : 2;
    nodes.push(renderStepDots(total, position.turn.step));
    if (position.turn.phase === 'S1') {
      const whyBtn = buttonEl(COPY.whyBothColours, cb.onToggleWhy, { className: 'btn-ghost', testId: 'btn-why' });
      nodes.push(whyBtn);
      if (showWhy) nodes.push(h('div', 'why-box', [COPY.whyBothAnswer]));
    }
  }
  const identity = renderIdentitySection(data);
  if (identity !== null) nodes.push(identity);
  return h('div', 'choice-stack', nodes);
}

export function renderArenaControls(data: ArenaViewData): HTMLElement {
  const { position, state, cb } = data;
  const nodes: Node[] = [];
  const status = renderStatusBox(data);
  if (status !== null) nodes.push(status);

  if (position.turn.phase === 'END') {
    nodes.push(
      h('div', 'result-panel', [
        buttonEl(COPY.playAgain, cb.onPlayAgain, { className: 'btn-primary btn-full', icon: restartIcon(), testId: 'btn-play-again' }),
        buttonEl(COPY.gameSetup, cb.onGameSetup, { className: 'btn-full', testId: 'btn-game-setup' }),
      ]),
    );
  } else if ((position.turn.phase === 'S2' || position.turn.phase === 'S4') && !state.isThinking) {
    nodes.push(renderChoiceSection(data));
  } else {
    nodes.push(renderActionButtons(data));
  }
  return h('div', 'choice-stack', nodes);
}

export function renderCompactHeader(cb: ArenaCallbacks): HTMLElement {
  return h('div', 'compact-header', [
    h('div', 'brand', [brandLogoIcon(), h('span', undefined, [COPY.brandFirst, ' ', h('span', 'brand-accent', [COPY.brandSecond])])]),
    h('div', 'app-bar-actions', [
      buttonEl('', cb.onHelp, { className: 'btn-ghost', icon: helpIcon(), ariaLabel: COPY.howToPlay, iconOnly: true, testId: 'btn-help-compact' }),
      buttonEl('', cb.onMore, { className: 'btn-ghost', icon: moreIcon(), ariaLabel: COPY.more, iconOnly: true, testId: 'btn-more-compact' }),
    ]),
  ]);
}
