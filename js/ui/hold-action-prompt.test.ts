// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { getHoldActionPrompt } from './hold-action-prompt.ts';

describe('hold-action-prompt', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="hud"></div>';
  });

  it('mounts once into the HUD, hidden until rendered', () => {
    const el = getHoldActionPrompt();
    expect(el.parentElement?.id).toBe('hud');
    expect(getHoldActionPrompt()).toBe(el);
    expect(el.hidden).toBe(true);
  });

  it('renders the prompt with a keycap, progress and the downed panel', () => {
    const el = getHoldActionPrompt();
    el.render({ tone: 'prompt', title: 'HOLD F TO REVIVE Alice' });
    expect(el.hidden).toBe(false);
    expect(el.text).toBe('HOLD F TO REVIVE Alice');
    expect(el.shadowRoot?.querySelector('b')?.textContent).toBe('F');
    expect(el.shadowRoot?.querySelector<HTMLElement>('.bar')?.hidden).toBe(true);

    el.render({ tone: 'progress', title: 'REVIVE Alice...', progress: 0.25 });
    expect(el.getAttribute('tone')).toBe('progress');
    expect(el.shadowRoot?.querySelector<HTMLElement>('.fill')?.style.width).toBe('25%');

    el.render({ tone: 'downed', title: 'YOU ARE DOWN', detail: 'Bleeding out 12s', progress: 0.4 });
    expect(el.text).toBe('YOU ARE DOWN Bleeding out 12s');

    el.render(null);
    expect(el.hidden).toBe(true);
  });
});
