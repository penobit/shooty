// @vitest-environment jsdom
import { beforeAll, expect, it, vi } from 'vitest';
import { lookBy } from '../systems/input.ts';

const state = vi.hoisted(() => ({
  input: {
    keys: {} as Record<string, boolean>,
    pointerLocked: true,
    mouseDown: false,
    secondaryDown: false,
  },
  game: { started: true, gameOver: false, mode: 'mp', loadout: { grenade: 'smoke' } },
  weapon: 'ar',
  queueShot: vi.fn(),
  prepareGrenade: vi.fn(() => true),
  throwGrenade: vi.fn(),
  cancelGrenade: vi.fn(),
  candidate: null as { kind: 'revive' | 'plant' | 'defuse'; label: string } | null,
  active: false,
  pickup: false,
  start: vi.fn(),
  cancel: vi.fn(),
}));
vi.mock('../systems/input.ts', () => ({ input: state.input, lookBy: vi.fn() }));
vi.mock('../state.ts', () => ({ game: state.game, getEquippedWeapon: () => state.weapon }));
vi.mock('../systems/touch-shot.ts', () => ({ queueTouchSniperShot: state.queueShot }));
vi.mock('../systems/hold-action.ts', () => ({
  getActiveHoldAction: () => (state.active ? state.candidate : null),
  getHoldActionCandidate: () => state.candidate,
  beginHoldAction: () => {
    if (!state.candidate) return false;
    state.active = true;
    state.start();
    return true;
  },
  endHoldAction: () => {
    state.active = false;
    state.cancel();
  },
}));
vi.mock('../systems/weapon-drops.ts', () => ({
  getTargetedWeaponDrop: () => (state.pickup ? {} : null),
}));
vi.mock('../systems/grenade-drops.ts', () => ({ hasGrenadeSwapTarget: () => false }));
vi.mock('../systems/mp-game.ts', () => ({ isLocalDead: () => false }));
vi.mock('../systems/downed-state.ts', () => ({ isLocalDowned: () => false }));
vi.mock('../systems/grenades.ts', () => ({
  prepareGrenade: state.prepareGrenade,
  throwGrenade: state.throwGrenade,
  cancelGrenadeThrow: state.cancelGrenade,
}));
vi.mock('../systems/touch-session.ts', () => ({
  isTouchDevice: () => true,
  exitGameControl: vi.fn(),
}));

beforeAll(async () => {
  await import('./touch-controls.ts');
});

it.each(['revive', 'plant', 'defuse'] as const)(
  'toggles a timed %s action without cancelling on release',
  (kind) => {
    state.candidate = { kind, label: kind.toUpperCase() };
    state.active = false;
    state.start.mockClear();
    state.cancel.mockClear();
    const controls = document.createElement('touch-controls');
    document.body.append(controls);
    const button = controls.querySelector<HTMLButtonElement>('.touch-use')!;
    expect(button.getAttribute('aria-label')).toBe(kind.toUpperCase());
    button.dispatchEvent(new MouseEvent('pointerdown'));
    button.dispatchEvent(new MouseEvent('pointerup'));
    expect(state.start).toHaveBeenCalledOnce();
    expect(state.cancel).not.toHaveBeenCalled();
    button.dispatchEvent(new MouseEvent('pointerdown'));
    expect(state.cancel).toHaveBeenCalledOnce();
    controls.remove();
    state.candidate = null;
  },
);

it('uses a tap for instant pickups without starting a timed action', () => {
  state.pickup = true;
  state.start.mockClear();
  const controls = document.createElement('touch-controls');
  document.body.append(controls);
  const button = controls.querySelector<HTMLButtonElement>('.touch-use')!;
  expect(button.hidden).toBe(false);
  expect(button.getAttribute('aria-label')).toBe('PICK UP');
  const events: string[] = [];
  const record = (e: KeyboardEvent): void => {
    if (e.code === 'KeyF') events.push(e.type);
  };
  document.addEventListener('keydown', record);
  document.addEventListener('keyup', record);
  button.dispatchEvent(new MouseEvent('pointerdown'));
  button.dispatchEvent(new MouseEvent('pointerup'));
  expect(events).toEqual(['keydown', 'keyup']);
  expect(state.start).not.toHaveBeenCalled();
  document.removeEventListener('keydown', record);
  document.removeEventListener('keyup', record);
  controls.remove();
  state.pickup = false;
});

it('aims and throws both grenade types on release, and cancels interrupted touches', () => {
  state.prepareGrenade.mockClear();
  state.throwGrenade.mockClear();
  state.cancelGrenade.mockClear();
  const controls = document.createElement('touch-controls');
  document.body.append(controls);
  const primary = controls.querySelector<HTMLButtonElement>('.touch-grenade-primary')!;
  const secondary = controls.querySelector<HTMLButtonElement>('.touch-grenade-secondary')!;
  primary.setPointerCapture = vi.fn();
  secondary.setPointerCapture = vi.fn();
  const pointer = (button: HTMLElement, type: string, id: number, x = 0): void => {
    const event = new MouseEvent(type, { clientX: x });
    Object.defineProperty(event, 'pointerId', { value: id });
    button.dispatchEvent(event);
  };
  pointer(primary, 'pointerdown', 1);
  expect(state.prepareGrenade).toHaveBeenLastCalledWith('explosive');
  expect(state.throwGrenade).not.toHaveBeenCalled();
  pointer(primary, 'pointermove', 1, 10);
  expect(lookBy).toHaveBeenCalledWith(15, 0);
  pointer(primary, 'pointerup', 1);
  expect(state.throwGrenade).toHaveBeenLastCalledWith('explosive');
  pointer(secondary, 'pointerdown', 2);
  expect(state.prepareGrenade).toHaveBeenLastCalledWith('smoke');
  pointer(secondary, 'pointercancel', 2);
  expect(state.cancelGrenade).toHaveBeenCalledOnce();
  expect(state.throwGrenade).toHaveBeenCalledTimes(1);
  pointer(secondary, 'pointerdown', 3);
  pointer(secondary, 'pointerup', 3);
  expect(state.throwGrenade).toHaveBeenLastCalledWith('smoke');
  controls.remove();
});

