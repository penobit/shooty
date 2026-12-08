// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  game: {
    started: true,
    gameOver: false,
    kit: 'assault' as 'assault' | 'recon' | 'engineer' | 'medic',
    weaponSlots: ['pistol', 'ar'] as string[],
    mode: 'solo' as 'solo' | 'mp',
  },
  buySeconds: 20,
  dead: false,
  pending: false,
  purchased: false,
  rendererFails: false,
  resizeCallbacks: [] as Array<() => void>,
  buySoloWeapon: vi.fn(() => mocks.purchased),
  mpBuyOpeningWeapon: vi.fn(() => mocks.purchased),
  flashMessage: vi.fn(),
  showMenu: vi.fn(),
}));

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  return {
    ...actual,
    WebGLRenderer: class {
      setPixelRatio = vi.fn();
      setSize = vi.fn();
      clear = vi.fn();
      render = vi.fn();
      dispose = vi.fn();
      forceContextLoss = vi.fn();
      domElement = document.createElement('canvas');
      constructor() {
        if (mocks.rendererFails) throw new Error('No WebGL');
      }
    },
  };
});
vi.mock('../state.ts', () => ({ game: mocks.game }));
vi.mock('../models/weapons/firearms.ts', async () => {
  const three = await import('three');
  return {
    buildFirearmModel: () => {
      const group = new three.Group();
      group.add(
        new three.Mesh(
          new three.BoxGeometry(1, 1, 1),
          new three.MeshBasicMaterial({ color: 0xffffff }),
        ),
      );
      return group;
    },
  };
});
vi.mock('../systems/weapon-actions.ts', () => ({
  buySoloWeapon: mocks.buySoloWeapon,
  getBuySeconds: () => mocks.buySeconds,
}));
vi.mock('../systems/mp-game.ts', () => ({
  isLocalDead: () => mocks.dead,
  isMultiplayerWeaponActionPending: () => mocks.pending,
  mpBuyOpeningWeapon: mocks.mpBuyOpeningWeapon,
}));
vi.mock('./hud.ts', () => ({ flashMessage: mocks.flashMessage, showMenu: mocks.showMenu }));

import './buy-menu-view.ts';

function openMenu(menu: HTMLElement): void {
  (menu as HTMLElement & { toggle(): void }).toggle();
}

function sizeStage(menu: HTMLElement, width = 200, height = 100): void {
  const stage = menu.querySelector<HTMLElement>('.buy-preview-stage')!;
  Object.defineProperty(stage, 'clientWidth', { configurable: true, value: width });
  Object.defineProperty(stage, 'clientHeight', { configurable: true, value: height });
}

