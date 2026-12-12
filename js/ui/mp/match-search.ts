// <mp-match-search>: the quick-match "SEARCHING FOR MATCH" panel — animated radar, an
// elapsed mm:ss timer, mode/map chips and a short log of matchmaking status lines. The
// timer only runs while the element is in the document.
import { el, formatElapsed } from './format.ts';

const MAX_LINES = 5;
const TICK_MS = 250;

export class MatchSearchElement extends HTMLElement {
  private startedAt = Date.now();
  private timer = 0;
  private lastKey: string | null = null;
  private readonly clock = el('div', 'mm-searchClock', '00:00');
  private readonly chips = el('div', 'mm-chips');
  private readonly log = el('ul', 'mm-searchLog');

  connectedCallback(): void {
    // children are attached on first connect (custom element constructors must not add any)
    if (!this.clock.isConnected) {
      const radar = el('div', 'mm-radar');
      radar.setAttribute('aria-hidden', 'true');
      radar.append(
        el('span', 'mm-radarSweep'),
        el('span', 'mm-radarPulse'),
        el('span', 'mm-radarDot'),
      );
      this.clock.setAttribute('role', 'timer');
      this.log.setAttribute('aria-live', 'polite');
      this.append(radar, this.clock, this.chips, this.log);
    }
    this.render();
    window.clearInterval(this.timer);
    this.timer = window.setInterval(() => this.render(), TICK_MS);
  }

  disconnectedCallback(): void {
    window.clearInterval(this.timer);
    this.timer = 0;
  }

  /** Restart the elapsed timer (search start time, Date.now() based). */
  start(at = Date.now()): void {
    this.startedAt = at;
    this.render();
  }

  setChips(labels: readonly string[]): void {
    this.chips.replaceChildren(...labels.map((l) => el('span', 'mm-chip', l)));
  }

  /**
   * Add a status line. Consecutive lines with the same `key` replace each other (the
   * "searching" line updates in place instead of flooding the log).
   */
  pushStatus(text: string, key: string = text): void {
    const last = this.log.lastElementChild;
    if (last && this.lastKey === key) {
      last.textContent = text;
      return;
    }
    this.log.querySelectorAll('.current').forEach((li) => li.classList.remove('current'));
    this.log.append(el('li', 'current', text));
    while (this.log.childElementCount > MAX_LINES) this.log.firstElementChild?.remove();
    this.lastKey = key;
  }

  get elapsedText(): string {
    return this.clock.textContent ?? '';
  }

  private render(): void {
    this.clock.textContent = formatElapsed(Date.now() - this.startedAt);
  }
}

if (!customElements.get('mp-match-search'))
  customElements.define('mp-match-search', MatchSearchElement);

export function createMatchSearch(): MatchSearchElement {
  return document.createElement('mp-match-search') as MatchSearchElement;
}
