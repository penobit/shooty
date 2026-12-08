import * as THREE from 'three';
import {
  FIREARM_CATALOG,
  FIREARM_CATEGORIES,
  FIREARM_KEYS,
  type FirearmKey,
} from '../weapons/catalog.ts';
import { buildFirearmModel } from '../models/weapons/firearms.ts';
import { game } from '../state.ts';
import { canKitBuyWeapon } from '../weapons/kits.ts';
import { buySoloWeapon, getBuySeconds } from '../systems/weapon-actions.ts';
import {
  isLocalDead,
  isMultiplayerWeaponActionPending,
  mpBuyOpeningWeapon,
} from '../systems/mp-game.ts';
import { flashMessage, showMenu } from './hud.ts';

class GameBuyMenu extends HTMLElement {
  private dialog?: HTMLDialogElement;
  private timer?: HTMLElement;
  private buttons: HTMLButtonElement[] = [];
  private selected: FirearmKey | null = null;
  private confirmButton?: HTMLButtonElement;
  private preview?: HTMLElement;
  private previewName?: HTMLElement;
  private previewDetails?: HTMLElement;
  private renderer?: THREE.WebGLRenderer;
  private previewScene = new THREE.Scene();
  private previewCamera = new THREE.OrthographicCamera();
  private previewModels = new Map<FirearmKey, THREE.Group>();
  private resizeObserver?: ResizeObserver;