describe('game-buy-menu', () => {
  let menu: HTMLElement;
  const exitPointerLock = vi.fn<() => void>();

  beforeEach(() => {
    mocks.game.started = true;
    mocks.game.gameOver = false;
    mocks.game.kit = 'assault';
    mocks.game.weaponSlots = ['pistol', 'ar'];
    mocks.game.mode = 'solo';
    mocks.buySeconds = 20;
    mocks.dead = false;
    mocks.pending = false;
    mocks.purchased = false;
    mocks.rendererFails = false;
    mocks.resizeCallbacks.length = 0;
    mocks.buySoloWeapon.mockClear();
    mocks.mpBuyOpeningWeapon.mockClear();
    mocks.flashMessage.mockClear();
    mocks.showMenu.mockClear();
    Object.defineProperty(document, 'pointerLockElement', {
      configurable: true,
      value: document.body,
    });
    exitPointerLock.mockClear();
    document.exitPointerLock = exitPointerLock;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          mocks.resizeCallbacks.push(callback);
        }
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open');
    };
    menu = document.createElement('game-buy-menu');
    document.body.append(menu);
  });

  afterEach(() => {
    menu.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('builds weapon categories and only enables assault kit purchases', () => {
    openMenu(menu);
    const buttons = Array.from(menu.querySelectorAll<HTMLButtonElement>('[data-weapon]'));
    expect(buttons.length).toBeGreaterThan(0);
    expect(buttons.find((button) => button.dataset.weapon === 'ar')?.hidden).toBe(false);
    expect(
      buttons.find((button) => button.dataset.weapon === 'sniper')?.parentElement?.hidden,
    ).toBe(true);
    expect(
      buttons.find((button) => button.dataset.weapon === 'pistol')?.classList.contains('owned'),
    ).toBe(true);
  });

  it('opens only while pointer locked and the buy window is available', () => {
    const toggle = (menu as HTMLElement & { toggle(): void }).toggle.bind(menu);
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, value: null });
    toggle();
    expect(menu.querySelector('dialog')?.open).toBe(false);

    Object.defineProperty(document, 'pointerLockElement', {
      configurable: true,
      value: document.body,
    });
    mocks.buySeconds = 0;
    toggle();
    expect(menu.querySelector('dialog')?.open).toBe(false);
    expect(mocks.flashMessage).toHaveBeenCalledWith('Buy window closed');

    mocks.buySeconds = 20;
    toggle();
    expect(menu.querySelector('dialog')?.open).toBe(true);
    expect(exitPointerLock.mock.calls).toHaveLength(1);
    expect(menu.querySelector('[role="timer"]')?.textContent).toBe('20s left');

    toggle();
    expect(menu.querySelector('dialog')?.open).toBe(false);
  });

  it('updates preview selection and routes a confirmed purchase to solo weapon actions', () => {
    openMenu(menu);
    sizeStage(menu);
    const rifle = menu.querySelector<HTMLButtonElement>('[data-weapon="ar"]');
    expect(rifle).not.toBeNull();
    rifle?.click();
    expect(menu.querySelector('.buy-preview-name')?.textContent).toBe('M4A1');
    expect(menu.querySelector('.buy-preview-details')?.textContent).toContain('rounds');
    expect(menu.querySelector('.buy-preview-stage')?.textContent).toBe('');
    expect(menu.querySelector('.buy-preview-stage canvas')).not.toBeNull();
    expect(menu.querySelector<HTMLButtonElement>('.buy-confirm')?.disabled).toBe(false);
    expect(mocks.resizeCallbacks).toHaveLength(1);

    mocks.purchased = true;
    menu.querySelector<HTMLButtonElement>('.buy-confirm')?.click();
    expect(mocks.buySoloWeapon.mock.calls[0]).toEqual(['ar']);
    expect(menu.querySelector('.buy-preview-name')?.textContent).toBe('Select a weapon');
  });

  it('reuses models, redraws on resize, and closes through cancel/backdrop paths', () => {
    openMenu(menu);
    sizeStage(menu);
    menu.querySelector<HTMLButtonElement>('[data-weapon="ar"]')?.click();
    mocks.resizeCallbacks[0]?.();
    menu.querySelector<HTMLButtonElement>('[data-weapon="pistol"]')?.click();
    menu.querySelector<HTMLButtonElement>('[data-weapon="ar"]')?.click();
    expect(menu.querySelectorAll('.buy-preview-stage canvas')).toHaveLength(1);

    const dialog = menu.querySelector('dialog')!;
    const cancelEvent = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(cancelEvent);
    expect(cancelEvent.defaultPrevented).toBe(true);
    expect(dialog.open).toBe(false);

    openMenu(menu);
    menu.querySelector<HTMLButtonElement>('[data-weapon="ar"]')?.click();
    menu.querySelector<HTMLButtonElement>('.buy-cancel')?.click();
    expect(dialog.open).toBe(true);
    expect(menu.querySelector('.buy-preview-name')?.textContent).toBe('Select a weapon');

    openMenu(menu);
    menu.querySelector<HTMLButtonElement>('.buy-close')?.click();
    expect(dialog.open).toBe(false);

    (menu as HTMLElement & { update(): void }).update();
    expect(dialog.open).toBe(false);

    menu.remove();
    document.body.append(menu);
    expect(menu.querySelectorAll('dialog')).toHaveLength(1);
  });

  it('restores pointer lock when closing', async () => {
    const requestPointerLock = vi.fn(async () => undefined);
    Object.defineProperty(document.body, 'requestPointerLock', {
      configurable: true,
      value: requestPointerLock,
    });
    openMenu(menu);
    menu.querySelector<HTMLButtonElement>('.buy-close')?.click();
    await Promise.resolve();
    expect(requestPointerLock).toHaveBeenCalled();
    expect(mocks.showMenu).not.toHaveBeenCalled();
  });

  it('falls back to the menu when pointer lock is refused or throws', async () => {
    Object.defineProperty(document.body, 'requestPointerLock', {
      configurable: true,
      value: vi.fn(() => Promise.reject(new Error('Denied'))),
    });
    openMenu(menu);
    menu.querySelector<HTMLButtonElement>('.buy-close')?.click();
    await Promise.resolve();
    await Promise.resolve();
    expect(mocks.showMenu).toHaveBeenCalledTimes(1);

    Object.defineProperty(document.body, 'requestPointerLock', {
      configurable: true,
      value: () => {
        throw new Error('Unavailable');
      },
    });
    openMenu(menu);
    menu.querySelector<HTMLButtonElement>('.buy-close')?.click();
    expect(mocks.showMenu).toHaveBeenCalledTimes(2);
  });

  it('guards purchases and routes multiplayer purchases', () => {
    openMenu(menu);
    (menu as unknown as { purchase(): void }).purchase();
    expect(mocks.buySoloWeapon).not.toHaveBeenCalled();

    (menu as unknown as { select(key: string | null): void }).select('sniper');
    expect(menu.querySelector('.buy-preview-name')?.textContent).toBe('Select a weapon');

    mocks.game.mode = 'mp';
    sizeStage(menu);
    menu.querySelector<HTMLButtonElement>('[data-weapon="ar"]')?.click();
    menu.querySelector<HTMLButtonElement>('.buy-confirm')?.click();
    expect(mocks.mpBuyOpeningWeapon).toHaveBeenCalledWith('ar');
    expect(mocks.buySoloWeapon).not.toHaveBeenCalled();
  });

  it('closes the dialog when the game ends or the player dies', () => {
    openMenu(menu);
    const update = (menu as unknown as { update(): void }).update.bind(menu);
    mocks.game.gameOver = true;
    update();
    expect(menu.querySelector('dialog')?.open).toBe(false);

    mocks.game.gameOver = false;
    mocks.purchased = false;
    mocks.dead = false;
    openMenu(menu);
    mocks.dead = true;
    update();
    expect(menu.querySelector('dialog')?.open).toBe(false);
  });

  it('skips preview drawing without a renderer, size or model', () => {
    const draw = (menu as unknown as { drawPreview(): void }).drawPreview.bind(menu);
    draw();
    openMenu(menu);
    sizeStage(menu);
    menu.querySelector<HTMLButtonElement>('[data-weapon="ar"]')?.click();

    (menu as unknown as { select(key: string | null): void }).select(null);
    draw();

    menu.querySelector<HTMLButtonElement>('[data-weapon="ar"]')?.click();
    sizeStage(menu, 0, 0);
    mocks.resizeCallbacks[0]?.();

    sizeStage(menu);
    (menu as unknown as { previewModels: Map<unknown, unknown> }).previewModels.clear();
    draw();
    expect(mocks.showMenu).not.toHaveBeenCalled();
  });

  it('shows a text fallback when WebGL is unavailable', () => {
    mocks.rendererFails = true;
    openMenu(menu);
    sizeStage(menu);
    menu.querySelector<HTMLButtonElement>('[data-weapon="ar"]')?.click();
    expect(menu.querySelector('.buy-preview-stage')?.textContent).toBe('3D preview unavailable');
  });

  it('disposes preview resources when disconnected', () => {
    openMenu(menu);
    sizeStage(menu);
    menu.querySelector<HTMLButtonElement>('[data-weapon="ar"]')?.click();
    expect(menu.querySelector('.buy-preview-stage canvas')).not.toBeNull();
    menu.remove();
    expect(menu.querySelector('.buy-preview-stage canvas')).toBeNull();
  });
});
