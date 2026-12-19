// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MenuAction, MenuScreen } from './types.ts';

vi.mock('./player-card.ts', () => ({}));

const stage = vi.hoisted(() => ({
  kind: 'off' as string,
  setMode: vi.fn(),
}));
vi.mock('../lobby/menu-stage.ts', () => ({
  mountMenuStage: () => ({
    get modeKind() {
      return stage.kind;
    },
    setMode: (mode: { kind: string }) => {
      stage.kind = mode.kind;
      stage.setMode(mode);
    },
  }),
}));

document.body.innerHTML = '<canvas></canvas><div id="msg" class="hidden"></div>';
const shell = await import('./shell.ts');
const msg = document.getElementById('msg') as HTMLElement;

function screen(overrides: Partial<MenuScreen> = {}): MenuScreen {
  return { tab: 'play', title: 'TITLE', content: [], actions: [], ...overrides };
}

function press(key: string, code = '', init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key,
    code,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  document.body.dispatchEvent(event);
  return event;
}

let now = 10_000;
beforeEach(() => {
  now += 10_000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
});
afterEach(() => {
  vi.restoreAllMocks();
  msg.replaceChildren();
  msg.classList.add('hidden');
});

describe('<menu-shell>', () => {
  it('scales the menu to fit both viewport dimensions', () => {
    expect(shell.menuScale(1280, 900)).toBe(1);
    expect(shell.menuScale(320, 900)).toBe(0.25);
    expect(shell.menuScale(1280, 450)).toBe(0.5);
    expect(shell.menuScale(2560, 1800)).toBe(2);
  });
  it('renders the frame into #msg and unhides it', () => {
    const content = document.createElement('p');
    content.textContent = 'stage';
    const side = document.createElement('div');
    side.textContent = 'side info';
    const el = shell.showMenuScreen(
      screen({ kicker: 'KICK', title: 'BIG', subtitle: 'SUB', content: [content], side: [side] }),
    );
    expect(msg.classList.contains('hidden')).toBe(false);
    expect(msg.firstElementChild).toBe(el);
    expect(el.tagName).toBe('MENU-SHELL');
    expect(el.querySelector('.msLogo')?.textContent).toBe('SHOOTY');
    expect(el.querySelector('.msKicker')?.textContent).toBe('KICK');
    expect(el.querySelector('.msTitle')?.textContent).toBe('BIG');
    expect(el.querySelector('.msSubtitle')?.textContent).toBe('SUB');
    expect(el.querySelector('.msStage')?.contains(content)).toBe(true);
    expect(el.querySelector('.msSide')?.contains(side)).toBe(true);
    expect(el.querySelector('.msBody')?.classList.contains('hasSide')).toBe(true);
    expect(el.querySelector('player-card')).not.toBeNull();
  });

  it('shows text as text, never as markup', () => {
    const el = shell.showMenuScreen(
      screen({ title: '<b>x</b>', actions: [{ id: 'a', label: '<i>y</i>', onSelect: vi.fn() }] }),
    );
    expect(el.querySelector('.msTitle b')).toBeNull();
    expect(el.querySelector('.msTitle')?.textContent).toBe('<b>x</b>');
    expect(el.querySelector('.msAction i')).toBeNull();
  });

  it('shows the nav with the active tab only when screen.tab is set, and omits optional parts', () => {
    let el = shell.showMenuScreen(screen({ tab: 'loadout' }));
    const tabs = [...el.querySelectorAll<HTMLElement>('.msTab')];
    expect(tabs.map((t) => t.textContent)).toEqual([
      'PLAY',
      'MULTIPLAYER',
      'LOADOUT',
      'OPERATOR',
      'SETTINGS',
    ]);
    expect(el.querySelector('.msTab.active')?.getAttribute('data-tab')).toBe('loadout');
    expect(el.querySelector('.msKicker')).toBeNull();
    expect(el.querySelector('.msSide')).toBeNull();
    el = shell.showMenuScreen(screen({ tab: null }));
    expect(el.querySelector('.msNav')).toBeNull();
  });

  it('reuses the shell element across renders', () => {
    const a = shell.showMenuScreen(screen({ title: 'ONE' }));
    const b = shell.showMenuScreen(screen({ title: 'TWO' }));
    expect(a).toBe(b);
    expect(msg.children).toHaveLength(1);
    expect(msg.querySelector('.msTitle')?.textContent).toBe('TWO');
  });

  it('calls registered tab handlers on click, except for the active tab', () => {
    const multiplayer = vi.fn();
    const play = vi.fn();
    shell.registerTabHandler('multiplayer', multiplayer);
    shell.registerTabHandler('play', play);
    const el = shell.showMenuScreen(screen({ tab: 'play' }));
    el.querySelector<HTMLElement>('[data-tab="multiplayer"]')?.click();
    el.querySelector<HTMLElement>('[data-tab="play"]')?.click();
    expect(multiplayer).toHaveBeenCalledOnce();
    expect(play).not.toHaveBeenCalled();
  });
});

