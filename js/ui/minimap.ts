// Rotating minimap (lower right). The player is a fixed arrow in the centre; the map turns
// around it. Solo: every living enemy is always shown so the player can hunt them down,
// pinned to the edge when outside the map range. Multiplayer: teammates always, opponents
// for 2 s after they fire (pinned to the edge unless the shot came from too far away). Free for
// all has no teammates. Bomb mode adds the plant sites (letters) and the planted bomb.

import { game } from '../state.ts';
import { player } from '../entities/player.ts';
import { enemies } from '../entities/enemies.ts';
import { walls } from '../world/map.ts';
import { getAvatar, getAvatarList } from '../net/remote-players.ts';
import { getMpRound, isFriendlyTeam } from '../systems/mp-game.ts';
import { TEAM_COLORS } from '../net/protocol.ts';
import { getPings } from '../systems/pings.ts';

const SIZE = 160;
const RANGE = 20; // world units from centre to edge
const SCALE = SIZE / 2 / RANGE;
const REVEAL = 2; // seconds an enemy stays visible after firing
const REVEAL_RANGE = 60; // shots farther than this from the player do not show on the map
const EDGE_PADDING = 8; // keeps edge markers fully inside the canvas
const SITE_COLOR = '#ffb02e';
const SITE_FILL = 'rgba(255, 176, 46, 0.18)';

interface ShotReveal {
  x: number;
  z: number;
  color: string;
  alpha: number;
  /** Always shown, pinned to the edge however far away it is. */
  tracked?: boolean;
}

const dpr = Math.min(2, window.devicePixelRatio || 1);

class GameMinimapElement extends HTMLElement {
  canvas!: HTMLCanvasElement;
  ctx!: CanvasRenderingContext2D;

  connectedCallback(): void {
    if (this.canvas) return;
    const canvas = document.createElement('canvas');
    canvas.id = 'minimap';
    canvas.width = canvas.height = SIZE * dpr;
    this.appendChild(canvas);
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  }
}

if (!customElements.get('game-minimap')) customElements.define('game-minimap', GameMinimapElement);

function getMinimap(): GameMinimapElement {
  const element = document.querySelector<GameMinimapElement>('game-minimap');
  if (!element?.canvas || !element.ctx) throw new Error('Minimap component is not connected');
  return element;
}

const hex = (c: number): string => '#' + c.toString(16).padStart(6, '0');

function dot(
  ctx: CanvasRenderingContext2D,
  x: number,
  z: number,
  color: string,
  alpha: number,
): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1.5 / SCALE;
  ctx.beginPath();
  ctx.arc(x, z, 4 / SCALE, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function screenDot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  alpha: number,
): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.globalAlpha = 1;
}

