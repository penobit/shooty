import * as THREE from 'three';
import { player } from '../entities/player.ts';
import { enemies } from '../entities/enemies.ts';
import { game, getEquippedWeapon, setKit } from '../state.ts';
import { WEAPONS, KITS, KIT_KEYS } from '../weapons/definitions.ts';
import { TEAM_NAMES } from '../net/protocol.ts';
import { graphicsMenuHtml } from '../settings/quality.ts';
import { buildMapPicker } from './map-picker.ts';
import { buildDialogPicker } from './dialog-picker.ts';
import { getBuySeconds } from '../systems/weapon-actions.ts';
import { getMpGameMode, getMultiplayerOpponents } from '../systems/mp-game.ts';
import type { EnemyUserData } from '../systems/enemy-ai.ts';
import { sounds } from '../audio/sounds.ts';
import { setArmorMeter } from './armor-meter.ts';
import { isLocalDownedVisual, resetVitalsEffects, updateVitalsEffects } from './vitals-overlay.ts';

export const msgEl = document.getElementById('msg') as HTMLElement;
export const dmgFlashEl = document.getElementById('dmgFlash') as HTMLElement;
const scoreEl = document.getElementById('score') as HTMLElement;
const enemyCountEl = document.getElementById('enemyCount') as HTMLElement;
const ammoEl = document.getElementById('ammo') as HTMLElement;
const reserveEl = document.getElementById('reserve') as HTMLElement;
const weaponNameEl = document.getElementById('weaponName') as HTMLElement;
const crosshairEl = document.getElementById('crosshair') as HTMLElement;
const hitMarkerEl = document.getElementById('hitMarker') as HTMLElement;
const toastEl = document.getElementById('toast') as HTMLElement;
const opponentRoster = document.getElementById('opponentRoster') as HTMLOListElement;
const buyHint = document.getElementById('buyHint') as HTMLElement;
let renderedOpponents = '';
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let sprintCrosshairGap = 0;

// Short centered notice (e.g. "+1 armor"), fades out on its own
export function flashMessage(text: string): void {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1600);
}

// Directional damage indicators: a red arc on a ring around the crosshair pointing at the attacker.
// Each hit remembers the attacker's world position, so the arc keeps tracking as you turn.
const DMG_DIR_LIFE = 1.2; // seconds
interface DmgMarker {
  pos: THREE.Vector3;
  born: number;
  el: HTMLElement;
}
const dmgMarkers: DmgMarker[] = [];
const dmgDirRoot = document.createElement('div');
dmgDirRoot.id = 'dmgDir';
document.getElementById('hud')?.appendChild(dmgDirRoot);

export function showDamageDirection(source: THREE.Vector3): void {
  // refresh an existing marker for (nearly) the same spot instead of stacking
  const now = performance.now() / 1000;
  const near = dmgMarkers.find((m) => m.pos.distanceToSquared(source) < 4);
  if (near) {
    near.pos.copy(source);
    near.born = now;
    return;
  }
  const el = document.createElement('div');
  el.className = 'dmgArc';
  dmgDirRoot.appendChild(el);
  dmgMarkers.push({ pos: source.clone(), born: now, el });
}

export function clearDamageDirections(): void {
  for (const m of dmgMarkers) m.el.remove();
  dmgMarkers.length = 0;
}

function updateDamageDirections(): void {
  const now = performance.now() / 1000;
  for (let i = dmgMarkers.length - 1; i >= 0; i--) {
    const m = dmgMarkers[i]!;
    const age = now - m.born;
    if (age > DMG_DIR_LIFE) {
      m.el.remove();
      dmgMarkers.splice(i, 1);
      continue;
    }
    // bearing of the attacker (0 = world -Z, clockwise) minus where we face (-yaw) => angle from screen-up
    const rel = Math.atan2(m.pos.x - player.pos.x, -(m.pos.z - player.pos.z)) + player.yaw;
    m.el.style.transform = 'rotate(' + rel.toFixed(3) + 'rad)';
    m.el.style.opacity = Math.min(1, (1 - age / DMG_DIR_LIFE) * 1.5).toFixed(3);
  }
}

