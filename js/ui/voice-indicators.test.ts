// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { updateVoiceIndicators } from './voice-indicators.ts';

it('updates lobby plates and the match list without interpreting player names as markup', () => {
  document.body.innerHTML =
    '<div class="lineup-plate" data-member-id="b"><span class="lineup-speaking" hidden></span></div><div class="mp-speaking"></div>';
  const players = [
    { id: 'b', name: '<player>' },
    { id: 'c', name: 'Other' },
  ];
  updateVoiceIndicators(['b', 'c'], players);
  expect(document.querySelector<HTMLElement>('.lineup-speaking')?.hidden).toBe(false);
  expect(document.querySelectorAll('.mp-speaking-row')).toHaveLength(2);
  expect(document.querySelector('.mp-speaking')?.textContent).toContain('<player>');
  updateVoiceIndicators([], players);
  expect(document.querySelector<HTMLElement>('.lineup-speaking')?.hidden).toBe(true);
  expect(document.querySelectorAll('.mp-speaking-row')).toHaveLength(0);
});
