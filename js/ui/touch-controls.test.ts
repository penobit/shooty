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
}));
vi.mock('../systems/input.ts', () => ({ input: state.input, lookBy: vi.fn() }));
vi.mock('../state.ts', () => ({ game: state.game, getEquippedWeapon: () => state.weapon }));
vi.mock('../systems/touch-shot.ts', () => ({ queueTouchSniperShot: state.queueShot }));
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
