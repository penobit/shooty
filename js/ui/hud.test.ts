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
  },
  player: { hp: 87, maxHp: 100, armor: 60, maxArmor: 100, pos: { x: 0, z: 0 }, yaw: 0 },
  equipped: 'pistol' as string | null,
  buySeconds: 0,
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
  setKit: vi.fn(),
}));
vi.mock('../entities/player.ts', () => ({ player: fixtures.player }));
vi.mock('../entities/enemies.ts', () => ({ enemies: fixtures.enemies }));
vi.mock('../weapons/definitions.ts', () => ({
  WEAPONS: { pistol: { name: 'PISTOL' }, knife: { name: 'KNIFE' } },
  KITS: { assault: { name: 'Assault', desc: 'A starter kit' } },
  KIT_KEYS: ['assault'],
}));
vi.mock('../settings/quality.ts', () => ({ graphicsMenuHtml: () => '<div>Graphics</div>' }));
vi.mock('./map-picker.ts', () => ({ buildMapPicker: () => document.createElement('span') }));
vi.mock('../systems/weapon-actions.ts', () => ({ getBuySeconds: () => fixtures.buySeconds }));
vi.mock('../audio/sounds.ts', () => ({
  sounds: { armorBreak: fixtures.armorBreak, armorHitSelf: fixtures.armorHitSelf },
}));
vi.mock('../systems/mp-game.ts', () => ({
  getMultiplayerOpponents: () => fixtures.mpOpponents,
  getMpGameMode: () => fixtures.mpMode,
}));

document.body.innerHTML =
  '<canvas></canvas><div id="msg"></div><div id="hud"><vitals-overlay></vitals-overlay><div id="dmgFlash"></div><armor-meter></armor-meter><span id="score"></span><span id="enemyCount"></span><span id="ammo"></span><span id="reserve"></span><span id="weaponName"></span><div id="crosshair"></div><div id="hitMarker"></div><div id="toast"></div><ol id="opponentRoster"></ol><div id="buyHint"></div></div>';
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
  fixtures.buySeconds = 0;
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

it('renders solo menus and tracks directional damage', () => {
  hud.showMenu();
  expect(hud.msgEl.textContent).toContain('START GAME');
  expect(hud.msgEl.querySelector('choice-picker')).not.toBeNull();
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

it('renders the solo opponent roster and hides it while not started', () => {
  fixtures.enemies.push(
    { name: 'Enemy one', userData: { dead: false, weapon: 'pistol' } },
    { name: 'Enemy two', userData: { dead: false } },
    { name: 'Dead enemy', userData: { dead: true, weapon: 'knife' } },
  );
  hud.updateHUD();
  const rows = document.querySelectorAll('#opponentRoster li');
  expect(rows).toHaveLength(2);
  expect(rows[0]?.textContent).toContain('Enemy one');
  expect(rows[0]?.textContent).toContain('PISTOL');
  expect(rows[1]?.textContent).toContain('—');
  expect(document.getElementById('opponentRoster')?.hidden).toBe(true);

  fixtures.game.started = true;
  hud.updateHUD();
  expect(document.getElementById('opponentRoster')?.hidden).toBe(false);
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

it('shows the buy hint while a buy window is open', () => {
  fixtures.buySeconds = 15;
  hud.updateHUD();
  const hint = document.getElementById('buyHint');
  expect(hint?.hidden).toBe(false);
  expect(hint?.textContent).toBe('[B] Buy weapons · 15s');

  fixtures.buySeconds = 0;
  hud.updateHUD();
  expect(hint?.hidden).toBe(true);
});

it('renders the game-over and paused menus', () => {
  fixtures.game.started = true;
  fixtures.game.gameOver = true;
  fixtures.game.score = 42;
  hud.showMenu();
  expect(hud.msgEl.textContent).toContain('GAME OVER');
  expect(hud.msgEl.textContent).toContain('Score: 42');
  expect(hud.msgEl.textContent).toContain('PLAY AGAIN');

  fixtures.game.gameOver = false;
  hud.showMenu();
  expect(hud.msgEl.textContent).toContain('PAUSED');
  expect(hud.msgEl.textContent).toContain('RESUME');
  expect(hud.msgEl.textContent).toContain('QUIT GAME');

  fixtures.game.mode = 'mp';
  hud.showMenu();
  expect(hud.msgEl.textContent).toContain('Match in progress');
});

it('lets a registered menu override take over and supplies extra menu html', () => {
  fixtures.game.started = false;
  hud.registerMenuHooks(
    () => true,
    () => '<span id="extraMenuItem">EXTRA</span>',
  );
  hud.showMenu();
  expect(hud.msgEl.querySelector('#extraMenuItem')).toBeNull();

  hud.registerMenuHooks(
    () => false,
    () => '<span id="extraMenuItem">EXTRA</span>',
  );
  hud.showMenu();
  expect(hud.msgEl.querySelector('#extraMenuItem')).not.toBeNull();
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