describe('action bar', () => {
  function actions(): {
    list: MenuAction[];
    start: ReturnType<typeof vi.fn>;
    back: ReturnType<typeof vi.fn>;
    off: ReturnType<typeof vi.fn>;
  } {
    const start = vi.fn();
    const back = vi.fn();
    const off = vi.fn();
    return {
      start,
      back,
      off,
      list: [
        {
          id: 'start',
          label: 'START',
          key: 'ENTER',
          primary: true,
          elementId: 'menuBtn',
          onSelect: start,
        },
        { id: 'back', label: 'BACK', key: 'Esc', onSelect: back },
        { id: 'off', label: 'LOCKED', key: 'L', disabled: true, onSelect: off },
      ],
    };
  }

  it('renders buttons with key hints, primary style, ids and disabled state', () => {
    const { list } = actions();
    const el = shell.showMenuScreen(screen({ actions: list }));
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('.msActions .msAction')];
    expect(buttons.map((b) => b.querySelector('.msLabel')?.textContent)).toEqual([
      'START',
      'BACK',
      'LOCKED',
    ]);
    expect(buttons.map((b) => b.querySelector('.msKey')?.textContent)).toEqual([
      'ENTER',
      'ESC',
      'L',
    ]);
    expect(buttons[0]?.classList.contains('primary')).toBe(true);
    expect(buttons[0]?.id).toBe('menuBtn');
    expect(buttons[2]?.disabled).toBe(true);
  });

  it('runs actions on click but not when disabled', () => {
    const { list, start, off } = actions();
    const el = shell.showMenuScreen(screen({ actions: list }));
    el.querySelector<HTMLElement>('[data-action="start"]')?.click();
    el.querySelector<HTMLElement>('[data-action="off"]')?.click();
    expect(start).toHaveBeenCalledOnce();
    expect(off).not.toHaveBeenCalled();
  });

  it('binds action keys while shown, clicking the button so delegated listeners fire', () => {
    const { list, start, back, off } = actions();
    shell.showMenuScreen(screen({ actions: list }));
    const delegated = vi.fn();
    msg.addEventListener('click', delegated);
    const enter = press('Enter', 'Enter');
    expect(start).toHaveBeenCalledOnce();
    expect(enter.defaultPrevented).toBe(true);
    const first = delegated.mock.calls[0]?.[0] as MouseEvent | undefined;
    expect(first?.target).toBe(document.getElementById('menuBtn'));
    now += 1000; // past the ESC grace window
    press('Escape', 'Escape');
    expect(back).toHaveBeenCalledOnce();
    press('l', 'KeyL');
    expect(off).not.toHaveBeenCalled();
    expect(press('k', 'KeyK').defaultPrevented).toBe(false);
    msg.removeEventListener('click', delegated);
  });

  it('ignores typing in inputs, repeats, modifiers, and hidden / replaced screens', () => {
    const { list, start } = actions();
    const el = shell.showMenuScreen(screen({ actions: list }));
    const input = document.createElement('input');
    el.querySelector('.msStage')?.append(input);
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }),
    );
    press('Enter', 'Enter', { repeat: true });
    press('Enter', 'Enter', { ctrlKey: true });
    expect(start).not.toHaveBeenCalled();

    msg.classList.add('hidden');
    press('Enter', 'Enter');
    expect(start).not.toHaveBeenCalled();

    const next = vi.fn();
    shell.showMenuScreen(
      screen({ actions: [{ id: 'n', label: 'NEXT', key: 'ENTER', onSelect: next }] }),
    );
    press('Enter', 'Enter');
    expect(start).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledOnce();
  });

  it('lets ENTER activate a focused button natively instead of the bound action', () => {
    const { list, start } = actions();
    const el = shell.showMenuScreen(screen({ actions: list }));
    const other = document.createElement('button');
    el.querySelector('.msStage')?.append(other);
    other.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }),
    );
    expect(start).not.toHaveBeenCalled();
  });

  it('ignores the ESC that just released pointer lock and opened the screen', () => {
    const { list, back } = actions();
    shell.showMenuScreen(screen({ actions: list }));
    now += 50;
    press('Escape', 'Escape');
    expect(back).not.toHaveBeenCalled();
    now += 1000;
    press('Escape', 'Escape');
    expect(back).toHaveBeenCalledOnce();
  });

  it('setActions swaps the bar and its keys; setStatus shows info and error lines', () => {
    const { list, start } = actions();
    const el = shell.showMenuScreen(screen({ actions: list }));
    const ready = vi.fn();
    el.setActions([{ id: 'ready', label: 'READY', key: 'R', onSelect: ready }]);
    expect(el.querySelectorAll('.msAction')).toHaveLength(1);
    press('Enter', 'Enter');
    press('r', 'KeyR');
    expect(start).not.toHaveBeenCalled();
    expect(ready).toHaveBeenCalledOnce();

    const status = el.querySelector('.msStatus') as HTMLElement;
    expect(status.hidden).toBe(true);
    el.setStatus('Searching...');
    expect(status.hidden).toBe(false);
    expect(status.textContent).toBe('Searching...');
    expect(status.classList.contains('error')).toBe(false);
    el.setStatus('Lobby full', 'error');
    expect(status.classList.contains('error')).toBe(true);
    el.setStatus('');
    expect(status.hidden).toBe(true);
  });
});

