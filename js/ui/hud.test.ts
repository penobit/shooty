// @vitest-environment jsdom
import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';

const fixtures = vi.hoisted(() => ({
  game: {
    mode: 'solo' as 'solo' | 'mp',
    started: false,
    gameOver: false,
    score: 2,
    mpScores: [0, 0] as [number, number],
    armor: 1,
    weapon: { ammo: 6, reserve: 12 as number },
    kit: 'assault',
    loadout: { grenade: 'flash' as 'flash' | 'smoke' },
    grenades: { explosive: 2, flash: 1, smoke: 0 },
  },
  player: { hp: 87, maxHp: 100, armor: 60, maxArmor: 100, pos: { x: 0, z: 0 }, yaw: 0 },
  equipped: 'pistol' as string | null,
  enemies: [] as Array<{
    name: string;
    userData: { dead?: boolean; weapon?: string };
  }>,
  mpOpponents: [] as Array<{ name: string; weapon?: string }>,
  mpMode: 'tdm' as 'tdm' | 'ffa' | 'bomb' | null,
  armorBreak: vi.fn(),
  armorHitSelf: vi.fn(),
}));
vi.mock('../state.ts', () => ({
  game: fixtures.game,
  getEquippedWeapon: () => fixtures.equipped,
}));
vi.mock('../entities/player.ts', () => ({ player: fixtures.player }));
vi.mock('../entities/enemies.ts', () => ({ enemies: fixtures.enemies }));
vi.mock('../weapons/definitions.ts', () => ({
  WEAPONS: { pistol: { name: 'PISTOL' }, knife: { name: 'KNIFE' } },
}));
vi.mock('./map-picker.ts', () => ({
  buildMapPicker: () => Object.assign(document.createElement('span'), { id: 'mapPicker' }),
}));
vi.mock('./menu/loadout-panel.ts', () => ({
  buildLoadoutSummary: () => Object.assign(document.createElement('div'), { id: 'loadoutSummary' }),
  buildLoadoutPanel: () => Object.assign(document.createElement('div'), { id: 'loadoutPanel' }),
}));
vi.mock('./menu/settings-panel.ts', () => ({
  buildSettingsPanel: () => Object.assign(document.createElement('div'), { id: 'settingsPanel' }),
}));
vi.mock('./menu/player-card.ts', () => ({}));
vi.mock('../audio/sounds.ts', () => ({
  sounds: { armorBreak: fixtures.armorBreak, armorHitSelf: fixtures.armorHitSelf },
}));
vi.mock('../systems/mp-game.ts', () => ({
  getMultiplayerOpponents: () => fixtures.mpOpponents,
  getMpGameMode: () => fixtures.mpMode,
}));

document.body.innerHTML =
  '<canvas></canvas><div id="msg"></div><div id="hud"><vitals-overlay></vitals-overlay><div id="dmgFlash"></div><armor-meter></armor-meter><span id="score"></span><span id="enemyCount"></span><span id="primaryGrenadeCount"></span><span id="secondaryGrenadeEquipment"><span id="secondaryGrenadeLabel"></span><span id="secondaryGrenadeCount"></span></span><span id="ammo"></span><span id="reserve"></span><span id="weaponName"></span><div id="crosshair"></div><div id="hitMarker"></div><div id="toast"></div><ol id="opponentRoster"></ol></div>';
const hud = await import('./hud.ts');
const vitals = await import('./vitals-overlay.ts');

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  hud.clearDamageDirections();
  fixtures.game.started = false;
  fixtures.game.gameOver = false;
  fixtures.game.mode = 'solo';
  fixtures.game.armor = 1;
  fixtures.player.hp = 87;
  fixtures.player.armor = 60;
  fixtures.armorBreak.mockClear();
  fixtures.armorHitSelf.mockClear();
  vitals.setLocalDownedVisual(false);
  fixtures.game.mpScores = [0, 0];
  fixtures.game.weapon.reserve = 12;
  fixtures.equipped = 'pistol';
  fixtures.enemies.length = 0;
  fixtures.mpOpponents.length = 0;
});

