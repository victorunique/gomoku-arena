import { buttonEl, h } from './dom';
import { COPY } from './en-GB';
import { brandLogoIcon, helpIcon, soundIcon, themeIcon } from './icons';

export type AppBarProps = {
  readonly isDark: boolean;
  readonly soundOn: boolean;
  readonly compactIcons: boolean;
  readonly onHelp: () => void;
  readonly onToggleSound: () => void;
  readonly onToggleTheme: () => void;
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

  const themeText = props.isDark ? COPY.lightMode : COPY.darkMode;
  const themeBtn = buttonEl(themeText, props.onToggleTheme, {
    className: 'btn-ghost',
    icon: themeIcon(props.isDark),
    ariaLabel: props.isDark ? COPY.switchLight : COPY.switchDark,
    iconOnly: props.compactIcons,
    testId: 'btn-theme',
  });

  return h('header', 'app-bar', [brand, h('nav', 'app-bar-actions', [helpBtn, soundBtn, themeBtn])]);
}