export function updateMinimap(): void {
  const { canvas, ctx } = getMinimap();
  canvas.style.display = game.started ? 'block' : 'none';
  if (!game.started) return;
  const now = performance.now() / 1000;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.save();
  ctx.translate(SIZE / 2, SIZE / 2);
  ctx.scale(SCALE, SCALE);
  ctx.rotate(player.yaw); // forward (-sin yaw, -cos yaw) ends up pointing up
  ctx.translate(-player.pos.x, -player.pos.z);

  ctx.fillStyle = '#9aa7c2';
  for (const [x, z, w, d] of walls) ctx.fillRect(x - w / 2, z - d / 2, w, d);

  const revealAlpha = (t: number | undefined): number => {
    if (t === undefined) return 0;
    const age = now - t;
    return age >= 0 && age < REVEAL ? Math.min(1, (REVEAL - age) * 2) : 0;
  };

  const round = game.mode === 'mp' ? getMpRound() : null;
  if (round) {
    ctx.fillStyle = SITE_FILL;
    ctx.strokeStyle = SITE_COLOR;
    ctx.lineWidth = 1.5 / SCALE;
    for (const site of round.sites) {
      ctx.beginPath();
      ctx.arc(site.x, site.z, site.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  const shotReveals: ShotReveal[] = [];
  if (game.mode === 'mp') {
    for (const a of getAvatarList()) {
      if (!a.alive) continue;
      const { x, z } = a.group.position;
      if (isFriendlyTeam(a.team)) dot(ctx, x, z, hex(TEAM_COLORS[a.team]), 1);
      else {
        const al = revealAlpha(a.group.userData.lastShotAt);
        if (al > 0) shotReveals.push({ x, z, color: hex(TEAM_COLORS[a.team]), alpha: al });
      }
    }
  } else {
    for (const e of enemies)
      shotReveals.push({
        x: e.position.x,
        z: e.position.z,
        color: '#ff3b30',
        alpha: 1,
        tracked: true,
      });
  }
  ctx.restore();

  const centre = SIZE / 2;
  const edge = centre - EDGE_PADDING;
  const cos = Math.cos(player.yaw);
  const sin = Math.sin(player.yaw);

  // Enemy markers are drawn in screen space so they also appear pinned to the
  // minimap corner when outside its range. Untracked shots from too far away are skipped.
  for (const reveal of shotReveals) {
    const dx = reveal.x - player.pos.x;
    const dz = reveal.z - player.pos.z;
    if (!reveal.tracked && Math.hypot(dx, dz) > REVEAL_RANGE) continue;
    const screenX = SCALE * (dx * cos - dz * sin);
    const screenY = SCALE * (dx * sin + dz * cos);
    const clamp = Math.min(1, edge / Math.max(Math.abs(screenX), Math.abs(screenY), 1));
    screenDot(ctx, centre + screenX * clamp, centre + screenY * clamp, reveal.color, reveal.alpha);
  }

  // Bomb sites (letters) and the planted bomb, pinned to the edge when out of range.
  if (round) {
    const toScreen = (x: number, z: number): [number, number] => {
      const dx = x - player.pos.x;
      const dz = z - player.pos.z;
      const screenX = SCALE * (dx * cos - dz * sin);
      const screenY = SCALE * (dx * sin + dz * cos);
      const clamp = Math.min(1, edge / Math.max(Math.abs(screenX), Math.abs(screenY), 1));
      return [centre + screenX * clamp, centre + screenY * clamp];
    };
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const site of round.sites) {
      const [x, y] = toScreen(site.x, site.z);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#000';
      ctx.strokeText(site.id, x, y);
      ctx.fillStyle = SITE_COLOR;
      ctx.fillText(site.id, x, y);
    }
    if (round.bomb && (round.phase === 'planted' || round.phase === 'post')) {
      const [x, y] = toScreen(round.bomb.x, round.bomb.z);
      const on = Math.floor(now * 2) % 2 === 0 || round.phase === 'post';
      ctx.fillStyle = on ? '#ff2a2a' : '#7a1010';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.fillRect(x - 4, y - 4, 8, 8);
      ctx.strokeRect(x - 4, y - 4, 8, 8);
    }
  }

  // Draw ping icons in screen space, so distant targets stay on the nearest
  // minimap edge (or corner) instead of disappearing outside the canvas.
  for (const ping of getPings()) {
    const avatar = ping.kind === 'enemy' && game.mode === 'mp' ? getAvatar(ping.id) : undefined;
    const position =
      ping.kind === 'place'
        ? ping
        : game.mode === 'mp'
          ? avatar?.group.visible
            ? avatar.group.position
            : undefined
          : enemies.find((enemy) => enemy.uuid === ping.id)?.position;
    if (!position) continue;
    const dx = position.x - player.pos.x;
    const dz = position.z - player.pos.z;
    const screenX = SCALE * (dx * cos - dz * sin);
    const screenY = SCALE * (dx * sin + dz * cos);
    const clamp = Math.min(1, edge / Math.max(Math.abs(screenX), Math.abs(screenY), 1));
    const x = centre + screenX * clamp;
    const y = centre + screenY * clamp;
    const size = ping.kind === 'enemy' ? 4 : 6;
    ctx.fillStyle = ping.kind === 'enemy' ? '#df1025' : '#f5cb4b';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.lineTo(x + size, y);
    ctx.lineTo(x, y + size);
    ctx.lineTo(x - size, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // player arrow, fixed pointing up
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(SIZE / 2, SIZE / 2 - 9);
  ctx.lineTo(SIZE / 2 + 6, SIZE / 2 + 7);
  ctx.lineTo(SIZE / 2, SIZE / 2 + 3);
  ctx.lineTo(SIZE / 2 - 6, SIZE / 2 + 7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}
