// Low-health screen effects: blood on the screen edges that grows with damage taken and a
// black & white 3D view at/below LOW_HEALTH_FRACTION. Pure CSS (assets/styles.css); the
// greyscale is a CSS filter on the WebGL canvas (core/scene.ts appends it to <body>).
import { LOW_HEALTH_FRACTION } from '../net/protocol.ts';
import { bloodAmount, desaturation } from '../systems/vitals.ts';

class VitalsOverlayElement extends HTMLElement {
  connectedCallback(): void {
    if (this.firstChild) return;
    this.setAttribute('aria-hidden', 'true');
    this.innerHTML =
      '<div class="bloodLayer bloodEdge"></div>' +
      '<div class="bloodLayer bloodSplatter"></div>' +
      '<div class="bloodLayer bloodPulse"></div>';
  }
}

if (!customElements.get('vitals-overlay'))
  customElements.define('vitals-overlay', VitalsOverlayElement);

let downedVisual = false;
let shownBlood = -1;
let shownCritical: boolean | null = null;
let shownFilter: string | null = null;

/** Downed players see normal colours and no blood (set by the downed/revive module). */
export function setLocalDownedVisual(downed: boolean): void {
  downedVisual = downed;
}

export function isLocalDownedVisual(): boolean {
  return downedVisual;
}

function getCanvas(): HTMLCanvasElement | null {
  return document.querySelector<HTMLCanvasElement>('body > canvas');
}

function apply(blood: number, desat: number, critical: boolean): void {
  const overlay = document.querySelector<HTMLElement>('vitals-overlay');
  const b = Math.round(blood * 100) / 100;
  if (overlay && b !== shownBlood) {
    overlay.style.setProperty('--blood', String(b));
    shownBlood = b;
  }
  if (overlay && critical !== shownCritical) {
    overlay.classList.toggle('critical', critical);
    shownCritical = critical;
  }
  const d = Math.round(desat * 100) / 100;
  const filter = d > 0 ? `grayscale(${d}) contrast(${(1 + d * 0.12).toFixed(3)})` : '';
  const canvas = getCanvas();
  if (canvas && filter !== shownFilter) {
    canvas.style.filter = filter;
    shownFilter = filter;
  }
}

/** Per frame: drives blood and greyscale from the local hp fraction (0..1). */
export function updateVitalsEffects(hpFraction: number, downed: boolean): void {
  const f = Number.isFinite(hpFraction) ? Math.min(1, Math.max(0, hpFraction)) : 1;
  if (downed) {
    apply(0, 0, false);
    return;
  }
  apply(bloodAmount(f), desaturation(f, LOW_HEALTH_FRACTION), f <= LOW_HEALTH_FRACTION);
}

/** Clears every effect (death, game reset, menus). */
export function resetVitalsEffects(): void {
  apply(0, 0, false);
}