it('uses the loadout shortcut instead of the primary grenade shortcut', () => {
  const controls = document.createElement('touch-controls');
  document.body.append(controls);
  const button = controls.querySelector<HTMLButtonElement>('.touch-loadout')!;
  button.setPointerCapture = vi.fn();
  const keydown = vi.fn();
  document.addEventListener('keydown', keydown);
  button.dispatchEvent(new MouseEvent('pointerdown'));
  expect(keydown.mock.calls[0]?.[0]).toMatchObject({ code: 'KeyL', key: 'l' });
  document.removeEventListener('keydown', keydown);
  controls.remove();
});

it('shows a multiplayer mic button that dispatches the voice toggle key', () => {
  const controls = document.createElement('touch-controls');
  document.body.append(controls);
  const mic = controls.querySelector<HTMLButtonElement>('.touch-mic')!;
  expect(mic.hidden).toBe(false);
  mic.setPointerCapture = vi.fn();
  const keydown = vi.fn();
  document.addEventListener('keydown', keydown);
  mic.dispatchEvent(new MouseEvent('pointerdown'));
  expect(keydown.mock.calls[0]?.[0]).toMatchObject({ code: 'KeyK', key: 'k' });
  document.removeEventListener('keydown', keydown);
  controls.remove();
});

it('holds aim without firing a sniper until release, and cancels without firing', () => {
  state.weapon = 'sniper';
  state.queueShot.mockClear();
  const controls = document.createElement('touch-controls');
  document.body.append(controls);
  const button = controls.querySelector<HTMLButtonElement>('.touch-fire')!;
  button.setPointerCapture = vi.fn();
  const events: Array<[string, number, number]> = [];
  const record = (event: MouseEvent): void => {
    events.push([event.type, event.button, event.buttons]);
    state.input.secondaryDown = (event.buttons & 2) !== 0;
    state.input.mouseDown = (event.buttons & 1) !== 0;
  };
  document.addEventListener('mousedown', record);
  document.addEventListener('mouseup', record);
  button.dispatchEvent(new MouseEvent('pointerdown'));
  expect(events).toEqual([['mousedown', 2, 2]]);
  expect(state.queueShot).not.toHaveBeenCalled();
  button.dispatchEvent(new MouseEvent('pointerup'));
  expect(state.queueShot).toHaveBeenCalledOnce();
  button.dispatchEvent(new MouseEvent('pointerdown'));
  button.dispatchEvent(new MouseEvent('pointercancel'));
  expect(state.queueShot).toHaveBeenCalledOnce();
  document.removeEventListener('mousedown', record);
  document.removeEventListener('mouseup', record);
  controls.remove();
  state.weapon = 'ar';
});

it('sprints when the movement stick reaches its edge and stops on release', () => {
  const controls = document.createElement('touch-controls');
  document.body.append(controls);
  const stick = controls.querySelector<HTMLElement>('.touch-stick')!;
  stick.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect;
  stick.setPointerCapture = vi.fn();
  const pointer = (type: string, x: number, y: number): void => {
    const event = new MouseEvent(type, { clientX: x, clientY: y });
    Object.defineProperty(event, 'pointerId', { value: 1 });
    stick.dispatchEvent(event);
  };
  pointer('pointerdown', 50, 20);
  expect(state.input.keys['shift']).toBe(false);
  pointer('pointermove', 50, 0);
  expect(state.input.keys['shift']).toBe(true);
  pointer('pointerup', 50, 0);
  expect(state.input.keys['shift']).toBe(false);
  controls.remove();
});

it('presses aim and fire together and releases both', () => {
  const controls = document.createElement('touch-controls');
  document.body.append(controls);
  const button = controls.querySelector<HTMLButtonElement>('.touch-fire')!;
  button.setPointerCapture = vi.fn();
  const events: Array<[string, number, number]> = [];
  const record = (event: MouseEvent): void => {
    events.push([event.type, event.button, event.buttons]);
    state.input.secondaryDown = (event.buttons & 2) !== 0;
    state.input.mouseDown = (event.buttons & 1) !== 0;
  };
  document.addEventListener('mousedown', record);
  document.addEventListener('mouseup', record);
  button.dispatchEvent(new MouseEvent('pointerdown', { clientX: 10, clientY: 10 }));
  button.dispatchEvent(new MouseEvent('pointermove', { clientX: 20, clientY: 15 }));
  expect(lookBy).toHaveBeenCalledWith(15, 7.5);
  button.dispatchEvent(new MouseEvent('pointerup'));
  expect(events).toEqual([
    ['mousedown', 2, 3],
    ['mousedown', 0, 3],
    ['mouseup', 2, 0],
    ['mouseup', 0, 0],
  ]);
  document.removeEventListener('mousedown', record);
  document.removeEventListener('mouseup', record);
  controls.remove();
});
