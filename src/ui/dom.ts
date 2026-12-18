import type { Stone } from '../domain/types';

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  children?: ReadonlyArray<Node | string>,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className !== undefined && className !== '') el.className = className;
  if (children !== undefined) {
    for (const child of children) {
      el.append(typeof child === 'string' ? document.createTextNode(child) : child);
    }
  }
  return el;
}

export type ButtonOpts = {
  readonly className?: string;
  readonly icon?: Node;
  readonly ariaLabel?: string;
  readonly disabled?: boolean;
  readonly testId?: string;
  readonly iconOnly?: boolean;
};

function applyButtonAttrs(btn: HTMLButtonElement, opts: ButtonOpts): void {
  if (opts.className !== undefined && opts.className !== '') btn.className = opts.className;
  if (opts.ariaLabel !== undefined) btn.setAttribute('aria-label', opts.ariaLabel);
  if (opts.disabled === true) btn.disabled = true;
  if (opts.testId !== undefined) btn.dataset['testid'] = opts.testId;
}

export function buttonEl(label: string, onClick: () => void, opts?: ButtonOpts): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  if (opts !== undefined) applyButtonAttrs(btn, opts);
  if (opts?.icon !== undefined) btn.append(opts.icon);
  if (opts?.iconOnly !== true && label !== '') btn.append(document.createTextNode(label));
  btn.addEventListener('click', onClick);
  return btn;
}

export function stoneDot(stone: Stone): HTMLSpanElement {
  const dot = document.createElement('span');
  dot.className = 'stone-dot';
  dot.dataset['stone'] = String(stone);
  dot.setAttribute('aria-hidden', 'true');
  return dot;
}