export function updateHUD(): void {
  updateDamageDirections();
  updateVitalsHud();
  if (game.mode === 'mp') {
    // repurposed pills: team scores (rounds won in bomb mode; ffa has no teams) and my kills
    scoreEl.textContent =
      getMpGameMode() === 'ffa'
        ? 'FREE FOR ALL'
        : TEAM_NAMES[0] + ' ' + game.mpScores[0] + ' / ' + TEAM_NAMES[1] + ' ' + game.mpScores[1];
    enemyCountEl.textContent = String(game.score);
  } else {
    scoreEl.textContent = String(game.score);
    enemyCountEl.textContent = String(enemies.length);
  }
  const equipped = getEquippedWeapon();
  const hasAmmo = equipped !== null && equipped !== 'knife';
  ammoEl.textContent = hasAmmo ? String(game.weapon.ammo) : '–';
  reserveEl.textContent = hasAmmo
    ? String(game.weapon.reserve === Infinity ? '∞' : game.weapon.reserve)
    : '–';
  weaponNameEl.textContent = equipped ? WEAPONS[equipped].name : 'UNARMED';
  renderOpponents();
  const buySeconds = getBuySeconds();
  const buyLabel = `[B] Buy weapons · ${buySeconds}s`;
  buyHint.hidden = buySeconds === 0;
  if (buySeconds && buyHint.textContent !== buyLabel) buyHint.textContent = buyLabel;
}

// hp is not shown as a number: armor bar + plate count, blood / greyscale for low health.
function updateVitalsHud(): void {
  if (setArmorMeter(player.armor, player.maxArmor, game.armor) && game.started && !game.gameOver)
    sounds.armorHitSelf();
  const alive = game.started && !game.gameOver && player.hp > 0;
  if (alive) updateVitalsEffects(player.hp / player.maxHp, isLocalDownedVisual());
  else resetVitalsEffects();
}

function renderOpponents(): void {
  const opponents =
    game.mode === 'mp'
      ? getMultiplayerOpponents()
      : enemies
          .filter((enemy) => !(enemy.userData as EnemyUserData).dead)
          .map((enemy) => ({ name: enemy.name, weapon: (enemy.userData as EnemyUserData).weapon }));
  opponentRoster.hidden = !game.started || opponents.length === 0;
  const snapshot = JSON.stringify(opponents);
  if (snapshot === renderedOpponents) return;
  renderedOpponents = snapshot;
  opponentRoster.replaceChildren(
    ...opponents.map(({ name, weapon }) => {
      const item = document.createElement('li');
      const playerName = document.createElement('strong');
      playerName.textContent = name;
      const gun = document.createElement('span');
      gun.textContent = weapon ? WEAPONS[weapon].name : '—';
      item.append(playerName, gun);
      return item;
    }),
  );
}

// Kit selector shown on the menus before a game starts, solo or multiplayer.
// The choice is stored in game.kit and applied when the run / match begins.
export function buildKitPicker(): HTMLElement {
  return buildDialogPicker({
    label: 'CHOOSE YOUR KIT',
    options: KIT_KEYS.map((key) => ({
      key,
      name: KITS[key].name,
      description: KITS[key].desc,
    })),
    getSelected: () => game.kit,
    onSelect: setKit,
  });
}

// Extension points for js/ui/multiplayer.ts (registered there; avoids a circular import).
// override: return true if it rendered its own screen (multiplayer pause etc.) so showMenu stops.
// extra: extra menu HTML (multiplayer buttons) placed under the main button.
let menuOverride: (() => boolean) | null = null;
let menuExtra: (() => string) | null = null;
export function registerMenuHooks(override: () => boolean, extra: () => string): void {
  menuOverride = override;
  menuExtra = extra;
}

