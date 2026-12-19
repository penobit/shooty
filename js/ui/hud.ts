import * as THREE from 'three';
import { player } from '../entities/player.ts';
import { enemies } from '../entities/enemies.ts';
import { game, getEquippedWeapon } from '../state.ts';
import { WEAPONS } from '../weapons/definitions.ts';
import { TEAM_NAMES } from '../net/protocol.ts';
import { buildMapPicker } from './map-picker.ts';
import { buildLoadoutPanel, buildLoadoutSummary } from './menu/loadout-panel.ts';
import { buildSettingsPanel } from './menu/settings-panel.ts';
import { registerTabHandler, showMenuScreen } from './menu/shell.ts';
import { buildCharacterPanel } from './menu/character-panel.ts';
import type { MenuAction } from './menu/types.ts';
import { getMpGameMode, getMultiplayerOpponents } from '../systems/mp-game.ts';
import { GRENADES } from '../weapons/grenades.ts';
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
const primaryGrenadeCount = document.getElementById('primaryGrenadeCount');
const secondaryGrenadeCount = document.getElementById('secondaryGrenadeCount');
const secondaryGrenadeEquipment = document.getElementById('secondaryGrenadeEquipment');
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

function setText(element: HTMLElement | null, value: string): void {
  if (element && element.textContent !== value) element.textContent = value;
}

