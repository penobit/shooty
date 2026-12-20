// WebGL stage behind the menus: a dark hangar set (lineup-environment.ts) with operators on it.
// Two variants share one renderer / GL context:
//  - 'showcase': the local player's operator up close (thigh up, centred), rifle at high port
//  - 'lobby':    the squad full-body in a V (local player centre-front), low ready, joiners
//                walking in from the back, floor rings + spotlight pools per slot.
// The constructor throws when WebGL is unavailable; the element then falls back to 2D cards.
import * as THREE from 'three';
import type { TeamId } from '../../net/protocol.ts';
import { DEFAULT_LOADOUT } from '../../weapons/loadout.ts';
import type { LineupMember } from './lineup.ts';
import { LineupAvatar } from './lineup-avatar.ts';
import { buildEnvironment, radialTexture, type StageEnvironment } from './lineup-environment.ts';
import { teamColor } from './lineup-plate.ts';
import {
  MAX_VISIBLE_SLOTS,
  layoutSlots,
  slotEntrySide,
  slotPosition,
  slotTeam,
  slotYaw,
  type SlotLayout,
} from './lineup-slots.ts';

export type StageVariant = 'lobby' | 'showcase';

const FOV = 30;
const SHOWCASE_ACCENT = 0x2fd6b4; // teal-green lab light
const SHOWCASE_DISTANCE = 3.8;
const SHOWCASE_EYE_Y = 1.2;
const SHOWCASE_YAW = -0.22;
const LOBBY_EYE_Y = 1.3;
const LOBBY_LOOK_Y = 0.98;
const FRAME_TOP = 2.35; // nameplates sit above the heads
const FRAME_BOTTOM = -0.1;
const WARM_WHITE = new THREE.Color(0xfff4e6);
const TEAM_UI_MARGIN = 1.3; // metres of stage kept free on each side for the lobby UI
const MAX_PIXELS = 2_600_000; // render-buffer budget for full-bleed use

export interface ScreenPoint {
  x: number;
  y: number;
  /** 0..1 visibility (fade) of what sits there. */
  alpha: number;
}

interface SlotProps {
  group: THREE.Group;
  pool: THREE.MeshBasicMaterial;
  ring: THREE.MeshBasicMaterial;
  occupied: number; // 0..1, eased
}

