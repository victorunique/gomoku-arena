const SVG_NS = 'http://www.w3.org/2000/svg';

function createIconSvg(paths: string, viewBox = '0 0 24 24', size = 18): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = paths;
  return svg;
}

export function brandLogoIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 28 28');
  svg.setAttribute('width', '26');
  svg.setAttribute('height', '26');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = [
    '<circle cx="7" cy="21" r="3.2" fill="var(--action)" />',
    '<circle cx="14" cy="14" r="3.2" fill="var(--action)" />',
    '<circle cx="21" cy="7" r="3.2" fill="var(--action)" />',
    '<circle cx="7" cy="14" r="2.2" fill="var(--muted)" />',
    '<circle cx="14" cy="21" r="2.2" fill="var(--muted)" />',
    '<circle cx="14" cy="7" r="2.2" fill="var(--muted)" />',
    '<circle cx="21" cy="14" r="2.2" fill="var(--muted)" />',
  ].join('');
  return svg;
}

export function helpIcon(): SVGSVGElement {
  return createIconSvg('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 5 .8c0 1.5-2.5 2-2.5 3.2"/><circle cx="12" cy="17" r="0.6" fill="currentColor"/>');
}

export function soundIcon(on: boolean): SVGSVGElement {
  return on
    ? createIconSvg('<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a9 9 0 0 1 0 12"/>')
    : createIconSvg('<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M22 9l-6 6"/><path d="M16 9l6 6"/>');
}

export function themeIcon(isDark: boolean): SVGSVGElement {
  return isDark
    ? createIconSvg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4l1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4l1.4-1.4"/>')
    : createIconSvg('<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>');
}

export function undoIcon(): SVGSVGElement {
  return createIconSvg('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 1 1 0 12h-3"/>');
}

export function hintIcon(): SVGSVGElement {
  return createIconSvg('<path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"/>');
}

export function zoomIcon(zoomed: boolean): SVGSVGElement {
  return zoomed
    ? createIconSvg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>')
    : createIconSvg('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M11 8v6M8 11h6"/>');
}

export function restartIcon(): SVGSVGElement {
  return createIconSvg('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>');
}

export function moreIcon(): SVGSVGElement {
  return createIconSvg('<circle cx="5" cy="12" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="19" cy="12" r="1.5" fill="currentColor"/>');
}

export function arrowIcon(dir: 'left' | 'up' | 'down' | 'right'): SVGSVGElement {
  const d =
    dir === 'left'
      ? 'M15 18l-6-6 6-6'
      : dir === 'right'
        ? 'M9 18l6-6-6-6'
        : dir === 'up'
          ? 'M18 15l-6-6-6 6'
          : 'M6 9l6 6 6-6';
  return createIconSvg(`<path d="${d}"/>`);
}