describe('key names', () => {
  it('normalizes hints and events', () => {
    expect(shell.normalizeKey('Escape')).toBe('ESC');
    expect(shell.normalizeKey('enter')).toBe('ENTER');
    expect(shell.normalizeKey('f1')).toBe('F1');
    expect(shell.eventKeyName(new KeyboardEvent('keydown', { key: 'ф', code: 'KeyA' }))).toBe('A');
    expect(shell.eventKeyName(new KeyboardEvent('keydown', { key: 'F1', code: 'F1' }))).toBe('F1');
    expect(shell.eventKeyName(new KeyboardEvent('keydown', { key: ' ', code: 'Space' }))).toBe(
      'SPACE',
    );
  });
});

describe('layouts over the 3D stage', () => {
  const nodes = (...texts: string[]): HTMLElement[] =>
    texts.map((t) => Object.assign(document.createElement('div'), { textContent: t }));
  const bar = (): MenuAction[] => [
    { id: 'link', label: 'LINK', key: 'L', onSelect: vi.fn() },
    {
      id: 'go',
      label: 'PLAY',
      key: 'ENTER',
      primary: true,
      elementId: 'menuBtn',
      onSelect: vi.fn(),
    },
  ];

  beforeEach(() => {
    stage.kind = 'off';
    stage.setMode.mockClear();
  });

  it('shows the showcase stage by default and the screen stage when given', () => {
    shell.showMenuScreen(screen());
    expect(stage.setMode).toHaveBeenLastCalledWith({ kind: 'showcase' });
    shell.showMenuScreen(screen({ stage: { kind: 'off' } }));
    expect(stage.setMode).toHaveBeenLastCalledWith({ kind: 'off' });
  });

  it('turns the stage off when the overlay is hidden by anyone', async () => {
    shell.showMenuScreen(screen());
    expect(stage.kind).toBe('showcase');
    msg.classList.add('hidden');
    await Promise.resolve();
    expect(stage.kind).toBe('off');
  });

  it('home: compact column, mode card, and the primary action as the big button', () => {
    shell.showMenuScreen(
      screen({ layout: 'home', content: nodes('MAP'), ctaInfo: nodes('MODE'), actions: bar() }),
    );
    const el = msg.querySelector('menu-shell') as HTMLElement;
    expect(el.dataset['layout']).toBe('home');
    expect(el.querySelector('.msMain .msStage')?.textContent).toBe('MAP');
    expect(el.querySelector('.msCtaInfo')?.textContent).toBe('MODE');
    const cta = el.querySelector('.msCtaHost .msCta') as HTMLButtonElement;
    expect(cta.id).toBe('menuBtn');
    expect(cta.textContent).toContain('PLAY');
    expect(el.querySelectorAll('#menuBtn')).toHaveLength(1);
    expect([...el.querySelectorAll('.msActions .msAction')].map((b) => b.textContent)).toEqual([
      'LLINK',
    ]);
  });

  it('home: ENTER still runs the big button and keys of the link bar keep working', () => {
    const actions = bar();
    shell.showMenuScreen(screen({ layout: 'home', actions }));
    press('Enter', 'Enter');
    press('l', 'KeyL');
    expect(actions[1]?.onSelect).toHaveBeenCalledTimes(1);
    expect(actions[0]?.onSelect).toHaveBeenCalledTimes(1);
  });

  it('lobby: status top-centre, roster right, match card bottom-left; setActions re-docks the button', () => {
    const view = shell.showMenuScreen(
      screen({
        layout: 'lobby',
        content: nodes('STATUS'),
        side: nodes('ROSTER'),
        bottomLeft: nodes('CARD'),
        actions: [{ id: 'leave', label: 'LEAVE', key: 'ESC', onSelect: vi.fn() }],
      }),
    );
    const el = msg.querySelector('menu-shell') as HTMLElement;
    expect(el.querySelector('.msLobbyBody .msStage')?.textContent).toBe('STATUS');
    expect(el.querySelector('.msRoster')?.textContent).toBe('ROSTER');
    expect(el.querySelector('.msCorner')?.textContent).toBe('CARD');
    expect(el.querySelector('.msCtaHost')?.children).toHaveLength(0);
    view.setActions(bar());
    expect(el.querySelector('.msCtaHost .msCta')?.textContent).toContain('PLAY');
  });

  it('panel layout keeps the primary action in the bar', () => {
    shell.showMenuScreen(screen({ actions: bar() }));
    const el = msg.querySelector('menu-shell') as HTMLElement;
    expect(el.querySelector('.msCtaHost')).toBeNull();
    expect(el.querySelectorAll('.msActions .msAction')).toHaveLength(2);
  });

  it('can dock a panel primary action without hiding its side content', () => {
    shell.showMenuScreen(screen({ dockPrimary: true, side: nodes('DETAILS'), actions: bar() }));
    const el = msg.querySelector('menu-shell') as HTMLElement;
    expect(el.hasAttribute('data-dock-primary')).toBe(true);
    expect(el.querySelector('.msSide')?.textContent).toBe('DETAILS');
    expect(el.querySelector('.msCtaHost .msCta')?.textContent).toContain('PLAY');
    expect(el.querySelector(':scope > .msCtaDock .msCta')).not.toBeNull();
    expect(el.querySelector('.msBottom .msCta')).toBeNull();
    expect(el.querySelectorAll('.msActions .msAction')).toHaveLength(1);
    shell.showMenuScreen(screen({ actions: bar() }));
    expect(el.hasAttribute('data-dock-primary')).toBe(false);
  });
});