it('updates HUD values, crosshair, and temporary feedback', () => {
  vi.useFakeTimers();
  hud.updateHUD();
  expect(document.getElementById('hp')).toBeNull();
  expect(document.getElementById('score')?.textContent).toBe('2');
  expect(document.getElementById('ammo')?.textContent).toBe('6');
  hud.updateCrosshair(0.5, 0, false, 0.1);
  expect(document.getElementById('crosshair')?.style.opacity).toBe('0.5');
  hud.showHitMarker(true, true);
  expect(document.getElementById('hitMarker')?.classList.contains('headshot')).toBe(true);
  vi.advanceTimersByTime(150);
  expect(document.getElementById('hitMarker')?.classList.contains('headshot')).toBe(false);
  hud.flashMessage('Armor added');
  expect(document.getElementById('toast')?.textContent).toBe('Armor added');
  vi.advanceTimersByTime(1600);
  expect(document.getElementById('toast')?.classList.contains('show')).toBe(false);
});

it('updates grenade counts and the equipped secondary type', () => {
  fixtures.game.loadout.grenade = 'smoke';
  fixtures.game.grenades = { explosive: 1, flash: 0, smoke: 2 };
  hud.updateHUD();
  expect(document.getElementById('primaryGrenadeCount')?.textContent).toBe('1');
  expect(document.getElementById('secondaryGrenadeCount')?.textContent).toBe('2');
  expect(document.getElementById('secondaryGrenadeEquipment')?.dataset.kind).toBe('smoke');
  expect(document.getElementById('secondaryGrenadeEquipment')?.getAttribute('aria-label')).toBe(
    'SMOKE GRENADE, 2',
  );
  fixtures.game.loadout.grenade = 'flash';
  fixtures.game.grenades = { explosive: 2, flash: 1, smoke: 0 };
});

it('does not rewrite unchanged HUD values but updates changed values immediately', () => {
  hud.updateHUD();
  const score = document.getElementById('score') as HTMLElement;
  const equipment = document.getElementById('secondaryGrenadeEquipment') as HTMLElement;
  const observer = new MutationObserver(() => {});
  observer.observe(score, { childList: true, characterData: true, subtree: true });
  observer.observe(equipment, { attributes: true, childList: true, subtree: true });
  hud.updateHUD();
  expect(observer.takeRecords()).toHaveLength(0);
  fixtures.game.score++;
  fixtures.game.grenades.flash++;
  hud.updateHUD();
  expect(score.textContent).toBe(String(fixtures.game.score));
  expect(equipment.getAttribute('aria-label')).toBe('FLASHBANG, 2');
  expect(observer.takeRecords().length).toBeGreaterThan(0);
  fixtures.game.score--;
  fixtures.game.grenades.flash--;
  observer.disconnect();
});

it('renders solo menus and tracks directional damage', () => {
  hud.showMenu();
  expect(hud.msgEl.textContent).toContain('PLAY');
  hud.showDamageDirection(new THREE.Vector3(1, 0, 0));
  hud.showDamageDirection(new THREE.Vector3(1.5, 0, 0));
  expect(document.querySelectorAll('.dmgArc')).toHaveLength(1);
  hud.updateHUD();
  expect((document.querySelector('.dmgArc') as HTMLElement).style.transform).toContain('rotate(');
  hud.clearDamageDirections();
  expect(document.querySelectorAll('.dmgArc')).toHaveLength(0);
});

it('drops damage arcs once their lifetime has elapsed', () => {
  const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
  hud.showDamageDirection(new THREE.Vector3(2, 0, 0));
  expect(document.querySelectorAll('.dmgArc')).toHaveLength(1);
  now.mockReturnValue(5000);
  hud.updateHUD();
  expect(document.querySelectorAll('.dmgArc')).toHaveLength(0);
});

it('renders the multiplayer score line and opponent roster', () => {
  fixtures.game.mode = 'mp';
  fixtures.game.started = true;
  fixtures.game.mpScores = [3, 1];
  fixtures.game.score = 4;
  fixtures.mpOpponents.push(
    { name: 'Alice', weapon: 'pistol' },
    { name: 'Bob', weapon: undefined },
  );
  hud.updateHUD();
  expect(document.getElementById('score')?.textContent).toBe('RED 3 / BLUE 1');
  expect(document.getElementById('enemyCount')?.textContent).toBe('4');
  fixtures.mpMode = 'ffa';
  hud.updateHUD();
  expect(document.getElementById('score')?.textContent).toBe('FREE FOR ALL');
  fixtures.mpMode = 'tdm';
  const rows = document.querySelectorAll('#opponentRoster li');
  expect(rows).toHaveLength(2);
  expect(rows[0]?.textContent).toContain('PISTOL');
  expect(rows[1]?.textContent).toContain('—');
  expect(document.getElementById('opponentRoster')?.hidden).toBe(false);
});

