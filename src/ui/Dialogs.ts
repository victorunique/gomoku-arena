import type { AppState, DialogState } from '../app/commands';
import { deriveControls } from '../app/controls';
import { indexToCoord } from '../domain/board';
import { buttonEl, h } from './dom';
import { COPY, seatName } from './en-GB';

export type DialogCallbacks = {
  readonly onClose: () => void;
  readonly onLeave: () => void;
  readonly onConfirmUndo: () => void;
  readonly onOfferDraw: () => void;
  readonly onRespondDraw: (accept: boolean) => void;
  readonly onOpenResign: () => void;
  readonly onConfirmResign: () => void;
  readonly onOpenClearData: () => void;
  readonly onConfirmClearData: () => void;
  readonly onToggleSound: () => void;
  readonly onToggleTheme: () => void;
  readonly onOpenLeave: () => void;
  readonly onReloadConflict: () => void;
};

function createModalFrame(title: string, body: readonly Node[], onClose: (() => void) | null): HTMLElement {
  const card = h('div', 'modal-card', [h('h2', undefined, [title]), ...body]);
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-label', title);

  const backdrop = h('div', 'modal-backdrop', [card]);
  if (onClose !== null) {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) onClose();
    });
  }
  return backdrop;
}

function renderHelpDialog(cb: DialogCallbacks): HTMLElement {
  return createModalFrame(
    COPY.howToPlay,
    [
      h('div', 'help-section', [
        h('h3', undefined, ['Make exactly five']),
        h('p', undefined, ["Place stones where the lines cross. Make a line of exactly five across, down or diagonally. Six or more in one line doesn't win."]),
      ]),
      h('div', 'help-section', [
        h('h3', undefined, ['Classic or Pro (Swap2)']),
        h('p', undefined, ['In Classic mode, choose who plays Black first and start immediately. In Pro (Swap2), one player places black, white, then black, and the other chooses a colour or adds two more stones before White plays next.']),
      ]),
      h('div', 'help-section', [
        h('h3', undefined, ['Try a move']),
        h('p', undefined, ['Tap once to preview, tap again to play. With a mouse, click once. On a keyboard, use arrow keys and press Enter or Space. Hints are visible to both players.']),
      ]),
      h('div', 'modal-actions', [
        buttonEl(COPY.clearLocalData, cb.onOpenClearData, { className: 'btn-danger', testId: 'btn-help-clear' }),
        buttonEl(COPY.close, cb.onClose, { className: 'btn-primary', testId: 'btn-dialog-close' }),
      ]),
    ],
    cb.onClose,
  );
}

function renderMoreDialog(state: AppState, isDark: boolean, cb: DialogCallbacks): HTMLElement {
  const controls = deriveControls(state.record, state.position, state.isThinking, state.hint !== null);
  const items: Node[] = [
    buttonEl(COPY.newGame, cb.onOpenLeave, { className: 'btn-full', testId: 'more-new-game' }),
    buttonEl(state.prefs.sound ? COPY.soundOn : COPY.soundOff, cb.onToggleSound, { className: 'btn-full', testId: 'more-sound' }),
    buttonEl(isDark ? COPY.lightMode : COPY.darkMode, cb.onToggleTheme, { className: 'btn-full', testId: 'more-theme' }),
  ];
  if (controls.canOfferDraw) {
    items.push(buttonEl(COPY.offerDraw, cb.onOfferDraw, { className: 'btn-full', testId: 'more-offer-draw' }));
  }
  if (controls.canResign) {
    items.push(buttonEl(COPY.resign, cb.onOpenResign, { className: 'btn-full btn-danger', testId: 'more-resign' }));
  }
  items.push(
    h('div', 'more-divider'),
    buttonEl(COPY.clearLocalData, cb.onOpenClearData, { className: 'btn-full btn-danger', testId: 'more-clear-data' }),
    buttonEl(COPY.close, cb.onClose, { className: 'btn-full', testId: 'btn-dialog-close' }),
  );
  return createModalFrame(COPY.more, [h('div', 'more-list', items)], cb.onClose);
}

function renderConfirmDialog(
  title: string,
  message: string,
  cancelLabel: string,
  confirmLabel: string,
  danger: boolean,
  onCancel: () => void,
  onConfirm: () => void,
  confirmTestId: string,
): HTMLElement {
  return createModalFrame(
    title,
    [
      h('p', 'turn-sub', [message]),
      h('div', 'modal-actions', [
        buttonEl(cancelLabel, onCancel, { testId: 'btn-dialog-cancel' }),
        buttonEl(confirmLabel, onConfirm, {
          className: danger ? 'btn-danger-solid' : 'btn-primary',
          testId: confirmTestId,
        }),
      ]),
    ],
    onCancel,
  );
}

function renderStateDialog(dialog: DialogState, state: AppState, isDark: boolean, cb: DialogCallbacks): HTMLElement {
  const mode = state.record?.mode ?? 'local';
  if (dialog.type === 'help') return renderHelpDialog(cb);
  if (dialog.type === 'more') return renderMoreDialog(state, isDark, cb);
  if (dialog.type === 'leave') {
    return renderConfirmDialog('Leave this game?', 'Your current game will be lost.', COPY.keepPlaying, COPY.leaveGame, true, cb.onClose, cb.onLeave, 'btn-confirm-leave');
  }
  if (dialog.type === 'resign') {
    return renderConfirmDialog('Resign this game?', 'Your opponent will win.', COPY.keepPlaying, COPY.resign, true, cb.onClose, cb.onConfirmResign, 'btn-confirm-resign');
  }
  if (dialog.type === 'clear-data') {
    return renderConfirmDialog('Clear local data?', 'This removes your saved game and settings from this browser.', COPY.cancel, COPY.clearLocalData, true, cb.onClose, cb.onConfirmClearData, 'btn-confirm-clear');
  }
  if (dialog.type === 'undo') {
    const reqName = seatName(mode, dialog.requester);
    const coord = indexToCoord(dialog.lastAt);
    return renderConfirmDialog('Undo the last move?', `${reqName} wants to undo the stone at ${coord}.`, COPY.keepMove, COPY.allowUndo, false, cb.onClose, cb.onConfirmUndo, 'btn-confirm-undo');
  }
  const reqName = seatName(mode, dialog.requester);
  const respName = seatName(mode, dialog.responder);
  return renderConfirmDialog(`${reqName} offers a draw.`, `${respName}, do you accept?`, COPY.decline, COPY.acceptDraw, false, () => cb.onRespondDraw(false), () => cb.onRespondDraw(true), 'btn-confirm-draw');
}

export function renderActiveDialog(state: AppState, isDark: boolean, cb: DialogCallbacks): HTMLElement | null {
  if (state.conflict) {
    return createModalFrame(
      COPY.conflictTitle,
      [
        h('p', 'turn-sub', [COPY.conflictBody]),
        h('div', 'modal-actions', [
          buttonEl(COPY.reloadGame, cb.onReloadConflict, { className: 'btn-primary btn-full', testId: 'btn-reload-conflict' }),
        ]),
      ],
      null,
    );
  }
  if (state.dialog === null) return null;
  return renderStateDialog(state.dialog, state, isDark, cb);
}
