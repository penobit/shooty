// Rotating minimap (lower right). The player is a fixed arrow in the centre; the map turns
// around it. Solo: enemies show for 2 s after they fire. Multiplayer: teammates always,
// opponents for 2 s after they fire.

import { game } from '../state';
import { player } from '../entities/player';
import { enemies } from '../entities/enemies';
import { walls } from '../world/map';
import { getAvatar, getAvatarList } from '../net/remote-players';
import { getMyTeam } from '../systems/mp-game';
import { TEAM_COLORS } from '../net/protocol';
import { getPings } from '../systems/pings';

const SIZE = 160;
const RANGE = 20; // world units from centre to edge
const SCALE = SIZE / 2 / RANGE;
const REVEAL = 2; // seconds an enemy stays visible after firing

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

  if (game.mode === 'mp') {
    const my = getMyTeam();
    for (const a of getAvatarList()) {
      if (!a.alive) continue;
      const { x, z } = a.group.position;
      if (a.team === my) dot(ctx, x, z, hex(TEAM_COLORS[a.team]), 1);
      else {
        const al = revealAlpha(a.group.userData.lastShotAt);
        if (al > 0) dot(ctx, x, z, hex(TEAM_COLORS[a.team]), al);
      }
    }
  } else {
    for (const e of enemies) {
      const al = revealAlpha(e.userData.lastShotAt);
      if (al > 0) dot(ctx, e.position.x, e.position.z, '#ff3b30', al);
    }
  }
  ctx.restore();

  // Draw ping icons in screen space, so distant targets stay on the nearest
  // minimap edge (or corner) instead of disappearing outside the canvas.
  const centre = SIZE / 2;
  const edge = centre - 8;
  const cos = Math.cos(player.yaw);
  const sin = Math.sin(player.yaw);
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
