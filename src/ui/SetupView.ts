import type { Level, OpeningRule, Seat } from '../domain/types';
import { buttonEl, h } from './dom';
import { COPY, levelLabel } from './en-GB';

export type SetupViewProps = {
  readonly mode: 'cpu' | 'local';
  readonly level: Level;
  readonly opening: OpeningRule;
  readonly firstPlayer: Seat;
  readonly compact: boolean;
  readonly narrow: boolean;
  readonly onModeChange: (mode: 'cpu' | 'local') => void;
  readonly onLevelChange: (level: Level) => void;
  readonly onOpeningChange: (opening: OpeningRule) => void;
  readonly onFirstPlayerChange: (seat: Seat) => void;
  readonly onStart: () => void;
};

const HERO_SVG_MARKUP = [
  '<defs><radialGradient id="hb" cx="32%" cy="28%" r="68%"><stop offset="0%" stop-color="#5B657C"/><stop offset="100%" stop-color="#111622"/></radialGradient>',
  '<radialGradient id="hw" cx="32%" cy="28%" r="70%"><stop offset="0%" stop-color="#FFFFFF"/><stop offset="100%" stop-color="#CCD7E6"/></radialGradient></defs>',
  '<rect x="14" y="8" width="232" height="174" rx="16" fill="#F2D196" stroke="#6B442A" stroke-width="4"/>',
  '<g stroke="#7A5230" stroke-width="1.2" opacity="0.7">',
  '<line x1="24" y1="35" x2="236" y2="35"/><line x1="24" y1="75" x2="236" y2="75"/>',
  '<line x1="24" y1="115" x2="236" y2="115"/><line x1="24" y1="155" x2="236" y2="155"/>',
  '<line x1="50" y1="14" x2="50" y2="176"/><line x1="95" y1="14" x2="95" y2="176"/>',
  '<line x1="140" y1="14" x2="140" y2="176"/><line x1="185" y1="14" x2="185" y2="176"/>',
  '<line x1="230" y1="14" x2="230" y2="176"/></g>',
  '<line x1="50" y1="155" x2="210" y2="35" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round" opacity="0.75"/>',
  '<line x1="50" y1="155" x2="210" y2="35" stroke="#D9481E" stroke-width="4.5" stroke-linecap="round"/>',
  '<circle cx="50" cy="155" r="14" fill="url(#hb)" stroke="#D9481E" stroke-width="2.5"/>',
  '<circle cx="90" cy="125" r="14" fill="url(#hb)" stroke="#D9481E" stroke-width="2.5"/>',
  '<circle cx="130" cy="95" r="14" fill="url(#hb)" stroke="#D9481E" stroke-width="2.5"/>',
  '<circle cx="170" cy="65" r="14" fill="url(#hb)" stroke="#D9481E" stroke-width="2.5"/>',
  '<circle cx="210" cy="35" r="14" fill="url(#hb)" stroke="#D9481E" stroke-width="2.5"/>',
  '<circle cx="210" cy="35" r="4.5" fill="#FF5757" stroke="#FFFFFF" stroke-width="1.4"/>',
  '<circle cx="95" cy="75" r="13" fill="url(#hw)" stroke="#96A3B5" stroke-width="1.5"/>',
  '<circle cx="185" cy="115" r="13" fill="url(#hw)" stroke="#96A3B5" stroke-width="1.5"/>',
  '<path d="M234 24l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#FFB703"/>',
  '<path d="M36 46l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#1875C7"/>',
].join('');

function createHeroSvg(): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 260 190');
  svg.setAttribute('class', 'hero-visual');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = HERO_SVG_MARKUP;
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

function renderPillOption(
  name: string,
  value: string,
  labelText: string,
  checked: boolean,
  testId: string,
  onSelect: () => void,
): HTMLLabelElement {
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = name;
  input.value = value;
  input.checked = checked;
  input.className = 'sr-only';
  input.addEventListener('change', onSelect);

  const pill = h('label', 'level-pill', [input, labelText]);
  pill.dataset['checked'] = String(checked);
  pill.dataset['testid'] = testId;
  return pill;
}