it('does not show bot names in the solo opponent roster', () => {
  fixtures.enemies.push(
    { name: 'Enemy one', userData: { dead: false, weapon: 'pistol' } },
    { name: 'Enemy two', userData: { dead: false } },
    { name: 'Dead enemy', userData: { dead: true, weapon: 'knife' } },
  );
  hud.updateHUD();
  const rows = document.querySelectorAll('#opponentRoster li');
  expect(rows).toHaveLength(0);
  expect(document.getElementById('opponentRoster')?.hidden).toBe(true);

  fixtures.game.started = true;
  hud.updateHUD();
  expect(document.getElementById('opponentRoster')?.hidden).toBe(true);
});

it('shows unarmed and infinite-reserve formatting', () => {
  fixtures.equipped = null;
  hud.updateHUD();
  expect(document.getElementById('ammo')?.textContent).toBe('–');
  expect(document.getElementById('reserve')?.textContent).toBe('–');
  expect(document.getElementById('weaponName')?.textContent).toBe('UNARMED');

  fixtures.equipped = 'knife';
  hud.updateHUD();
  expect(document.getElementById('ammo')?.textContent).toBe('–');

  fixtures.equipped = 'pistol';
  fixtures.game.weapon.reserve = Infinity;
  hud.updateHUD();
  expect(document.getElementById('reserve')?.textContent).toBe('∞');
});

const shell = (): HTMLElement => hud.msgEl.querySelector('menu-shell') as HTMLElement;
// The big PLAY / RESUME button (.msCta) lives in the bottom-right dock; list it first.
const actionLabels = (): string[] => {
  const labels = (sel: string): string[] =>
    [...shell().querySelectorAll(sel)].map((l) => l.textContent ?? '');
  return [...labels('.msCta .msLabel'), ...labels('.msAction:not(.msCta) .msLabel')];
};
const action = (id: string): HTMLButtonElement =>
  shell().querySelector(`[data-action="${id}"]`) as HTMLButtonElement;

it('renders the solo start screen on the play tab with map, loadout and bottom actions', () => {
  hud.registerMenuHooks(
    () => false,
    () => [],
  );
  hud.msgEl.classList.add('hidden');
  hud.showMenu();
  expect(hud.msgEl.classList.contains('hidden')).toBe(false);
  expect(shell().querySelector('.msTab.active')?.getAttribute('data-tab')).toBe('play');
  expect(shell().querySelector('.msStage #mapPicker')).not.toBeNull();
  expect(shell().querySelector('.msStage #loadoutSummary')).not.toBeNull();
  expect(actionLabels()).toEqual(['PLAY', 'LOADOUT', 'OPERATOR', 'SETTINGS']);
  const start = action('start');
  expect(start.id).toBe('menuBtn');
  expect(start.classList.contains('primary')).toBe(true);
  expect(start.querySelector('.msKey')?.textContent).toBe('ENTER');
});

it('opens the loadout and settings tabs and returns with BACK', () => {
  hud.showMenu();
  action('loadout').click();
  expect(shell().querySelector('#loadoutPanel')).not.toBeNull();
  expect(shell().querySelector('.msTab.active')?.getAttribute('data-tab')).toBe('loadout');
  shell().querySelector<HTMLElement>('.msTab[data-tab="settings"]')?.click();
  expect(shell().querySelector('#settingsPanel')).not.toBeNull();
  expect(shell().querySelector('.msTab.active')?.getAttribute('data-tab')).toBe('settings');
  shell().querySelector<HTMLElement>('.msTab[data-tab="play"]')?.click();
  expect(actionLabels()[0]).toBe('PLAY');
  action('settings').click();
  action('back').click();
  expect(actionLabels()[0]).toBe('PLAY');
});

it('renders the game-over and paused menus without the nav', () => {
  fixtures.game.started = true;
  fixtures.game.gameOver = true;
  fixtures.game.score = 42;
  hud.showMenu();
  expect(hud.msgEl.textContent).toContain('GAME OVER');
  expect(hud.msgEl.textContent).toContain('Score: 42');
  expect(shell().querySelector('.msNav')).toBeNull();
  expect(action('again').id).toBe('menuBtn');
  expect(action('quit').id).toBe('quitBtn');
  expect(actionLabels()).toEqual(['PLAY AGAIN', 'SETTINGS', 'MAIN MENU']);
  expect([...shell().querySelectorAll('.msActions .msAction')]).toEqual([
    action('again'),
    action('settings'),
    action('quit'),
  ]);

  fixtures.game.gameOver = false;
  hud.showMenu();
  expect(hud.msgEl.textContent).toContain('PAUSED');
  expect(shell().querySelector('.msNav')).toBeNull();
  expect(actionLabels()).toEqual(['RESUME', 'SETTINGS', 'QUIT GAME']);
  expect(action('resume').id).toBe('menuBtn');
  action('settings').click();
  expect(shell().querySelector('#settingsPanel')).not.toBeNull();
  expect(shell().querySelector('.msNav')).toBeNull();
  action('back').click();
  expect(hud.msgEl.textContent).toContain('PAUSED');

  fixtures.game.mode = 'mp';
  hud.showMenu();
  expect(hud.msgEl.textContent).toContain('Match in progress');
  expect(actionLabels()).toEqual(['RESUME', 'SETTINGS']);
});

