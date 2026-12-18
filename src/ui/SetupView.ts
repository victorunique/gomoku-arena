import type { Level } from '../domain/types';
import { buttonEl, h } from './dom';
import { COPY, levelLabel } from './en-GB';

export type SetupViewProps = {
  readonly mode: 'cpu' | 'local';
  readonly level: Level;
  readonly compact: boolean;
  readonly narrow: boolean;
  readonly onModeChange: (mode: 'cpu' | 'local') => void;
  readonly onLevelChange: (level: Level) => void;
  readonly onStart: () => void;
};

function createHeroSvg(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 260 190');
  svg.setAttribute('class', 'hero-visual');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = [
    '<g stroke="#4E5EA8" stroke-width="1" opacity="0.5">',
    '<line x1="20" y1="35" x2="240" y2="35"/><line x1="20" y1="75" x2="240" y2="75"/>',
    '<line x1="20" y1="115" x2="240" y2="115"/><line x1="20" y1="155" x2="240" y2="155"/>',
    '<line x1="50" y1="10" x2="50" y2="180"/><line x1="95" y1="10" x2="95" y2="180"/>',
    '<line x1="140" y1="10" x2="140" y2="180"/><line x1="185" y1="10" x2="185" y2="180"/>',
    '<line x1="230" y1="10" x2="230" y2="180"/></g>',
    '<line x1="50" y1="155" x2="210" y2="35" stroke="#37F4ED" stroke-width="4" stroke-linecap="round"/>',
    '<circle cx="50" cy="155" r="14" fill="#050716" stroke="#37F4ED" stroke-width="2.5"/>',
    '<circle cx="90" cy="125" r="14" fill="#050716" stroke="#37F4ED" stroke-width="2.5"/>',
    '<circle cx="130" cy="95" r="14" fill="#050716" stroke="#37F4ED" stroke-width="2.5"/>',
    '<circle cx="170" cy="65" r="14" fill="#050716" stroke="#37F4ED" stroke-width="2.5"/>',
    '<circle cx="210" cy="35" r="14" fill="#050716" stroke="#37F4ED" stroke-width="2.5"/>',
    '<circle cx="95" cy="75" r="13" fill="#FFFFFF" stroke="#8F9CD8" stroke-width="1.5"/>',
    '<circle cx="185" cy="115" r="13" fill="#FFFFFF" stroke="#8F9CD8" stroke-width="1.5"/>',
  ].join('');
  return svg;
}

function renderModeOption(
  value: 'cpu' | 'local',
  title: string,
  desc: string,
  checked: boolean,
  onSelect: () => void,
): HTMLLabelElement {
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = 'game-mode';
  input.value = value;
  input.checked = checked;
  input.className = 'sr-only';
  input.addEventListener('change', onSelect);

  const label = h('label', 'radio-card', [
    input,
    h('span', 'radio-card-text', [
      h('span', 'radio-card-title', [title]),
      h('span', 'radio-card-desc', [desc]),
    ]),
    h('span', undefined, [checked ? '●' : '○']),
  ]);
  label.dataset['checked'] = String(checked);
  label.dataset['testid'] = `mode-${value}`;
  return label;
}

function renderDifficultyGroup(level: Level, onChange: (l: Level) => void): HTMLFieldSetElement {
  const fieldset = h('fieldset', 'radio-group', [h('legend', undefined, [COPY.difficultyLabel])]);
  const row = h('div', 'level-row');
  for (const lvl of ['easy', 'medium', 'hard'] as const) {
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'cpu-level';
    input.value = lvl;
    input.checked = level === lvl;
    input.className = 'sr-only';
    input.addEventListener('change', () => onChange(lvl));

    const pill = h('label', 'level-pill', [input, levelLabel(lvl)]);
    pill.dataset['checked'] = String(level === lvl);
    pill.dataset['testid'] = `level-${lvl}`;
    row.append(pill);
  }
  fieldset.append(row);
  return fieldset;
}

function renderSetupPanel(props: SetupViewProps): HTMLElement {
  const modeFieldset = h('fieldset', 'radio-group', [
    h('legend', 'sr-only', [COPY.setupSubtitle]),
    renderModeOption('cpu', COPY.modeCpu, COPY.modeCpuDesc, props.mode === 'cpu', () => props.onModeChange('cpu')),
    renderModeOption('local', COPY.modeLocal, COPY.modeLocalDesc, props.mode === 'local', () => props.onModeChange('local')),
  ]);
  const openerNote =
    props.mode === 'cpu'
      ? 'Swap2 opening · You place three stones first.'
      : 'Swap2 opening · Player 1 places three stones first.';
  const nodes: Node[] = [
    h('div', undefined, [h('h2', undefined, [COPY.setupTitle]), h('p', 'setup-subtitle', [COPY.setupSubtitle])]),
    modeFieldset,
  ];
  if (props.mode === 'cpu') nodes.push(renderDifficultyGroup(props.level, props.onLevelChange));
  nodes.push(h('p', 'turn-sub', [openerNote]), buttonEl(COPY.startGame, props.onStart, { className: 'btn-primary btn-full', testId: 'btn-start' }));
  return h('section', 'setup-panel', nodes);
}

export function renderSetupView(props: SetupViewProps): HTMLElement {
  const panel = renderSetupPanel(props);
  if (props.narrow) return panel;
  if (props.compact) {
    const banner = h('div', 'hero-banner-compact', [
      h('div', undefined, [h('h1', undefined, [COPY.heroTitle]), h('p', undefined, [COPY.heroDesc])]),
    ]);
    return h('div', 'setup-grid', [banner, panel]);
  }
  const hero = h('section', 'hero-card', [
    h('h1', undefined, [COPY.heroTitle]),
    h('p', undefined, [COPY.heroDesc]),
    createHeroSvg(),
    h('p', undefined, [COPY.heroFoot]),
  ]);
  return h('div', 'setup-grid', [hero, panel]);
}
