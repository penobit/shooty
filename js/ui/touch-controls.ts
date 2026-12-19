import { input, lookBy } from '../systems/input.ts';
import { game, getEquippedWeapon } from '../state.ts';
import { exitGameControl, isTouchDevice } from '../systems/touch-session.ts';
import { queueTouchSniperShot } from '../systems/touch-shot.ts';
import { cancelGrenadeThrow, prepareGrenade, throwGrenade } from '../systems/grenades.ts';
import type { GrenadeKind } from '../weapons/grenades.ts';
import {
  beginHoldAction,
  endHoldAction,
  getActiveHoldAction,
  getHoldActionCandidate,
} from '../systems/hold-action.ts';
import { getTargetedWeaponDrop } from '../systems/weapon-drops.ts';
import { hasGrenadeSwapTarget } from '../systems/grenade-drops.ts';
import { isLocalDead } from '../systems/mp-game.ts';
import { isLocalDowned } from '../systems/downed-state.ts';

const actions = [
  ['AIM AND FIRE', 'fire'],
  ['ADS', 'ads'],
  ['JUMP', ' '],
  ['CROUCH', 'c'],
  ['RELOAD', 'r'],
  ['SWITCH', 'q'],
  ['USE', 'f'],
  ['PLATE', '4'],
  ['PRIMARY GRENADE', 'grenade-primary'],
  ['SECONDARY GRENADE', 'grenade-secondary'],
  ['LOADOUT', 'l'],
  ['MIC', 'k'],
  ['PAUSE', 'pause'],
] as const;

const icons: Record<string, string> = {
  fire: '<path d="M5 19 16 8m-8 9 3 3m2-11 3 3m-1-6 3-3 3 3-3 3M5 19l-2 2"/>',
  ads: '<circle cx="12" cy="12" r="7"/><path d="M12 2v6m0 8v6M2 12h6m8 0h6"/>',
  ' ': '<path d="M5 16 12 8l7 8M12 8v12"/>',
  c: '<circle cx="15" cy="5" r="2"/><path d="m14 8-4 4 5 2 3 5M10 12l-4 5h7"/>',
  Shift: '<circle cx="15" cy="4" r="2"/><path d="m14 7-4 4-4-1m4 1 4 3-3 6m3-6 5 1"/>',
  r: '<path d="M19 8a8 8 0 1 0 1 7M19 3v5h-5"/>',
  q: '<path d="M4 8h15l-3-3m3 3-3 3M20 16H5l3-3m-3 3 3 3"/>',
  f: '<path d="M8 12V6a2 2 0 0 1 4 0v5-4a2 2 0 0 1 4 0v5-3a2 2 0 0 1 4 0v6c0 4-3 6-7 6s-6-2-8-6l-1-2a2 2 0 0 1 3-2z"/>',
  '4': '<path d="M12 3 20 6v5c0 5-3 8-8 10-5-2-8-5-8-10V6zM12 8v7m-3-3h6"/>',
  l: '<path d="M5 7h14v13H5zM9 7V4h6v3m-3 4v5m-2-2h4"/>',
  'grenade-primary':
    '<path d="M9 7V5h6v2m-5-3c-3-4-6 0-3 2m8 0 3-2 2 2-3 3M8 9c-2 2-3 4-3 7a7 7 0 0 0 14 0c0-3-1-5-3-7zM8 13h8m-8 4h8"/>',
  'grenade-secondary':
    '<path d="M9 6V4h6v2m-5-2C7 0 4 4 7 6m8 0 3-2 2 2-3 3M8 8h8l1 3v9H7v-9zM8 14h8m-8 3h8"/>',
  k: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3m-4 0h8"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
};

export class TouchControls extends HTMLElement {
  private movePointer: number | null = null;
  private lookPointer: number | null = null;
  private lastX = 0;
  private lastY = 0;
  private frame = 0;
  private firePointer: number | null = null;
  private fireX = 0;
  private fireY = 0;
  private sniperHeld = false;
  private grenadePointer: number | null = null;
  private grenadeKind: GrenadeKind | null = null;
  private grenadeX = 0;
  private grenadeY = 0;

