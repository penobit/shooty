import {
  FIREARM_CATALOG,
  FIREARM_CATEGORIES,
  FIREARM_KEYS,
  type FirearmKey,
} from '../weapons/catalog';
import { game } from '../state';
import { buySoloWeapon, getBuySeconds } from '../systems/weapon-actions';
import {
  isLocalDead,
  isMultiplayerWeaponActionPending,
  mpBuyOpeningWeapon,
} from '../systems/mp-game';
import { flashMessage, showMenu } from './hud';

class GameBuyMenu extends HTMLElement {
  private dialog?: HTMLDialogElement;
  private timer?: HTMLElement;
  private buttons: HTMLButtonElement[] = [];

  connectedCallback(): void {
    if (this.dialog) return;
    this.innerHTML = `
      <dialog class="buy-dialog" aria-labelledby="buyTitle">
        <header><h2 id="buyTitle">Buy weapons</h2><span class="buy-timer" role="timer"></span>
          <button type="button" class="buy-close">Back to game</button></header>
        <div class="buy-categories"></div>
      </dialog>`;
    const dialog = this.querySelector('dialog')!;
    this.dialog = dialog;
    this.timer = dialog.querySelector('.buy-timer')!;
    dialog.querySelector('button')!.addEventListener('click', () => this.close());
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      this.close();
    });
    const grid = dialog.querySelector('.buy-categories')!;
    for (const category of FIREARM_CATEGORIES) {
      const section = document.createElement('section');
      const title = document.createElement('h3');
      title.textContent = category;
      section.append(title);
      for (const key of FIREARM_KEYS) {
        const weapon = FIREARM_CATALOG[key];
        if (weapon.category !== category) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.weapon = key;
        button.textContent = weapon.name;
        button.addEventListener('click', () => this.purchase(key));
        this.buttons.push(button);
        section.append(button);
      }
      grid.append(section);
    }
  }

  get open(): boolean {
    return this.dialog?.open === true;
  }

  toggle(): void {
    if (this.open) {
      this.close();
      return;
    }
    if (!document.pointerLockElement || !this.dialog) return;
    if (!getBuySeconds() || isLocalDead()) {
      flashMessage('Buy window closed');
      return;
    }
    this.dialog.showModal();
    document.exitPointerLock();
    this.update();
  }

  update(): void {
    if (!this.open || !this.timer) return;
    if (!game.started || game.gameOver || isLocalDead()) {
      this.dialog?.close();
      return;
    }
    const seconds = getBuySeconds();
    const label = seconds ? `${seconds}s left` : 'Buy window closed';
    if (this.timer.textContent !== label) this.timer.textContent = label;
    const disabled = !seconds || isMultiplayerWeaponActionPending();
    for (const button of this.buttons) {
      if (button.disabled !== disabled) button.disabled = disabled;
      const owned = String(game.weaponSlots.some((weapon) => weapon === button.dataset.weapon));
      if (button.getAttribute('aria-pressed') !== owned) button.setAttribute('aria-pressed', owned);
    }
  }

  private purchase(key: FirearmKey): void {
    if (!this.open || !getBuySeconds() || isLocalDead()) return;
    if (game.mode === 'mp') mpBuyOpeningWeapon(key);
    else buySoloWeapon(key);
    this.update();
  }

  private close(): void {
    this.dialog?.close();
    if (game.started && !game.gameOver && !isLocalDead()) {
      try {
        void Promise.resolve(document.body.requestPointerLock()).catch(() => showMenu());
      } catch {
        showMenu();
      }
    }
  }
}

if (!customElements.get('game-buy-menu')) customElements.define('game-buy-menu', GameBuyMenu);

export const buyMenu = document.querySelector<GameBuyMenu>('game-buy-menu');
