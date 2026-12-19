// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({
  listeners: new Set<(section: 'profile' | 'loadout' | 'prefs' | 'settings') => void>(),
  loadout: { primary: 'ak47', secondary: 'pistol' } as Record<string, unknown>,
}));
vi.mock('../../storage/store.ts', () => ({
  getLoadout: () => store.loadout,
  getProfile: () => ({ skin: 'soldier' }),
  onStoreChange: (fn: (section: 'profile' | 'loadout' | 'prefs' | 'settings') => void) => {
    store.listeners.add(fn);
    return () => store.listeners.delete(fn);
  },
}));

import type { LineupMember } from './lineup.ts';
import {
  BODY_CLASS,
  FADE_MS,
  isMenuStageActive,
  mountMenuStage,
  resetMenuStageForTests,
  setMenuStageFactory,
  type MenuStageRenderer,
} from './menu-stage.ts';

const member = (id: string, extra: Partial<LineupMember> = {}): LineupMember => ({
  id,
  name: id.toUpperCase(),
  team: 0,
  isHost: false,
  isMe: false,
  ready: false,
  ...extra,
});

function fakeRenderer(): MenuStageRenderer {
  return {
    canvas: document.createElement('canvas'),
    setVariant: vi.fn(),
    setTeam: vi.fn(),
    setLayout: vi.fn(),
    setSlotCount: vi.fn(),
    setSize: vi.fn(),
    sync: vi.fn(),
    render: vi.fn(),
    memberAnchor: vi.fn(() => ({ x: 10, y: 20, alpha: 1 })),
    slotAnchor: vi.fn(() => ({ x: 0, y: 0, alpha: 1 })),
    rotateShowcase: vi.fn(),
  };
}

beforeEach(() => {
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(() => 1),
  );
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
});

