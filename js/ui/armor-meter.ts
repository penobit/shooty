// Armor points bar (bottom-left HUD): one segment per plate's worth of armor plus the carried
// plate count. Flashes and shakes when the local player's armor breaks. Styles: assets/styles.css.
import { MAX_ARMOR_HP, PLATE_ARMOR } from '../net/protocol.ts';

const SEGMENTS = Math.max(1, Math.round(MAX_ARMOR_HP / PLATE_ARMOR));
const BREAK_MS = 600;

class ArmorMeterElement extends HTMLElement {
  private lastArmor = -1;
  private rendered = '';
  private breakTimer: ReturnType<typeof setTimeout> | undefined;

  connectedCallback(): void {
    if (this.firstChild) return;
    this.setAttribute('role', 'meter');
    this.setAttribute('aria-label', 'Armor');
    this.innerHTML =
      '<div class="armorMeterHead">' +
      '<span class="armorMeterLabel">ARMOR</span>' +
      '<span class="armorMeterPlates" title="Armor plates (press 4)">' +
      '<i class="armorMeterPlateIcon"></i>×<b class="armorMeterPlateCount">0</b></span>' +
      '</div>' +
      '<div class="armorMeterTrack">' +
      '<div class="armorMeterSeg"><div class="armorMeterFill"></div></div>'.repeat(SEGMENTS) +
      '</div>';
  }

  /** Updates the bar; returns true when armor just went from > 0 to 0. */
  update(armor: number, maxArmor: number, plates: number): boolean {
    const max = maxArmor > 0 ? maxArmor : MAX_ARMOR_HP;
    const value = Math.min(max, Math.max(0, Number.isFinite(armor) ? armor : 0));
    const broke = this.lastArmor > 0 && value <= 0;
    this.lastArmor = value;
    const key = value.toFixed(1) + '/' + max + '/' + plates;
    if (key !== this.rendered) {
      this.rendered = key;
      const seg = max / SEGMENTS;
      this.querySelectorAll<HTMLElement>('.armorMeterFill').forEach((fill, i) => {
        const f = Math.min(1, Math.max(0, (value - i * seg) / seg));
        fill.style.width = (f * 100).toFixed(1) + '%';
      });
      const count = this.querySelector('.armorMeterPlateCount');
      if (count) count.textContent = String(plates);
      this.classList.toggle('empty', value <= 0);
      this.classList.toggle('noPlates', plates <= 0);
      this.setAttribute('aria-valuenow', String(Math.round(value)));
      this.setAttribute('aria-valuemax', String(max));
    }
    if (broke) this.flashBreak();
    return broke;
  }

  flashBreak(): void {
    this.classList.remove('broke');
    void this.offsetWidth; // restart the animation
    this.classList.add('broke');
    clearTimeout(this.breakTimer);
    this.breakTimer = setTimeout(() => this.classList.remove('broke'), BREAK_MS);
  }
}

if (!customElements.get('armor-meter')) customElements.define('armor-meter', ArmorMeterElement);

function getMeter(): ArmorMeterElement | null {
  const el = document.querySelector('armor-meter');
  return el instanceof ArmorMeterElement ? el : null;
}

/** Per frame: shows `armor` / `maxArmor` and the plate count. True when the armor just broke. */
export function setArmorMeter(armor: number, maxArmor: number, plates: number): boolean {
  return getMeter()?.update(armor, maxArmor, plates) ?? false;
}

/** Plays the break flash/shake on the armor bar. */
export function flashArmorMeterBreak(): void {
  getMeter()?.flashBreak();
}