it('lets a registered menu override take over and adds extra bottom-bar actions', () => {
  fixtures.game.started = false;
  const extra = vi.fn();
  const extraActions = () => [{ id: 'mp-x', label: 'EXTRA', key: 'M', onSelect: extra }];
  hud.msgEl.replaceChildren();
  hud.registerMenuHooks(() => true, extraActions);
  hud.showMenu();
  expect(hud.msgEl.querySelector('menu-shell')).toBeNull();

  hud.registerMenuHooks(() => false, extraActions);
  hud.showMenu();
  expect(actionLabels()).toEqual(['PLAY', 'EXTRA', 'LOADOUT', 'OPERATOR', 'SETTINGS']);
  action('mp-x').click();
  expect(extra).toHaveBeenCalledOnce();

  fixtures.game.started = true;
  fixtures.game.gameOver = true;
  hud.showMenu();
  expect(actionLabels()).toContain('EXTRA');
  fixtures.game.gameOver = false;
  hud.showMenu();
  expect(actionLabels()).not.toContain('EXTRA');
  hud.registerMenuHooks(
    () => false,
    () => [],
  );
});

it('shows armor points and plates, and cues a local armor break', () => {
  const meter = document.querySelector('armor-meter') as HTMLElement;
  fixtures.game.started = true;
  fixtures.game.armor = 2;
  hud.updateHUD();
  const fills = meter.querySelectorAll<HTMLElement>('.armorMeterFill');
  expect(fills).toHaveLength(2);
  expect(fills[0]?.style.width).toBe('100%');
  expect(fills[1]?.style.width).toBe('20%');
  expect(meter.querySelector('.armorMeterPlateCount')?.textContent).toBe('2');
  expect(fixtures.armorHitSelf).not.toHaveBeenCalled();
  fixtures.player.armor = 0;
  fixtures.game.armor = 0;
  hud.updateHUD();
  expect(fills[0]?.style.width).toBe('0%');
  expect(meter.classList.contains('empty')).toBe(true);
  expect(meter.classList.contains('noPlates')).toBe(true);
  expect(meter.classList.contains('broke')).toBe(true);
  expect(fixtures.armorHitSelf).toHaveBeenCalledOnce();
  hud.updateHUD();
  expect(fixtures.armorHitSelf).toHaveBeenCalledOnce();
});

it('drives blood and greyscale from hp and clears them when downed or not playing', () => {
  const overlay = document.querySelector('vitals-overlay') as HTMLElement;
  const canvas = document.querySelector('canvas') as HTMLCanvasElement;
  fixtures.game.started = true;
  fixtures.player.hp = 50;
  hud.updateHUD();
  expect(overlay.style.getPropertyValue('--blood')).toBe('0.5');
  expect(canvas.style.filter).toBe('');
  fixtures.player.hp = 10;
  hud.updateHUD();
  expect(overlay.classList.contains('critical')).toBe(true);
  expect(canvas.style.filter).toContain('grayscale(0.7)');
  vitals.setLocalDownedVisual(true);
  hud.updateHUD();
  expect(overlay.style.getPropertyValue('--blood')).toBe('0');
  expect(canvas.style.filter).toBe('');
  vitals.setLocalDownedVisual(false);
  hud.updateHUD();
  expect(canvas.style.filter).toContain('grayscale');
  fixtures.game.gameOver = true;
  hud.updateHUD();
  expect(canvas.style.filter).toBe('');
  expect(overlay.classList.contains('critical')).toBe(false);
});

it('pops the armor-break crosshair marker with its sound', () => {
  vi.useFakeTimers();
  hud.showArmorBreak();
  const marker = document.getElementById('armorBreakMarker');
  expect(marker?.classList.contains('show')).toBe(true);
  expect(fixtures.armorBreak).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(420);
  expect(marker?.classList.contains('show')).toBe(false);
});
