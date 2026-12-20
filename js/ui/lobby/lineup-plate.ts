// Nameplates shared by the 3D lineup (projected above each avatar) and the 2D fallback cards.
// Player names are user input: they only ever go through textContent.
import { TEAM_COLORS, type TeamId } from '../../net/protocol.ts';

export interface PlateInfo {
  name: string;
  team: TeamId | null;
  isHost: boolean;
  isMe: boolean;
  ready: boolean;
}

const NEUTRAL_COLOR = 0xd8dde6;

/** Team colour as a number (neutral grey-white for free for all). */
export function teamColor(team: TeamId | null): number {
  return team === null ? NEUTRAL_COLOR : TEAM_COLORS[team];
}

export function teamCss(team: TeamId | null): string {
  return '#' + teamColor(team).toString(16).padStart(6, '0');
}

function span(className: string): HTMLSpanElement {
  const el = document.createElement('span');
  el.className = className;
  return el;
}

/** Builds an empty member plate; fill it with updateMemberPlate(). */
export function createMemberPlate(): HTMLElement {
  const plate = document.createElement('div');
  plate.className = 'lineup-plate';
  plate.dataset.kind = 'member';
  const tags = span('lineup-plate-tags');
  const speaking = span('lineup-speaking');
  speaking.textContent = '🔊';
  speaking.setAttribute('aria-label', 'Speaking');
  speaking.hidden = true;
  const host = span('lineup-tag lineup-tag-host');
  host.textContent = '♛ HOST';
  const you = span('lineup-tag lineup-tag-you');
  you.textContent = 'YOU';
  tags.append(host, you);
  const name = span('lineup-plate-name');
  const status = span('lineup-plate-status');
  const icon = span('lineup-status-icon');
  icon.setAttribute('aria-hidden', 'true');
  const label = span('lineup-status-label');
  status.append(icon, label);
  plate.append(speaking, tags, name, status);
  return plate;
}

/** Writes a member's state into a plate made by createMemberPlate(); no-op writes are skipped. */
export function updateMemberPlate(plate: HTMLElement, info: PlateInfo): void {
  const name = plate.querySelector<HTMLElement>('.lineup-plate-name');
  const host = plate.querySelector<HTMLElement>('.lineup-tag-host');
  const you = plate.querySelector<HTMLElement>('.lineup-tag-you');
  const icon = plate.querySelector<HTMLElement>('.lineup-status-icon');
  const label = plate.querySelector<HTMLElement>('.lineup-status-label');
  if (name && name.textContent !== info.name) name.textContent = info.name;
  if (host) host.hidden = !info.isHost;
  if (you) you.hidden = !info.isMe;
  const wasReady = plate.classList.contains('is-ready');
  plate.classList.toggle('is-ready', info.ready);
  plate.classList.toggle('is-me', info.isMe);
  plate.classList.toggle('is-host', info.isHost);
  if (info.ready && !wasReady && plate.dataset.filled === 'true') {
    // retrigger the CSS pulse on the READY flip
    plate.classList.remove('ready-flash');
    void plate.offsetWidth;
    plate.classList.add('ready-flash');
  }
  plate.dataset.filled = 'true';
  if (icon) icon.textContent = info.ready ? '✔' : '•';
  if (label) label.textContent = info.ready ? 'READY' : 'NOT READY';
  plate.dataset.team = info.team === null ? 'ffa' : String(info.team);
  plate.style.setProperty('--team', teamCss(info.team));
  plate.setAttribute(
    'aria-label',
    `${info.name}${info.isHost ? ', host' : ''}${info.isMe ? ', you' : ''}, ${info.ready ? 'ready' : 'not ready'}`,
  );
}

/** "+ OPEN SLOT / SEARCHING…" plate for an empty pedestal. */
export function createOpenPlate(searching: boolean): HTMLElement {
  const plate = document.createElement('div');
  plate.className = 'lineup-plate lineup-plate-open';
  plate.dataset.kind = 'open';
  const name = span('lineup-plate-name');
  name.textContent = '+ OPEN SLOT';
  const status = span('lineup-plate-status');
  plate.append(name, status);
  setOpenPlateSearching(plate, searching);
  return plate;
}

export function setOpenPlateSearching(plate: HTMLElement, searching: boolean): void {
  const status = plate.querySelector<HTMLElement>('.lineup-plate-status');
  const text = searching ? 'SEARCHING…' : 'WAITING';
  if (status && status.textContent !== text) status.textContent = text;
  plate.classList.toggle('is-searching', searching);
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Soldier silhouette for the 2D fallback (static markup, no user data). */
export function createSilhouette(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 220');
  svg.setAttribute('class', 'lineup-silhouette');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute(
    'd',
    // helmet + head, shoulders, torso with rifle across, legs
    'M50 8c-11 0-18 7-18 17v5c0 8 6 15 13 17l-1 5c-10 2-21 6-25 12-3 5-4 17-5 30l-2 26c0 4 3 6 6 5l6-2 3-23 2 ' +
      '20c-1 9-2 20-1 30l-3 50c0 5 2 10 6 13h12l3-62h1l3 62h12c4-3 6-8 6-13l-3-50c1-10 0-21-1-30l2-20 3 23 6 2c3 ' +
      '1 6-1 6-5l-2-26c-1-13-2-25-5-30-4-6-15-10-25-12l-1-5c7-2 13-9 13-17v-5c0-10-7-17-18-17z',
  );
  const rifle = document.createElementNS(SVG_NS, 'path');
  rifle.setAttribute('class', 'lineup-silhouette-rifle');
  rifle.setAttribute('d', 'M22 104l58 26 3-6-58-26zM72 122l10 14 5-3-9-13z');
  svg.append(path, rifle);
  return svg;
}