// Start / pause / game-over screen. The button is the only clickable element.
export function showMenu(): void {
  if (!game.started || game.gameOver) resetVitalsEffects();
  if (menuOverride?.()) return;
  let title: string, sub: string, label: string;
  if (game.gameOver) {
    title = 'GAME OVER';
    sub = 'Score: ' + game.score;
    label = 'PLAY AGAIN';
  } else if (!game.started) {
    title = 'Shooty';
    sub = 'Survive the waves';
    label = 'START GAME';
  } else {
    title = 'PAUSED';
    sub = game.mode === 'mp' ? 'Match in progress' : '';
    label = 'RESUME';
  }
  const key = (k: string, action: string): string =>
    '<div class="keyRow"><kbd>' + k + '</kbd><span>' + action + '</span></div>';
  msgEl.innerHTML =
    '<div class="menuWrap">' +
    '<div class="menuMain">' +
    '<div class="menuKicker">// ' +
    (game.gameOver ? 'MISSION FAILED' : !game.started ? 'TACTICAL SHOOTER' : 'MISSION PAUSED') +
    '</div>' +
    '<h1' +
    (title === 'Shooty' ? ' class="logo"' : '') +
    '>' +
    title +
    '</h1>' +
    (sub ? '<h2>' + sub + '</h2>' : '') +
    '<button id="menuBtn">' +
    label +
    '</button>' +
    (game.started && !game.gameOver && game.mode === 'solo'
      ? '<button id="quitBtn">QUIT GAME</button>'
      : '') +
    (game.gameOver || !game.started ? (menuExtra?.() ?? '') : '') +
    '</div>' +
    '<div class="menuSide">' +
    graphicsMenuHtml() +
    '<div class="menuKeys"><div class="gfxLabel">CONTROLS</div>' +
    key('W A S D', 'Move') +
    key('MOUSE', 'Look') +
    key('LMB', 'Shoot') +
    key('RMB', 'Aim') +
    key('SPACE', 'Jump') +
    key('SHIFT', 'Sprint') +
    key('R', 'Reload') +
    key('1 / 2 / 3', 'Primary / Pistol / Knife') +
    key('Q', 'Previous weapon') +
    key('LMB / RMB', 'Knife slash / stab') +
    key('F', 'Interact / pick up weapon') +
    key('G', 'Drop weapon') +
    key('E', 'Inspect weapon') +
    key('H', 'Switch weapon hand') +
    key('B', 'Buy weapons at match start') +
    key('4', 'Use armor') +
    key('ESC', 'Pause') +
    '</div></div></div>';
  if (game.gameOver || !game.started) {
    const btn = msgEl.querySelector('#menuBtn');
    btn?.before(buildMapPicker(), buildKitPicker());
  }
  msgEl.classList.remove('hidden');
}

// Crosshair fades out as the player aims down sights (the weapon's sights are used instead).
// The hit marker is a separate element, so hit feedback still shows while aimed.
export function updateCrosshair(
  adsT: number,
  recoilKick: number,
  movingFast: boolean,
  dt: number,
): void {
  crosshairEl.style.opacity = (1 - adsT).toFixed(3);
  // Ease the sprint/slide gap while keeping recoil responsive to each shot.
  sprintCrosshairGap += ((movingFast ? 8 : 0) - sprintCrosshairGap) * (1 - Math.exp(-dt * 14));
  crosshairEl.style.setProperty(
    '--gap',
    (5 + recoilKick * 120 + sprintCrosshairGap).toFixed(1) + 'px',
  );
}

export function showHitMarker(kill: boolean, headshot = false): void {
  hitMarkerEl.classList.remove('kill', 'headshot');
  if (kill) hitMarkerEl.classList.add('kill');
  if (headshot) hitMarkerEl.classList.add('headshot');
  hitMarkerEl.style.opacity = '1';
  crosshairEl.classList.remove('hit', 'kill');
  crosshairEl.classList.add(kill ? 'kill' : 'hit');
  setTimeout(() => {
    hitMarkerEl.style.opacity = '0';
    hitMarkerEl.classList.remove('headshot');
    crosshairEl.classList.remove('hit', 'kill');
  }, 150);
}

// Shooter feedback when a hit breaks the target's armor: a shattering shield marker around the
// crosshair plus a ceramic crack sound.
const ARMOR_BREAK_MS = 420;
let armorBreakTimer: ReturnType<typeof setTimeout> | undefined;
const armorBreakEl = document.createElement('div');
armorBreakEl.id = 'armorBreakMarker';
armorBreakEl.setAttribute('aria-hidden', 'true');
armorBreakEl.innerHTML = '<i class="abShard abLeft"></i><i class="abShard abRight"></i>';
document.getElementById('hud')?.appendChild(armorBreakEl);

export function showArmorBreak(): void {
  armorBreakEl.classList.remove('show');
  void armorBreakEl.offsetWidth; // restart the pop animation
  armorBreakEl.classList.add('show');
  clearTimeout(armorBreakTimer);
  armorBreakTimer = setTimeout(() => armorBreakEl.classList.remove('show'), ARMOR_BREAK_MS);
  sounds.armorBreak();
}
