import type { SavedSummary } from '../app/commands';
import { BoardSvg } from './BoardSvg';
import { buttonEl, h } from './dom';
import { COPY, levelLabel, seatName } from './en-GB';

export type ResumeViewProps = {
  readonly summary: SavedSummary;
  readonly onResume: () => void;
  readonly onNewGame: () => void;
};

function describeNextAction(summary: SavedSummary): string {
  const { turn } = summary.position;
  const mode = summary.record.mode;
  if (turn.phase === 'END') return 'Game finished.';
  const actor = seatName(mode, turn.actor);
  if (!('stone' in turn)) return `${actor} to choose a colour.`;
  if (turn.phase === 'S1') return `${actor} placing opening stone ${turn.step} of 3.`;
  if (turn.phase === 'S3') return `${actor} adding stone ${turn.step} of 2.`;
  return `${actor}'s turn (${turn.stone === 1 ? 'Black' : 'White'}).`;
}

function createThumbStage(summary: SavedSummary): HTMLElement {
  const thumb = new BoardSvg();
  thumb.render({
    board: summary.position.board,
    last: summary.position.last,
    winningLines: [],
    hintAt: null,
    hoverAt: null,
    previewAt: null,
    previewStone: null,
    focusAt: null,
    showFocus: false,
    scale: 1,
    pan: { x: 0, y: 0 },
  });
  const wrap = h('div', 'board-stage', [thumb.svg]);
  wrap.style.width = '240px';
  wrap.style.height = '240px';
  wrap.style.margin = '0 auto';
  return wrap;
}

export function renderResumeView(props: ResumeViewProps): HTMLElement {
  const { record, position } = props.summary;
  const styleText = record.openingRule === 'swap2' ? COPY.styleSwap2 : COPY.styleBasic;
  const modeText =
    record.mode === 'cpu'
      ? `Play vs Computer · ${levelLabel(record.difficulty)} · ${styleText}`
      : `Two Players · ${styleText}`;
  return h('section', 'resume-wrap', [
    h('h2', undefined, [COPY.resumeTitle]),
    h('p', 'mode-kicker', [modeText]),
    createThumbStage(props.summary),
    h('p', 'turn-sub', [`${position.count} stones placed · ${describeNextAction(props.summary)}`]),
    buttonEl(COPY.resumeGame, props.onResume, { className: 'btn-primary btn-full', testId: 'btn-resume' }),
    buttonEl(COPY.newGame, props.onNewGame, { className: 'btn-full', testId: 'btn-resume-new' }),
  ]);
}