function renderDifficultyGroup(level: Level, onChange: (l: Level) => void): HTMLFieldSetElement {
  const row = h('div', 'level-row', [
    renderPillOption('cpu-level', 'easy', levelLabel('easy'), level === 'easy', 'level-easy', () => onChange('easy')),
    renderPillOption('cpu-level', 'medium', levelLabel('medium'), level === 'medium', 'level-medium', () => onChange('medium')),
    renderPillOption('cpu-level', 'hard', levelLabel('hard'), level === 'hard', 'level-hard', () => onChange('hard')),
  ]);
  return h('fieldset', 'radio-group', [h('legend', undefined, [COPY.difficultyLabel]), row]);
}

function renderOpeningGroup(opening: OpeningRule, onChange: (o: OpeningRule) => void): HTMLFieldSetElement {
  const row = h('div', 'pair-row', [
    renderPillOption('opening-style', 'basic', COPY.styleBasic, opening === 'basic', 'opening-basic', () => onChange('basic')),
    renderPillOption('opening-style', 'swap2', COPY.styleSwap2, opening === 'swap2', 'opening-swap2', () => onChange('swap2')),
  ]);
  return h('fieldset', 'radio-group', [h('legend', undefined, [COPY.styleLabel]), row]);
}

function renderFirstMoveGroup(first: Seat, onChange: (s: Seat) => void): HTMLFieldSetElement {
  const row = h('div', 'pair-row', [
    renderPillOption('first-move', 'P1', COPY.firstYou, first === 'P1', 'first-P1', () => onChange('P1')),
    renderPillOption('first-move', 'P2', COPY.firstCpu, first === 'P2', 'first-P2', () => onChange('P2')),
  ]);
  return h('fieldset', 'radio-group', [h('legend', undefined, [COPY.firstMoveLabel]), row]);
}

function setupSummaryNote(props: SetupViewProps): string {
  if (props.opening === 'swap2') {
    return props.mode === 'cpu'
      ? 'Pro (Swap2) · You place three stones first.'
      : 'Pro (Swap2) · Player 1 places three stones first.';
  }
  if (props.mode === 'local') return 'Classic · Player 1 plays Black and goes first.';
  return props.firstPlayer === 'P1'
    ? 'Classic · You play Black and go first.'
    : 'Classic · Computer plays Black and goes first.';
}

function renderSetupPanel(props: SetupViewProps): HTMLElement {
  const modeFieldset = h('fieldset', 'radio-group', [
    h('legend', 'sr-only', [COPY.setupSubtitle]),
    renderModeOption('cpu', COPY.modeCpu, COPY.modeCpuDesc, props.mode === 'cpu', () => props.onModeChange('cpu')),
    renderModeOption('local', COPY.modeLocal, COPY.modeLocalDesc, props.mode === 'local', () => props.onModeChange('local')),
  ]);
  const nodes: Node[] = [
    h('div', undefined, [h('h2', undefined, [COPY.setupTitle]), h('p', 'setup-subtitle', [COPY.setupSubtitle])]),
    modeFieldset,
    renderOpeningGroup(props.opening, props.onOpeningChange),
  ];
  if (props.mode === 'cpu' && props.opening === 'basic') {
    nodes.push(renderFirstMoveGroup(props.firstPlayer, props.onFirstPlayerChange));
  }
  if (props.mode === 'cpu') nodes.push(renderDifficultyGroup(props.level, props.onLevelChange));
  nodes.push(
    h('p', 'turn-sub', [setupSummaryNote(props)]),
    buttonEl(COPY.startGame, props.onStart, { className: 'btn-primary btn-full', testId: 'btn-start' }),
  );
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