export function updateHUD(): void {
  const secondary = game.loadout?.grenade ?? 'flash';
  setText(primaryGrenadeCount, String(game.grenades?.explosive ?? 0));
  setText(secondaryGrenadeCount, String(game.grenades?.[secondary] ?? 0));
  if (secondaryGrenadeEquipment) {
    if (secondaryGrenadeEquipment.dataset.kind !== secondary)
      secondaryGrenadeEquipment.dataset.kind = secondary;
    const label = `${GRENADES[secondary].name}, ${game.grenades?.[secondary] ?? 0}`;
    if (secondaryGrenadeEquipment.getAttribute('aria-label') !== label)
      secondaryGrenadeEquipment.setAttribute('aria-label', label);
  }
  updateDamageDirections();
  updateVitalsHud();
  if (game.mode === 'mp') {
    // repurposed pills: team scores (rounds won in bomb mode; ffa has no teams) and my kills
    setText(
      scoreEl,
      getMpGameMode() === 'ffa'
        ? 'FREE FOR ALL'
        : TEAM_NAMES[0] + ' ' + game.mpScores[0] + ' / ' + TEAM_NAMES[1] + ' ' + game.mpScores[1],
    );
    setText(enemyCountEl, String(game.score));
  } else {
    setText(scoreEl, String(game.score));
    setText(enemyCountEl, String(enemies.length));
  }
  const equipped = getEquippedWeapon();
  const hasAmmo = equipped !== null && equipped !== 'knife';
  setText(ammoEl, hasAmmo ? String(game.weapon.ammo) : '–');
  setText(
    reserveEl,
    hasAmmo ? String(game.weapon.reserve === Infinity ? '∞' : game.weapon.reserve) : '–',
  );
  setText(weaponNameEl, equipped ? WEAPONS[equipped].name : 'UNARMED');
  renderOpponents();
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
  const opponents = game.mode === 'mp' ? getMultiplayerOpponents() : [];
  const hidden = !game.started || opponents.length === 0;
  if (opponentRoster.hidden !== hidden) opponentRoster.hidden = hidden;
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

// Extension points for js/ui/multiplayer.ts (registered there; avoids a circular import).
// override: return true if it rendered its own screen (multiplayer pause etc.) so showMenu stops.
// extra: extra bottom-bar actions (multiplayer entries) on the start / game-over screens.
let menuOverride: (() => boolean) | null = null;
let menuExtra: (() => MenuAction[]) | null = null;
export function registerMenuHooks(override: () => boolean, extra: () => MenuAction[]): void {
  menuOverride = override;
  menuExtra = extra;
}

// A labelled block on the menu stage (map picker, loadout summary, stats ...).
function menuPanel(label: string, ...nodes: Node[]): HTMLElement {
  const panel = document.createElement('section');
  panel.className = 'msPanel';
  const heading = document.createElement('h3');
  heading.className = 'msPanelLabel';
  heading.textContent = label;
  panel.append(heading, ...nodes);
  return panel;
}

// The card above the big PLAY button: what will be played ("GAME MODES · SOLO SURVIVAL").
function modeCard(label: string, name: string, detail: string): HTMLElement {
  const card = document.createElement('section');
  card.className = 'msModeCard';
  const heading = document.createElement('span');
  heading.className = 'msModeLabel';
  heading.textContent = label;
  const title = document.createElement('strong');
  title.className = 'msModeName';
  title.textContent = name;
  const sub = document.createElement('span');
  sub.className = 'msModeDetail';
  sub.textContent = detail;
  card.append(heading, title, sub);
  return card;
}

function statBlock(label: string, value: string): HTMLElement {
  const block = document.createElement('div');
  block.className = 'msStat';
  const v = document.createElement('strong');
  v.className = 'msStatValue';
  v.textContent = value;
  const l = document.createElement('span');
  l.className = 'msStatLabel';
  l.textContent = label;
  block.append(v, l);
  return block;
}

// START GAME / PLAY AGAIN / RESUME and QUIT are handled by game-flow.ts through these button ids.
const noop = (): void => {};
const settingsAction = (): MenuAction => ({
  id: 'settings',
  label: 'SETTINGS',
  key: 'O',
  onSelect: showSettingsMenu,
});

function inMatch(): boolean {
  return game.started && !game.gameOver;
}

// Start / pause / game-over screen.
export function showMenu(): void {
  if (!game.started || game.gameOver) resetVitalsEffects();
  if (menuOverride?.()) return;
  if (game.gameOver) {
    showMenuScreen({
      tab: null,
      kicker: '// MISSION FAILED',
      title: 'GAME OVER',
      subtitle: 'Score: ' + game.score,
      content: [menuPanel('AFTER ACTION REPORT', statBlock('SCORE', String(game.score)))],
      actions: [
        {
          id: 'again',
          label: 'PLAY AGAIN',
          key: 'ENTER',
          primary: true,
          elementId: 'menuBtn',
          onSelect: noop,
        },
        ...(menuExtra?.() ?? []),
        settingsAction(),
        { id: 'quit', label: 'MAIN MENU', key: 'ESC', elementId: 'quitBtn', onSelect: noop },
      ],
    });
  } else if (!game.started) {
    showMenuScreen({
      tab: 'play',
      kicker: '// SOLO OPERATION',
      title: 'SURVIVE THE WAVES',
      subtitle: 'Hold the line against endless enemy waves.',
      layout: 'home',
      content: [menuPanel('MAP', buildMapPicker()), menuPanel('LOADOUT', buildLoadoutSummary())],
      ctaInfo: [modeCard('GAME MODE', 'SOLO SURVIVAL', 'Endless waves')],
      actions: [
        {
          id: 'start',
          label: 'PLAY',
          key: 'ENTER',
          primary: true,
          elementId: 'menuBtn',
          onSelect: noop,
        },
        ...(menuExtra?.() ?? []),
        { id: 'loadout', label: 'LOADOUT', key: 'L', onSelect: showLoadoutMenu },
        { id: 'character', label: 'OPERATOR', onSelect: showCharacterMenu },
        settingsAction(),
      ],
    });
  } else {
    const solo = game.mode === 'solo';
    showMenuScreen({
      tab: null,
      kicker: '// MISSION PAUSED',
      title: 'PAUSED',
      subtitle: solo ? 'Score: ' + game.score : 'Match in progress',
      content: [],
      stage: { kind: 'off' },
      actions: [
        {
          id: 'resume',
          label: 'RESUME',
          key: 'ENTER',
          primary: true,
          elementId: 'menuBtn',
          onSelect: noop,
        },
        settingsAction(),
        ...(solo
          ? [{ id: 'quit', label: 'QUIT GAME', key: 'X', elementId: 'quitBtn', onSelect: noop }]
          : []),
      ],
    });
  }
}

/** LOADOUT tab: the full loadout editor (only outside a match). */
export function showLoadoutMenu(): void {
  showMenuScreen({
    tab: 'loadout',
    kicker: '// ARMORY',
    title: 'LOADOUT',
    subtitle: 'Kit, primary and secondary for your next deployment.',
    content: [buildLoadoutPanel()],
    actions: [{ id: 'back', label: 'BACK', key: 'ESC', onSelect: showMenu }, settingsAction()],
  });
}

/** SETTINGS tab (or the settings page of the pause / game-over menu). */
export function showSettingsMenu(): void {
  const paused = inMatch() || game.gameOver;
  showMenuScreen({
    tab: paused ? null : 'settings',
    kicker: '// OPTIONS',
    title: 'SETTINGS',
    content: [buildSettingsPanel()],
    actions: [{ id: 'back', label: 'BACK', key: 'ESC', onSelect: showMenu }],
  });
}

registerTabHandler('play', showMenu);
registerTabHandler('loadout', showLoadoutMenu);
registerTabHandler('character', showCharacterMenu);
registerTabHandler('settings', showSettingsMenu);

export function showCharacterMenu(): void {
  showMenuScreen({
    tab: 'character',
    kicker: '// OPERATOR',
    title: 'OPERATOR',
    subtitle: 'Choose your operator for your next deployment.',
    layout: 'home',
    content: [buildCharacterPanel()],
    actions: [{ id: 'back', label: 'BACK', key: 'ESC', onSelect: showMenu }],
  });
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
