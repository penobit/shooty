import type { GrenadeKind } from '../../weapons/grenades.ts';
import type { KitKey } from '../../weapons/kits.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Distinct canister silhouettes for grenade tiles and the detail preview. */
export function buildGrenadeIcon(kind: Exclude<GrenadeKind, 'explosive'>): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 64 96');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('loadoutGrenadeIcon');
  const body = document.createElementNS(SVG_NS, 'path');
  body.setAttribute(
    'd',
    kind === 'flash'
      ? 'M20 26 H44 L47 33 V82 Q47 89 40 89 H24 Q17 89 17 82 V33 Z'
      : 'M19 30 H45 L48 37 V79 Q48 87 41 87 H23 Q16 87 16 79 V37 Z',
  );
  body.setAttribute('fill', kind === 'flash' ? '#9eaab3' : '#718680');
  body.setAttribute('stroke', 'currentColor');
  body.setAttribute('stroke-width', '2');
  const detail = document.createElementNS(SVG_NS, 'path');
  detail.setAttribute(
    'd',
    kind === 'flash'
      ? 'M20 44 H44 M20 69 H44 M26 34 V80 M38 34 V80 M23 24 V16 H41 V24 M40 17 L51 12 L54 15 L45 31 M24 16 Q15 7 11 15 Q9 22 17 24'
      : 'M19 48 H45 M19 60 H45 M23 29 V20 H41 V29 M39 21 L51 16 L53 19 L45 34 M24 20 Q15 11 11 19 Q9 26 17 28',
  );
  detail.setAttribute('fill', 'none');
  detail.setAttribute('stroke', 'currentColor');
  detail.setAttribute('stroke-width', '3');
  detail.setAttribute('stroke-linecap', 'round');
  svg.append(body, detail);
  return svg;
}

const KIT_ICON_PATHS: Record<KitKey, string> = {
  // twin chevrons: frontline assault
  assault: 'M4 14l8-6 8 6v4l-8-6-8 6zM4 8l8-6 8 6v3l-8-6-8 6z',
  // scope reticle
  recon:
    'M12 3a9 9 0 110 18 9 9 0 010-18zm0 2.2a6.8 6.8 0 100 13.6 6.8 6.8 0 000-13.6zM11 1h2v6h-2zM11 17h2v6h-2zM1 11h6v2H1zM17 11h6v2h-6z',
  // wrench
  engineer:
    'M21 6.5a5 5 0 01-6.7 4.7L6.6 19a2 2 0 11-2.8-2.8l7.8-7.7A5 5 0 0116.5 2l-3 3 .9 3.6L18 9.5z',
  // medical cross
  medic: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
};

export function buildKitIcon(kit: KitKey): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('loadoutKitIcon');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', KIT_ICON_PATHS[kit]);
  path.setAttribute('fill', 'currentColor');
  path.setAttribute('fill-rule', 'evenodd');
  svg.append(path);
  return svg;
}