  connectedCallback(): void {
    if (this.dialog) return;
    this.innerHTML = `
      <dialog class="buy-dialog" aria-labelledby="buyTitle">
        <header><h2 id="buyTitle">Buy weapons</h2><span class="buy-timer" role="timer"></span>
          <button type="button" class="buy-close">Back to game</button></header>
        <div class="buy-content">
          <div class="buy-categories"></div>
          <section class="buy-preview" aria-label="Selected weapon preview">
            <div class="buy-preview-stage"></div>
            <h3 class="buy-preview-name">Select a weapon</h3>
            <p class="buy-preview-details">Choose a weapon to preview it before buying.</p>
            <div class="buy-actions">
              <button type="button" class="buy-confirm" disabled>Confirm</button>
              <button type="button" class="buy-cancel" disabled>Cancel</button>
            </div>
          </section>
        </div>
      </dialog>`;
    const dialog = this.querySelector('dialog')!;
    this.dialog = dialog;
    this.timer = dialog.querySelector('.buy-timer')!;
    dialog.querySelector('.buy-close')!.addEventListener('click', () => this.close());
    this.preview = dialog.querySelector('.buy-preview-stage')!;
    this.previewName = dialog.querySelector('.buy-preview-name')!;
    this.previewDetails = dialog.querySelector('.buy-preview-details')!;
    this.confirmButton = dialog.querySelector('.buy-confirm')!;
    this.confirmButton.addEventListener('click', () => this.purchase());
    dialog.querySelector('.buy-cancel')!.addEventListener('click', () => this.select(null));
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
        button.addEventListener('click', () => this.select(key));
        this.buttons.push(button);
        section.append(button);
      }
      grid.append(section);
    }
  }

  disconnectedCallback(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.renderer?.domElement.remove();
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
    for (const model of this.previewModels.values()) {
      model.traverse((part) => {
        if (part instanceof THREE.Mesh) part.geometry.dispose();
      });
    }
    this.previewModels.clear();
    this.previewScene.clear();
    this.renderer = undefined;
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
    this.select(null);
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
      const weapon = button.dataset.weapon as FirearmKey;
      const allowed = canKitBuyWeapon(game.kit, weapon);
      button.hidden = !allowed;
      button.parentElement!.hidden = !Array.from(
        button.parentElement!.querySelectorAll<HTMLButtonElement>('button'),
      ).some((item) => canKitBuyWeapon(game.kit, item.dataset.weapon as FirearmKey));
      if (button.disabled !== (disabled || !allowed)) button.disabled = disabled || !allowed;
      const selected = String(this.selected === button.dataset.weapon);
      if (button.getAttribute('aria-pressed') !== selected)
        button.setAttribute('aria-pressed', selected);
      button.classList.toggle(
        'owned',
        game.weaponSlots.includes(button.dataset.weapon as FirearmKey),
      );
    }
    if (this.confirmButton) this.confirmButton.disabled = disabled || this.selected === null;
    const cancelButton = this.dialog?.querySelector<HTMLButtonElement>('.buy-cancel');
    if (cancelButton) cancelButton.disabled = this.selected === null;
  }

  private select(key: FirearmKey | null): void {
    if (key && !canKitBuyWeapon(game.kit, key)) return;
    this.selected = key;
    if (this.previewName)
      this.previewName.textContent = key ? FIREARM_CATALOG[key].name : 'Select a weapon';
    if (this.previewDetails) {
      this.previewDetails.textContent = key
        ? `${FIREARM_CATALOG[key].category} · ${FIREARM_CATALOG[key].magazine} rounds · ${FIREARM_CATALOG[key].damage} damage`
        : 'Choose a weapon to preview it before buying.';
    }
    this.renderPreview();
    this.update();
  }

  private renderPreview(): void {
    if (!this.preview || !this.selected) {
      for (const model of this.previewModels.values()) model.removeFromParent();
      if (this.renderer && this.preview) this.renderer.clear();
      return;
    }
    if (!this.renderer) {
      try {
        this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.preview.append(this.renderer.domElement);
        this.previewScene.add(new THREE.AmbientLight(0xffffff, 2.2));
        const light = new THREE.DirectionalLight(0xffffff, 3);
        light.position.set(2, 4, -3);
        this.previewScene.add(light);
        this.resizeObserver = new ResizeObserver(() => this.drawPreview());
        this.resizeObserver.observe(this.preview);
      } catch {
        this.preview.textContent = '3D preview unavailable';
        return;
      }
    }
    for (const model of this.previewModels.values()) model.removeFromParent();
    let model = this.previewModels.get(this.selected);
    if (!model) {
      model = buildFirearmModel(this.selected, false);
      this.previewModels.set(this.selected, model);
    }
    this.previewScene.add(model);
    const bounds = new THREE.Box3().setFromObject(model);
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    const radius = Math.max(size.length() * 0.6, 0.35);
    this.previewCamera.position
      .copy(center)
      .add(new THREE.Vector3(1.7, 0.7, -1.1).normalize().multiplyScalar(radius * 3));
    this.previewCamera.lookAt(center);
    this.previewCamera.near = 0.01;
    this.previewCamera.far = radius * 8;
    this.previewCamera.updateProjectionMatrix();
    this.drawPreview();
  }

  private drawPreview(): void {
    if (!this.renderer || !this.preview || !this.selected) return;
    const width = this.preview.clientWidth;
    const height = this.preview.clientHeight;
    if (!width || !height) return;
    const model = this.previewModels.get(this.selected);
    if (!model) return;
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    const extent = Math.max(size.length() * 0.7, 0.45);
    const aspect = width / height;
    this.previewCamera.left = -extent * aspect;
    this.previewCamera.right = extent * aspect;
    this.previewCamera.top = extent;
    this.previewCamera.bottom = -extent;
    this.previewCamera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.renderer.render(this.previewScene, this.previewCamera);
  }

  private purchase(): void {
    if (
      !this.open ||
      !this.selected ||
      !getBuySeconds() ||
      isLocalDead() ||
      isMultiplayerWeaponActionPending() ||
      !canKitBuyWeapon(game.kit, this.selected)
    )
      return;
    const purchased =
      game.mode === 'mp' ? mpBuyOpeningWeapon(this.selected) : buySoloWeapon(this.selected);
    if (purchased) this.select(null);
    this.update();
  }

  private close(): void {
    this.dialog?.close();
    this.select(null);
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
