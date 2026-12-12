// Small inline SVG icons for the multiplayer menus (tiles, roster rows, mode card). Built
// with DOM calls only; every icon is a 24x24 viewBox of stroked / filled paths.

const NS = 'http://www.w3.org/2000/svg';

export type MpIconName =
  | 'bolt'
  | 'plus'
  | 'list'
  | 'key'
  | 'rifle'
  | 'globe'
  | 'lan'
  | 'check'
  | 'dot'
  | 'crown'
  | 'emblem'
  | 'search';

/** [path data, filled] pairs per icon. Unfilled paths are stroked with currentColor. */
const PATHS: Record<MpIconName, ReadonlyArray<readonly [string, boolean]>> = {
  bolt: [['M13 2 4 14h7l-1 8 9-12h-7z', true]],
  plus: [['M12 4v16M4 12h16', false]],
  list: [['M4 6h16M4 12h16M4 18h10', false]],
  key: [
    ['M14 10a4 4 0 1 0-1.2 2.8L20 20M17 17l2-2', false],
    ['M10 10m-1 0a1 1 0 1 0 2 0a1 1 0 1 0-2 0', true],
  ],
  rifle: [['M2 11h13l2-2h5v3h-4l-1 2h-3l-1 4H9l1-4H2z', true]],
  globe: [
    ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', false],
  ],
  lan: [['M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4', false]],
  check: [['M5 12.5 10 17 19 7', false]],
  dot: [['M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0', true]],
  crown: [['M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z', true]],
  emblem: [
    ['M12 2 21 6v6c0 5-4 9-9 10-5-1-9-5-9-10V6z', false],
    ['M12 7l1.5 3.2 3.5.4-2.6 2.4.7 3.5L12 14.8 8.9 16.5l.7-3.5L7 10.6l3.5-.4z', true],
  ],
  search: [['M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 21 21', false]],
};

export function mpIcon(name: MpIconName, cls = 'mm-icon'): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  svg.dataset['icon'] = name;
  for (const [d, filled] of PATHS[name]) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    if (filled) p.setAttribute('fill', 'currentColor');
    else {
      p.setAttribute('fill', 'none');
      p.setAttribute('stroke', 'currentColor');
      p.setAttribute('stroke-width', '2');
      p.setAttribute('stroke-linecap', 'round');
      p.setAttribute('stroke-linejoin', 'round');
    }
    svg.append(p);
  }
  return svg;
}