export class LineupStage {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 80);
  private readonly avatars = new Map<string, LineupAvatar>();
  private readonly leaving = new Set<LineupAvatar>();
  private readonly slotProps: SlotProps[] = [];
  private readonly slotRoot = new THREE.Group();
  private readonly shadows = new Map<LineupAvatar, THREE.Mesh>();
  private readonly shadowGeo: THREE.PlaneGeometry;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly env: StageEnvironment;
  private readonly key: THREE.SpotLight;
  private readonly rimL: THREE.DirectionalLight;
  private readonly rimR: THREE.DirectionalLight;
  private readonly glowL: THREE.PointLight;
  private readonly glowR: THREE.PointLight;
  private readonly disposables: { dispose(): void }[] = [];
  private readonly accent = new THREE.Color(SHOWCASE_ACCENT);
  private readonly teamTint: readonly THREE.Color[] = [
    new THREE.Color(teamColor(0)),
    new THREE.Color(teamColor(1)),
  ];
  private readonly accentTarget = new THREE.Color(SHOWCASE_ACCENT);
  private variant: StageVariant = 'lobby';
  private envHex = -1;
  private width = 1;
  private height = 1;
  private slotCount = 1;
  private layout: SlotLayout = 'v';
  private lobbyDistance = 8;
  private time = 0;
  private showcaseRotation = 0;
  private snapCamera = true;
  private readonly camPos = new THREE.Vector3(0, LOBBY_EYE_Y, 8);
  private readonly camLook = new THREE.Vector3(0, LOBBY_LOOK_Y, -0.5);
  private readonly wantPos = new THREE.Vector3();
  private readonly wantLook = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();

  constructor() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setClearColor(0x05070a, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'lineup-canvas';
    this.scene.background = new THREE.Color(0x040a09); // teal-black hangar haze
    this.scene.fog = new THREE.FogExp2(0x071311, 0.045);

    // lights: dim ambient, a soft key spot from the front, accent rims and glows from the set
    this.scene.add(new THREE.HemisphereLight(0x8a96a8, 0x0a0a0c, 0.45));
    this.key = new THREE.SpotLight(0xfff0dc, 60, 22, 0.55, 0.7, 1.6);
    this.key.position.set(1.4, 5.5, 6);
    this.key.target.position.set(0, 1, -0.5);
    const fill = new THREE.DirectionalLight(0x9fb4ff, 0.35);
    fill.position.set(-4, 1.5, 4);
    this.rimL = new THREE.DirectionalLight(0xffffff, 3);
    this.rimL.position.set(-5, 3.5, -5);
    this.rimR = new THREE.DirectionalLight(0xffffff, 3);
    this.rimR.position.set(5, 3.5, -5);
    this.glowL = new THREE.PointLight(0xffffff, 18, 14, 1.6);
    this.glowL.position.set(-8.5, 2.2, -8.5);
    this.glowR = new THREE.PointLight(0xffffff, 18, 14, 1.6);
    this.glowR.position.set(9.2, 2.2, -9.5);
    this.scene.add(this.key, this.key.target, fill, this.rimL, this.rimR, this.glowL, this.glowR);

    this.env = buildEnvironment(this.renderer, this.scene);
    this.scene.add(this.env.group);

    // lobby slot markers: spotlight pool + floor ring
    const poolTex = radialTexture([
      [0, 'rgba(255,255,255,0.85)'],
      [0.35, 'rgba(255,255,255,0.35)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
    const shadowTex = radialTexture([
      [0, 'rgba(0,0,0,0.8)'],
      [0.5, 'rgba(0,0,0,0.4)'],
      [1, 'rgba(0,0,0,0)'],
    ]);
    const poolGeo = new THREE.PlaneGeometry(2.6, 2.6);
    const ringGeo = new THREE.RingGeometry(0.46, 0.5, 64);
    this.shadowGeo = new THREE.PlaneGeometry(1.1, 1.1);
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    });
    this.disposables.push(poolTex, shadowTex, poolGeo, ringGeo, this.shadowGeo, this.shadowMat);
    for (let slot = 0; slot < MAX_VISIBLE_SLOTS; slot++) {
      const group = new THREE.Group();
      const at = slotPosition(slot);
      group.position.set(at.x, 0, at.z);
      const pool = new THREE.MeshBasicMaterial({
        map: poolTex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.2,
      });
      const poolMesh = new THREE.Mesh(poolGeo, pool);
      poolMesh.rotation.x = -Math.PI / 2;
      poolMesh.position.y = 0.006;
      poolMesh.renderOrder = 1;
      const ring = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      });
      const ringMesh = new THREE.Mesh(ringGeo, ring);
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.y = 0.008;
      group.add(poolMesh, ringMesh);
      this.slotRoot.add(group);
      this.disposables.push(pool, ring);
      this.slotProps.push({ group, pool, ring, occupied: 0 });
    }
    this.scene.add(this.slotRoot);
    this.applyAccent(true);
    this.setSlotCount(1);
  }

  /** Switches between the close-up showcase and the squad lobby (avatars fade out). */
  setVariant(variant: StageVariant): void {
    if (variant === this.variant) return;
    this.variant = variant;
    for (const avatar of this.avatars.values()) {
      avatar.leave();
      this.leaving.add(avatar);
    }
    this.avatars.clear();
    this.slotRoot.visible = variant === 'lobby';
    this.env.crate.visible = variant === 'showcase';
    if (variant === 'showcase') this.accentTarget.set(SHOWCASE_ACCENT);
    this.fitCamera();
  }

  get currentVariant(): StageVariant {
    return this.variant;
  }

  /** Rotate only the showcase operator, preserving the angle across loadout and skin changes. */
  rotateShowcase(delta: number): void {
    if (this.variant !== 'showcase') return;
    this.showcaseRotation = (this.showcaseRotation + delta) % (Math.PI * 2);
    for (const avatar of this.avatars.values()) {
      const at = this.placement(avatar.slot);
      avatar.setTarget(at.x, at.z, at.yaw, false);
    }
  }

  /** Lobby team: tints rims, rings and the set (the showcase keeps its own accent). */
  setTeam(team: TeamId | null): void {
    if (this.variant === 'showcase') return;
    this.accentTarget.set(teamColor(team));
  }

  /**
   * Pedestal arrangement: 'v' (one squad) or 'teams' (team 0 left, team 1 right, rings tinted
   * per team). Positions are applied immediately; avatars glide when `sync` re-targets them.
   */
  setLayout(layout: SlotLayout): void {
    if (layout === this.layout) return;
    this.layout = layout;
    this.arrangeSlots();
    this.applyAccent(true);
  }

  /** Pedestals shown: the total in 'v', seats per team in 'teams'. */
  setSlotCount(count: number): void {
    this.slotCount = count;
    this.arrangeSlots();
  }

  private arrangeSlots(): void {
    const shown = new Set(layoutSlots(this.layout, this.slotCount));
    this.slotProps.forEach((props, slot) => {
      const at = slotPosition(slot, this.layout);
      props.group.position.set(at.x, 0, at.z);
      props.group.visible = shown.has(slot);
    });
    this.fitCamera();
  }

  setSize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    this.width = width;
    this.height = height;
    const ratio = Math.min(
      window.devicePixelRatio || 1,
      1.5,
      Math.sqrt(MAX_PIXELS / (width * height)),
    );
    this.renderer.setPixelRatio(Math.max(0.5, ratio));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.fitCamera();
    // the showcase operator's spot depends on the aspect ratio
    if (this.variant === 'showcase') {
      for (const avatar of this.avatars.values()) {
        const at = this.placement(avatar.slot);
        avatar.setTarget(at.x, at.z, at.yaw, false);
      }
    }
  }

  /** Where an avatar on a slot stands in the current variant. */
  private placement(slot: number): { x: number; z: number; yaw: number } {
    if (this.variant === 'showcase') {
      const halfHeight = SHOWCASE_DISTANCE * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
      const halfWidth = halfHeight * this.camera.aspect;
      // centred between the menu's left tiles and right column (a touch right on wide screens)
      const x = this.camera.aspect > 1.4 ? Math.min(halfWidth * 0.06, 0.15) : 0;
      return { x, z: 0, yaw: SHOWCASE_YAW + this.showcaseRotation };
    }
    const at = slotPosition(slot, this.layout);
    return { x: at.x, z: at.z, yaw: slotYaw(slot, this.layout) };
  }

  /**
   * Adds, updates and removes avatars. `slots` maps member id -> slot (from assignSlots).
   * `walkIn`: newcomers walk in from the back; otherwise they fade up in place (staggered).
   */
  sync(
    members: readonly LineupMember[],
    slots: ReadonlyMap<string, number>,
    walkIn: boolean,
  ): void {
    let stagger = this.leaving.size > 0 ? 0.35 : 0;
    const walk = walkIn && this.variant === 'lobby';
    const pose = this.variant === 'showcase' ? 'port' : 'ready';
    for (const member of members) {
      const slot = slots.get(member.id);
      if (slot === undefined) continue;
      const at = this.placement(slot);
      let avatar = this.avatars.get(member.id);
      if (avatar && avatar.skin !== (member.skin ?? 'soldier')) {
        this.avatars.delete(member.id);
        this.removeAvatar(avatar);
        avatar = undefined;
      }
      if (!avatar) {
        avatar = [...this.leaving].find((a) => a.id === member.id);
        if (avatar) {
          // came back while fading out
          this.leaving.delete(avatar);
          avatar.state = 'idle';
          avatar.slot = slot;
          avatar.setTarget(at.x, at.z, at.yaw, true);
        } else {
          const side = slotEntrySide(slot, this.layout);
          const start = walk
            ? { x: at.x + side * 0.9, z: at.z - 5.5, yaw: 0 }
            : { x: at.x, z: at.z, yaw: at.yaw };
          avatar = new LineupAvatar(member.id, slot, start, Math.random, member.skin);
          avatar.state = walk ? 'entering' : 'idle';
          avatar.setTarget(at.x, at.z, at.yaw, walk);
          avatar.setPose(pose, true);
          if (!walk) avatar.setDelay(stagger);
          stagger += 0.12;
          this.scene.add(avatar.root);
          const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
          shadow.rotation.x = -Math.PI / 2;
          shadow.position.y = 0.01;
          shadow.renderOrder = 1;
          this.scene.add(shadow);
          this.shadows.set(avatar, shadow);
        }
        this.avatars.set(member.id, avatar);
      } else if (avatar.slot !== slot) {
        avatar.slot = slot;
        avatar.setTarget(at.x, at.z, at.yaw, true);
      }
      avatar.setPose(pose);
      avatar.setTeam(member.team);
      avatar.setWeapon(
        member.loadout?.primary ?? DEFAULT_LOADOUT.primary,
        member.loadout?.customization?.primary,
      );
      avatar.setReady(member.ready);
    }
    const ids = new Set(members.map((m) => m.id));
    for (const [id, avatar] of this.avatars) {
      if (slots.has(id) && ids.has(id)) continue;
      this.avatars.delete(id);
      avatar.leave();
      this.leaving.add(avatar);
    }
  }

  /** Advances animation by dt seconds and renders a frame. */
  render(dt: number): void {
    this.time += dt;
    for (const avatar of this.avatars.values()) avatar.update(dt);
    for (const avatar of this.leaving) {
      avatar.update(dt);
      if (avatar.finished) this.removeAvatar(avatar);
    }
    for (const [avatar, shadow] of this.shadows) {
      shadow.position.x = avatar.root.position.x;
      shadow.position.z = avatar.root.position.z;
      shadow.visible = avatar.root.visible && avatar.fade > 0.02;
      shadow.scale.setScalar(0.6 + 0.4 * avatar.fade);
    }
    this.applyAccent(false, dt);

    const occupied = new Map<number, number>();
    for (const avatar of this.avatars.values()) occupied.set(avatar.slot, avatar.fade);
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 2.4);
    this.slotProps.forEach((props, slot) => {
      if (!props.group.visible) return;
      const want = occupied.get(slot) ?? 0;
      props.occupied += (want - props.occupied) * Math.min(1, dt * 4);
      const o = props.occupied;
      props.pool.opacity = (0.1 + 0.35 * o) * (slot === 0 ? 1.2 : 1);
      props.ring.opacity = 0.18 + 0.2 * o + 0.3 * (1 - o) * pulse;
    });
    this.env.update(dt, this.time);

    // camera: ease toward the variant's framing, plus a slow drift
    const t = this.time;
    const drift = this.variant === 'showcase' ? 0.35 : 1;
    this.wantPos.x += drift * 0.2 * Math.sin(t * 0.11);
    this.wantPos.y += drift * 0.05 * Math.sin(t * 0.17 + 1);
    this.wantPos.z += drift * 0.12 * Math.sin(t * 0.07);
    this.wantLook.x += drift * 0.06 * Math.sin(t * 0.09 + 0.5);
    const k = this.snapCamera ? 1 : 1 - Math.exp(-dt * 2.5);
    this.snapCamera = false;
    this.camPos.lerp(this.wantPos, k);
    this.camLook.lerp(this.wantLook, k);
    this.fitCamera(); // resets wantPos / wantLook to the undrifted framing
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.renderer.render(this.scene, this.camera);
  }

  /** Screen position (CSS px within the canvas) of a member's nameplate anchor, if shown. */
  memberAnchor(id: string): ScreenPoint | null {
    const avatar = this.avatars.get(id);
    if (!avatar) return null;
    return this.project(avatar.headWorldPosition(this.tmp), avatar.root.visible ? avatar.fade : 0);
  }

  memberAt(x: number, y: number): string | null {
    this.raycaster.setFromCamera(
      new THREE.Vector2((x / this.width) * 2 - 1, 1 - (y / this.height) * 2),
      this.camera,
    );
    const roots = [...this.avatars.values()].filter(
      (avatar) => avatar.root.visible && avatar.fade > 0.02,
    );
    const hits = this.raycaster.intersectObjects(
      roots.map((avatar) => avatar.root),
      true,
    );
    for (const hit of hits) {
      const avatar = roots.find((candidate) => {
        let object: THREE.Object3D | null = hit.object;
        while (object) {
          if (object === candidate.root) return true;
          object = object.parent;
        }
        return false;
      });
      if (avatar) return [...this.avatars].find(([, value]) => value === avatar)?.[0] ?? null;
    }
    return null;
  }

  /** Screen position of an empty pedestal's plate anchor (lobby only). */
  slotAnchor(slot: number): ScreenPoint {
    const at = slotPosition(slot, this.layout);
    const props = this.slotProps[slot];
    const alpha = this.variant === 'lobby' ? 1 - (props?.occupied ?? 0) : 0;
    return this.project(this.tmp.set(at.x, 1.45, at.z), alpha);
  }

  private project(world: THREE.Vector3, alpha: number): ScreenPoint {
    const v = world.project(this.camera);
    return {
      x: ((v.x + 1) / 2) * this.width,
      y: ((1 - v.y) / 2) * this.height,
      alpha: v.z > 1 ? 0 : alpha,
    };
  }

  private applyAccent(snap: boolean, dt = 0): void {
    if (snap) this.accent.copy(this.accentTarget);
    else if (!this.accent.equals(this.accentTarget)) {
      this.accent.lerp(this.accentTarget, Math.min(1, dt * 3));
      const d =
        Math.abs(this.accent.r - this.accentTarget.r) +
        Math.abs(this.accent.g - this.accentTarget.g) +
        Math.abs(this.accent.b - this.accentTarget.b);
      if (d < 0.01) this.accent.copy(this.accentTarget);
    } else if (this.envHex === this.accent.getHex()) return;
    this.rimL.color.copy(this.accent);
    this.rimR.color.copy(this.accent);
    this.glowL.color.copy(this.accent);
    this.glowR.color.copy(this.accent);
    this.slotProps.forEach((props, slot) => {
      const tint =
        this.layout === 'teams' ? (this.teamTint[slotTeam(slot)] ?? this.accent) : this.accent;
      props.ring.color.copy(tint);
      props.pool.color.copy(tint).lerp(WARM_WHITE, 0.7);
    });
    // the reflection environment (PMREM) is rebuilt only once the colour has settled
    if (this.accent.equals(this.accentTarget) && this.envHex !== this.accent.getHex()) {
      this.envHex = this.accent.getHex();
      this.env.setAccent(this.accent);
    }
  }

  /** Sets wantPos / wantLook to the framing of the current variant. */
  private fitCamera(): void {
    const tanV = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    if (this.variant === 'showcase') {
      const at = this.placement(0);
      this.wantPos.set(at.x * 0.25, SHOWCASE_EYE_Y, SHOWCASE_DISTANCE);
      this.wantLook.set(at.x * 0.25, SHOWCASE_EYE_Y - 0.08, 0);
    } else {
      let halfWidth = 0.9;
      let back = 0;
      for (const slot of layoutSlots(this.layout, this.slotCount)) {
        const at = slotPosition(slot, this.layout);
        halfWidth = Math.max(halfWidth, Math.abs(at.x) + 0.85);
        back = Math.min(back, at.z);
      }
      // the roster (right) and match card (left) cover the screen edges in the team lobby
      if (this.layout === 'teams') halfWidth += TEAM_UI_MARGIN;
      const byHeight = (FRAME_TOP - FRAME_BOTTOM) / 2 / tanV;
      const byWidth = halfWidth / (tanV * Math.max(this.camera.aspect, 0.3)) + back * 0.5;
      this.lobbyDistance = Math.max(byHeight, byWidth) + 0.6;
      this.wantPos.set(0, LOBBY_EYE_Y, this.lobbyDistance);
      // team lobby: stand lower on screen so the roster above the squad stays clear
      this.wantLook.set(0, LOBBY_LOOK_Y + (this.layout === 'teams' ? 0.45 : 0), -0.5);
    }
    this.camera.updateProjectionMatrix();
  }

  private removeAvatar(avatar: LineupAvatar): void {
    this.leaving.delete(avatar);
    const shadow = this.shadows.get(avatar);
    shadow?.removeFromParent();
    this.shadows.delete(avatar);
    avatar.dispose();
  }

  dispose(): void {
    for (const avatar of [...this.avatars.values(), ...this.leaving]) this.removeAvatar(avatar);
    this.avatars.clear();
    this.env.dispose();
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}
