// Hold-F prompt / progress HUD and the local "YOU ARE DOWN" panel (bomb mode). Self-contained:
// shadow DOM + inline styles, mounted lazily into #hud (or <body>) by getHoldActionPrompt().

export type HoldPromptTone = 'prompt' | 'progress' | 'downed';

export interface HoldPromptState {
  tone: HoldPromptTone;
  /** Main line, e.g. "HOLD F TO REVIVE Alice" or "YOU ARE DOWN". */
  title: string;
  /** Secondary line, e.g. "Bleeding out 12s". */
  detail?: string;
  /** 0..1 fill of the progress bar; omitted/null hides the bar. */
  progress?: number | null;
}

const STYLE = `
:host {
  position: fixed;
  left: 50%;
  top: 62%;
  transform: translateX(-50%);
  z-index: 15;
  pointer-events: none;
  font: 600 15px/1.3 system-ui, sans-serif;
  color: #fff;
  text-align: center;
  text-shadow: 0 1px 3px #000;
  letter-spacing: 1px;
}
:host([hidden]) { display: none; }
.box {
  min-width: 220px;
  padding: 8px 14px 10px;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.45);
}
.title { white-space: nowrap; }
.title b {
  display: inline-block;
  min-width: 1.4em;
  padding: 0 4px;
  margin: 0 2px;
  border: 1px solid rgba(255, 255, 255, 0.8);
  border-radius: 3px;
}
.detail { margin-top: 2px; font-size: 13px; opacity: 0.85; }
.bar {
  height: 6px;
  margin-top: 7px;
  border-radius: 3px;
  background: rgba(255, 255, 255, 0.18);
  overflow: hidden;
}
.fill {
  height: 100%;
  width: 0%;
  background: #4be08a;
  box-shadow: 0 0 6px #4be08a;
}
:host([tone='downed']) { top: 58%; }
:host([tone='downed']) .box { background: rgba(110, 0, 0, 0.45); }
:host([tone='downed']) .title { font-size: 22px; letter-spacing: 3px; color: #ff6b6b; }
`;

export class HoldActionPromptElement extends HTMLElement {
  private titleEl: HTMLElement | null = null;
  private detailEl: HTMLElement | null = null;
  private barEl: HTMLElement | null = null;
  private fillEl: HTMLElement | null = null;
  private shownKey = '';

  connectedCallback(): void {
    this.ensureDom();
  }

  private ensureDom(): void {
    if (this.titleEl) return;
    const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
    root.innerHTML =
      `<style>${STYLE}</style>` +
      '<div class="box"><div class="title"></div><div class="detail"></div>' +
      '<div class="bar"><div class="fill"></div></div></div>';
    this.titleEl = root.querySelector('.title');
    this.detailEl = root.querySelector('.detail');
    this.barEl = root.querySelector('.bar');
    this.fillEl = root.querySelector('.fill');
    if (!this.hasAttribute('hidden') && this.shownKey === '') this.hidden = true;
  }

  /** Shows `state`, or hides the prompt for null. Cheap to call every frame. */
  render(state: HoldPromptState | null): void {
    this.ensureDom();
    if (!state) {
      if (!this.hidden) this.hidden = true;
      this.shownKey = '';
      return;
    }
    const progress =
      state.progress === undefined || state.progress === null
        ? null
        : Math.round(Math.min(1, Math.max(0, state.progress)) * 1000) / 10;
    const key = `${state.tone}|${state.title}|${state.detail ?? ''}|${progress ?? ''}`;
    if (key === this.shownKey && !this.hidden) return;
    this.shownKey = key;
    this.hidden = false;
    this.setAttribute('tone', state.tone);
    if (this.titleEl) {
      // "HOLD F ..." renders the key as a keycap.
      const m = /^HOLD F (.*)$/.exec(state.title);
      if (m) {
        this.titleEl.textContent = 'HOLD ';
        const cap = document.createElement('b');
        cap.textContent = 'F';
        this.titleEl.append(cap, ' ' + (m[1] ?? ''));
      } else {
        this.titleEl.textContent = state.title;
      }
    }
    if (this.detailEl) {
      this.detailEl.textContent = state.detail ?? '';
      this.detailEl.hidden = !state.detail;
    }
    if (this.barEl) this.barEl.hidden = progress === null;
    if (this.fillEl && progress !== null) this.fillEl.style.width = `${progress}%`;
  }

  /** Current text (title + detail), for tests. */
  get text(): string {
    return `${this.titleEl?.textContent ?? ''} ${this.detailEl?.textContent ?? ''}`.trim();
  }
}

if (!customElements.get('hold-action-prompt'))
  customElements.define('hold-action-prompt', HoldActionPromptElement);

/** The single prompt element, created and appended to #hud (or <body>) on first use. */
export function getHoldActionPrompt(): HoldActionPromptElement {
  const existing = document.querySelector<HoldActionPromptElement>('hold-action-prompt');
  if (existing) return existing;
  const el = document.createElement('hold-action-prompt') as HoldActionPromptElement;
  el.hidden = true;
  (document.getElementById('hud') ?? document.body).appendChild(el);
  return el;
}