afterEach(() => {
  resetMenuStageForTests();
  setMenuStageFactory(null);
  document.body.replaceChildren();
  store.listeners.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('<menu-stage> singleton and body class', () => {
  it('mounts one element on <body> and reuses it', () => {
    const a = mountMenuStage();
    const b = mountMenuStage();
    expect(a).toBe(b);
    expect(a.parentElement).toBe(document.body);
    expect(document.querySelectorAll('menu-stage')).toHaveLength(1);
    expect(a.modeKind).toBe('off');
  });

  it('toggles the body class and the active flag with the mode', () => {
    const stage = mountMenuStage();
    expect(document.body.classList.contains(BODY_CLASS)).toBe(false);
    expect(isMenuStageActive()).toBe(false);
    stage.setMode({ kind: 'showcase' });
    expect(document.body.classList.contains(BODY_CLASS)).toBe(true);
    expect(isMenuStageActive()).toBe(true);
    expect(stage.dataset.mode).toBe('showcase');
    stage.setMode({ kind: 'off' });
    expect(document.body.classList.contains(BODY_CLASS)).toBe(false);
    expect(isMenuStageActive()).toBe(false);
    expect(stage.dataset.mode).toBe('off');
  });

  it('clears the body class when removed', () => {
    const stage = mountMenuStage();
    stage.setMode({ kind: 'showcase' });
    stage.remove();
    expect(document.body.classList.contains(BODY_CLASS)).toBe(false);
    expect(isMenuStageActive()).toBe(false);
  });
});

describe('<menu-stage> without WebGL', () => {
  it('shows the CSS fallback with a silhouette per operator and does not throw', () => {
    const stage = mountMenuStage();
    expect(() => stage.setMode({ kind: 'showcase' })).not.toThrow();
    expect(stage.renderMode).toBe('2d');
    expect(stage.querySelectorAll('.menu-stage-figure .lineup-silhouette')).toHaveLength(1);
    stage.setMode({
      kind: 'lobby',
      members: [member('me', { isMe: true }), member('a', { ready: true })],
      maxSlots: 4,
    });
    const figures = stage.querySelectorAll('.menu-stage-figure');
    expect(figures).toHaveLength(2);
    const names = Array.from(stage.querySelectorAll('.msp-name')).map((n) => n.textContent);
    expect(names.sort()).toEqual(['A', 'ME']);
    expect(stage.querySelectorAll('.msp.is-ready')).toHaveLength(1);
  });

  it('falls back when the renderer factory throws', () => {
    setMenuStageFactory(() => {
      throw new Error('no context');
    });
    const stage = mountMenuStage();
    stage.setMode({ kind: 'showcase' });
    expect(stage.renderMode).toBe('2d');
    expect(stage.querySelector('.menu-stage-figure')).not.toBeNull();
  });
});

describe('<menu-stage> with a renderer', () => {
  it('coasts after a fast drag and stops momentum for a paused or cancelled drag', () => {
    let frame: FrameRequestCallback | undefined;
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb: FrameRequestCallback) => {
        frame = cb;
        return 1;
      }),
    );
    vi.spyOn(performance, 'now').mockReturnValue(0);
    const renderer = fakeRenderer();
    setMenuStageFactory(() => renderer);
    const stage = mountMenuStage();
    stage.setMode({ kind: 'showcase' });
    const shell = document.createElement('menu-shell');
    shell.dataset.tab = 'play';
    document.body.append(shell);
    const pointer = (target: EventTarget, type: string, x: number, time: number): void => {
      const event = new MouseEvent(type, { bubbles: true, clientX: x });
      Object.defineProperties(event, { pointerId: { value: 1 }, timeStamp: { value: time } });
      target.dispatchEvent(event);
    };
    pointer(shell, 'pointerdown', 0, 0);
    pointer(document, 'pointermove', 20, 20);
    pointer(document, 'pointerup', 20, 21);
    frame?.(50);
    const first = vi.mocked(renderer.rotateShowcase).mock.lastCall?.[0] ?? 0;
    frame?.(100);
    const second = vi.mocked(renderer.rotateShowcase).mock.lastCall?.[0] ?? 0;
    expect(first).toBeGreaterThan(0);
    expect(second).toBeGreaterThan(0);
    expect(second).toBeLessThan(first);
    pointer(shell, 'pointerdown', 0, 200);
    pointer(document, 'pointermove', 20, 220);
    pointer(document, 'pointerup', 20, 400);
    const calls = vi.mocked(renderer.rotateShowcase).mock.calls.length;
    frame?.(150);
    expect(renderer.rotateShowcase).toHaveBeenCalledTimes(calls);
    pointer(shell, 'pointerdown', 0, 500);
    pointer(document, 'pointermove', 20, 520);
    pointer(document, 'pointercancel', 20, 521);
    const cancelledCalls = vi.mocked(renderer.rotateShowcase).mock.calls.length;
    frame?.(200);
    expect(renderer.rotateShowcase).toHaveBeenCalledTimes(cancelledCalls);
  });

  it.each(['play', 'character'])('rotates the showcase by dragging in the %s menu', (tab) => {
    const renderer = fakeRenderer();
    setMenuStageFactory(() => renderer);
    const stage = mountMenuStage();
    stage.setMode({ kind: 'showcase' });
    const shell = document.createElement('menu-shell');
    shell.dataset.tab = tab;
    const button = document.createElement('button');
    shell.append(button);
    document.body.append(shell);
    const pointer = (target: EventTarget, type: string, x: number, id = 1): void => {
      const event = new MouseEvent(type, { bubbles: true, clientX: x, button: 0 });
      Object.defineProperty(event, 'pointerId', { value: id });
      target.dispatchEvent(event);
    };
    pointer(button, 'pointerdown', 10);
    pointer(document, 'pointermove', 30);
    expect(renderer.rotateShowcase).not.toHaveBeenCalled();
    pointer(shell, 'pointerdown', 10);
    pointer(document, 'pointermove', 30, 2);
    expect(renderer.rotateShowcase).not.toHaveBeenCalled();
    pointer(document, 'pointermove', 30);
    expect(renderer.rotateShowcase).toHaveBeenCalledWith(0.2);
    pointer(document, 'pointerup', 30);
    pointer(document, 'pointermove', 50);
    expect(renderer.rotateShowcase).toHaveBeenCalledTimes(1);
    pointer(shell, 'pointerdown', 10);
    stage.setMode({ kind: 'off' });
    pointer(document, 'pointermove', 50);
    expect(renderer.rotateShowcase).toHaveBeenCalledTimes(1);
  });

  it('creates the renderer once and reuses it across modes, fading between them', () => {
    vi.useFakeTimers();
    const renderer = fakeRenderer();
    const factory = vi.fn(() => renderer);
    setMenuStageFactory(factory);
    const stage = mountMenuStage();
    stage.setMode({ kind: 'showcase' });
    expect(stage.renderMode).toBe('3d');
    expect(stage.contains(renderer.canvas)).toBe(true);
    expect(renderer.setVariant).toHaveBeenLastCalledWith('showcase');
    expect(renderer.setSize).toHaveBeenCalled();

    stage.setMode({ kind: 'lobby', members: [member('me', { isMe: true })], maxSlots: 4 });
    const fade = stage.querySelector('.menu-stage-fade');
    expect(fade?.classList.contains('is-on')).toBe(true);
    expect(renderer.setVariant).toHaveBeenLastCalledWith('showcase'); // swaps while dark
    vi.advanceTimersByTime(FADE_MS);
    expect(fade?.classList.contains('is-on')).toBe(false);
    expect(renderer.setVariant).toHaveBeenLastCalledWith('lobby');
    expect(renderer.setSlotCount).toHaveBeenLastCalledWith(4);

    stage.setMode({ kind: 'off' });
    stage.setMode({ kind: 'showcase' });
    expect(factory).toHaveBeenCalledOnce();
  });

  it('walks joiners in once the lobby is showing', () => {
    const renderer = fakeRenderer();
    setMenuStageFactory(() => renderer);
    const stage = mountMenuStage();
    const me = member('me', { isMe: true });
    stage.setMode({ kind: 'lobby', members: [me], maxSlots: 4 });
    expect(vi.mocked(renderer.sync).mock.lastCall?.[2]).toBe(false);
    stage.setMode({ kind: 'lobby', members: [me, member('b')], maxSlots: 4 });
    const last = vi.mocked(renderer.sync).mock.lastCall;
    expect(last?.[0].map((m) => m.id)).toEqual(['me', 'b']);
    expect(last?.[2]).toBe(true);
    expect(stage.querySelectorAll('.menu-stage-plates .msp')).toHaveLength(2);
  });

  it('shows the stored loadout primary in the showcase and follows changes', () => {
    const renderer = fakeRenderer();
    setMenuStageFactory(() => renderer);
    const stage = mountMenuStage();
    stage.setMode({ kind: 'showcase' });
    expect(vi.mocked(renderer.sync).mock.lastCall?.[0][0]?.loadout).toMatchObject({
      primary: 'ak47',
    });
    store.loadout = { primary: 'm4', secondary: 'pistol' };
    for (const fn of store.listeners) fn('loadout');
    expect(vi.mocked(renderer.sync).mock.lastCall?.[0][0]?.loadout).toMatchObject({
      primary: 'm4',
    });
  });

  it('pauses the frame loop while off or the document is hidden', () => {
    const raf = vi.fn(() => 7);
    const cancel = vi.fn();
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('cancelAnimationFrame', cancel);
    setMenuStageFactory(() => fakeRenderer());
    const stage = mountMenuStage();
    stage.setMode({ kind: 'showcase' });
    expect(raf).toHaveBeenCalled();
    stage.setMode({ kind: 'off' });
    expect(cancel).toHaveBeenCalledWith(7);

    stage.setMode({ kind: 'showcase' });
    cancel.mockClear();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(cancel).toHaveBeenCalledWith(7);
    hidden.mockRestore();
  });
});

describe('team lobby layout', () => {
  it('groups members by team on a teams layout and keeps the V for free for all', () => {
    const stage = fakeRenderer();
    setMenuStageFactory(() => stage);
    const el = mountMenuStage();
    el.setMode({
      kind: 'lobby',
      maxSlots: 4,
      members: [member('me', { isMe: true }), member('a', { team: 1 }), member('b', { team: 0 })],
    });
    expect(stage.setLayout).toHaveBeenLastCalledWith('teams');
    expect(stage.setTeam).toHaveBeenLastCalledWith(null);
    expect(stage.setSlotCount).toHaveBeenLastCalledWith(4);
    const slots = vi.mocked(stage.sync).mock.calls.at(-1)?.[1];
    expect(slots?.get('me')).toBe(1);
    expect(slots?.get('b')).toBe(2);
    expect(slots?.get('a')).toBe(5);

    el.setMode({
      kind: 'lobby',
      maxSlots: 4,
      members: [member('me', { isMe: true, team: null }), member('a', { team: null })],
    });
    expect(stage.setLayout).toHaveBeenLastCalledWith('v');
    const v = vi.mocked(stage.sync).mock.calls.at(-1)?.[1];
    expect(v?.get('me')).toBe(0);
  });
});
