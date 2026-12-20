import { buttonEl, h } from './dom';
import { COPY } from './en-GB';
import { brandLogoIcon, helpIcon, soundIcon } from './icons';

export type AppBarProps = {
  readonly soundOn: boolean;
  readonly compactIcons: boolean;
  readonly onHelp: () => void;
  readonly onToggleSound: () => void;
};

export function renderAppBar(props: AppBarProps): HTMLElement {
  const brand = h('div', 'brand', [
    brandLogoIcon(),
    h('span', undefined, [COPY.brandFirst, ' ', h('span', 'brand-accent', [COPY.brandSecond])]),
  ]);

  const helpBtn = buttonEl(COPY.howToPlay, props.onHelp, {
    className: 'btn-ghost',
    icon: helpIcon(),
    ariaLabel: COPY.howToPlay,
    iconOnly: props.compactIcons,
    testId: 'btn-help',
  });

  const soundText = props.soundOn ? COPY.soundOn : COPY.soundOff;
  const soundBtn = buttonEl(soundText, props.onToggleSound, {
    className: 'btn-ghost',
    icon: soundIcon(props.soundOn),
    ariaLabel: props.soundOn ? 'Turn sound off' : 'Turn sound on',
    iconOnly: props.compactIcons,
    testId: 'btn-sound',
  });

  return h('header', 'app-bar', [brand, h('nav', 'app-bar-actions', [helpBtn, soundBtn])]);
}