  connectedCallback(): void {
    if (!isTouchDevice()) return;
    this.innerHTML = `<div class="touch-look" aria-label="Drag to look"></div>
      <div class="touch-stick" aria-label="Movement joystick"><span></span></div>
      <div class="touch-actions">${actions.map(([label, action]) => `<button type="button" class="touch-${action.startsWith('grenade-') ? action : action === 'fire' ? 'fire' : label.toLowerCase()}" data-action="${action}" aria-label="${label}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[action]}</svg>${action === 'f' ? '<span></span>' : ''}</button>`).join('')}</div>`;
    const stick = this.querySelector<HTMLElement>('.touch-stick')!;
    const look = this.querySelector<HTMLElement>('.touch-look')!;
    stick.addEventListener('pointerdown', (event) => {
      if (this.movePointer !== null) return;
      this.movePointer = event.pointerId;
      stick.setPointerCapture(event.pointerId);
      this.move(event, stick);
    });
    stick.addEventListener('pointermove', (event) => {
      if (event.pointerId === this.movePointer) this.move(event, stick);
    });
    const stopMove = (event: PointerEvent): void => {
      if (event.pointerId !== this.movePointer) return;
      this.movePointer = null;
      for (const key of ['w', 'a', 's', 'd', 'shift']) input.keys[key] = false;
      stick.querySelector<HTMLElement>('span')!.style.transform = '';
    };
    stick.addEventListener('pointerup', stopMove);
    stick.addEventListener('pointercancel', stopMove);
    stick.addEventListener('lostpointercapture', stopMove);
    look.addEventListener('pointerdown', (event) => {
      if (this.lookPointer !== null) return;
      this.lookPointer = event.pointerId;
      this.lastX = event.clientX;
      this.lastY = event.clientY;
      look.setPointerCapture(event.pointerId);
    });
    look.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.lookPointer) return;
      lookBy((event.clientX - this.lastX) * 1.5, (event.clientY - this.lastY) * 1.5);
      this.lastX = event.clientX;
      this.lastY = event.clientY;
    });
    const stopLook = (event: PointerEvent): void => {
      if (event.pointerId === this.lookPointer) this.lookPointer = null;
    };
    look.addEventListener('pointerup', stopLook);
    look.addEventListener('pointercancel', stopLook);
    look.addEventListener('lostpointercapture', stopLook);
    for (const button of this.querySelectorAll<HTMLButtonElement>('button')) {
      const action = button.dataset.action!;
      const release = (event: PointerEvent): void => {
        if (action.startsWith('grenade-')) {
          if (event.pointerId !== this.grenadePointer || !this.grenadeKind) return;
          const kind = this.grenadeKind;
          this.grenadePointer = null;
          this.grenadeKind = null;
          if (event.type === 'pointerup' && input.pointerLocked && game.started && !game.gameOver)
            throwGrenade(kind);
          else cancelGrenadeThrow();
          return;
        }
        if (action === 'f') return;
        if (action === 'fire' && event.pointerId !== this.firePointer) return;
        if (action === 'fire') {
          this.firePointer = null;
          if (
            this.sniperHeld &&
            event.type === 'pointerup' &&
            input.pointerLocked &&
            getEquippedWeapon() === 'sniper'
          )
            queueTouchSniperShot();
        }
        this.action(action, false);
        if (action === 'fire') this.sniperHeld = false;
      };
      button.addEventListener('pointerdown', (event) => {
        if (action === 'f') {
          event.preventDefault();
          if (
            !input.pointerLocked ||
            !game.started ||
            game.gameOver ||
            isLocalDead() ||
            isLocalDowned()
          )
            return;
          if (getActiveHoldAction()) endHoldAction();
          else if (!beginHoldAction()) {
            this.action('f', true);
            this.action('f', false);
          }
          return;
        }
        if (action.startsWith('grenade-')) {
          if (this.grenadePointer !== null || !input.pointerLocked) return;
          event.preventDefault();
          const kind =
            action === 'grenade-primary' ? 'explosive' : (game.loadout.grenade ?? 'flash');
          if (!prepareGrenade(kind)) return;
          this.grenadePointer = event.pointerId;
          this.grenadeKind = kind;
          this.grenadeX = event.clientX;
          this.grenadeY = event.clientY;
          button.setPointerCapture(event.pointerId);
          return;
        }
        if (action === 'fire' && this.firePointer !== null) return;
        event.preventDefault();
        if (action === 'fire') {
          this.sniperHeld = getEquippedWeapon() === 'sniper';
          this.firePointer = event.pointerId;
          this.fireX = event.clientX;
          this.fireY = event.clientY;
        }
        button.setPointerCapture(event.pointerId);
        this.action(action, true);
      });
      button.addEventListener('pointermove', (event) => {
        if (action.startsWith('grenade-') && event.pointerId === this.grenadePointer) {
          lookBy((event.clientX - this.grenadeX) * 1.5, (event.clientY - this.grenadeY) * 1.5);
          this.grenadeX = event.clientX;
          this.grenadeY = event.clientY;
          return;
        }
        if (action !== 'fire' || event.pointerId !== this.firePointer) return;
        lookBy((event.clientX - this.fireX) * 1.5, (event.clientY - this.fireY) * 1.5);
        this.fireX = event.clientX;
        this.fireY = event.clientY;
      });
      button.addEventListener('pointerup', release);
      button.addEventListener('pointercancel', release);
      button.addEventListener('lostpointercapture', release);
    }
    const update = (): void => {
      const visible = input.pointerLocked && game.started && !game.gameOver;
      this.hidden = !visible;
      const mic = this.querySelector<HTMLButtonElement>('.touch-mic');
      if (mic) mic.hidden = game.mode !== 'mp';
      const use = this.querySelector<HTMLButtonElement>('.touch-use');
      if (use) {
        const active = getActiveHoldAction();
        const candidate = active ? null : getHoldActionCandidate();
        const pickup =
          !active &&
          !candidate &&
          (getTargetedWeaponDrop() !== null || (game.mode === 'mp' && hasGrenadeSwapTarget()));
        use.hidden =
          !visible || isLocalDead() || isLocalDowned() || (!active && !candidate && !pickup);
        const label = active ? 'CANCEL' : (candidate?.label ?? 'PICK UP');
        use.setAttribute('aria-label', label);
        const text = use.querySelector('span');
        if (text) text.textContent = label;
      }
      this.frame = requestAnimationFrame(update);
    };
    update();
  }

  disconnectedCallback(): void {
    cancelAnimationFrame(this.frame);
    if (this.grenadeKind) cancelGrenadeThrow();
    this.grenadeKind = null;
    this.grenadePointer = null;
  }

  private move(event: PointerEvent, stick: HTMLElement): void {
    const rect = stick.getBoundingClientRect();
    const x = (event.clientX - rect.left - rect.width / 2) / (rect.width / 2);
    const y = (event.clientY - rect.top - rect.height / 2) / (rect.height / 2);
    input.keys['w'] = y < -0.25;
    input.keys['s'] = y > 0.25;
    input.keys['a'] = x < -0.25;
    input.keys['d'] = x > 0.25;
    input.keys['shift'] = Math.hypot(x, y) >= 0.9;
    const scale = Math.max(1, Math.hypot(x, y));
    stick.querySelector<HTMLElement>('span')!.style.transform =
      `translate(${(x / scale) * 35}px, ${(y / scale) * 35}px)`;
  }

  private action(action: string, down: boolean): void {
    if (action === 'pause') {
      if (down) exitGameControl();
    } else if (action === 'fire' || action === 'ads') {
      if (action === 'fire') this.fireHeld = down;
      else this.aimHeld = down;
      const aiming = this.fireHeld || this.aimHeld;
      const buttons = (this.fireHeld && !this.sniperHeld ? 1 : 0) | (aiming ? 2 : 0);
      if (aiming !== input.secondaryDown)
        document.dispatchEvent(
          new MouseEvent(aiming ? 'mousedown' : 'mouseup', { button: 2, buttons }),
        );
      if (action === 'fire' && !this.sniperHeld)
        document.dispatchEvent(
          new MouseEvent(down ? 'mousedown' : 'mouseup', { button: 0, buttons }),
        );
    } else {
      const codes: Record<string, string> = { ' ': 'Space', Shift: 'ShiftLeft', '4': 'Digit4' };
      document.dispatchEvent(
        new KeyboardEvent(down ? 'keydown' : 'keyup', {
          key: action,
          code: codes[action] ?? `Key${action.toUpperCase()}`,
        }),
      );
    }
  }

  private fireHeld = false;
  private aimHeld = false;
}

customElements.define('touch-controls', TouchControls);
