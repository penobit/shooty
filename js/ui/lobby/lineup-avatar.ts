// One soldier on the menu stage: built from the enemy rig, tinted with the team colour,
// holding the loadout primary (low ready in the lobby, high port at the chest in the showcase),
// idling (breathing, weight shift, look-around), walking in on join and fading out on leave.
import * as THREE from 'three';
import {
  ARM,
  LEG,
  buildEnemyModel,
  disposeEnemyModel,
  getEnemyRenderResources,
  type EnemyUserData,
} from '../../models/characters/enemy.ts';
import { displayHeldFirearm } from '../../models/weapons/firearms.ts';
import type { WeaponCustomization } from '../../weapons/customization.ts';
import { lookQuat, solveArm } from '../../systems/enemy-rig.ts';
import type { TeamId } from '../../net/protocol.ts';
import type { FirearmKey } from '../../weapons/types.ts';
import { FIREARM_CATALOG } from '../../weapons/catalog.ts';
import { teamColor } from './lineup-plate.ts';
import { angleDelta, solveLeg } from './lineup-pose.ts';
import { DEFAULT_SKIN, type SkinKey } from '../../skins/definitions.ts';

const WALK_SPEED = 1.45; // m/s
const STRIDE = 0.34;
const TURN_RATE = 5; // rad/s
const FADE_IN = 0.8; // s
const FADE_OUT = 0.55; // s
const WAIST = new THREE.Vector3(0, 0.95, 0); // torso pivot (upper group frame)
const POCKET = new THREE.Vector3(-0.11, 1.37, 0.06); // stock against the right shoulder
const POLE_R = new THREE.Vector3(-0.2, -1, -0.3);
const POLE_L = new THREE.Vector3(0.15, -1, -0.2);
const LOW_YAW = 0.5; // muzzle angled across the body
const LOW_PITCH = -0.62;
const HELD_MAX_LENGTH = 0.85; // metres, measured along the weapon's local barrel axis
const HEAD_OFFSET = new THREE.Vector3(0, 0.36, 0); // nameplate anchor above the neck pivot

// High port (showcase): rifle diagonal across the chest, muzzle up and to the left shoulder.
const PORT_GRIP = new THREE.Vector3(-0.15, 1.08, 0.27); // right hand on the pistol grip
const PORT_DIR = new THREE.Vector3(0.42, 0.88, 0.2).normalize(); // muzzle direction
const PORT_TOP = new THREE.Vector3(-1, 0.45, -0.15); // gun top toward the right shoulder: side faces the camera
const POLE_PORT_R = new THREE.Vector3(-0.6, -0.8, -0.1);
const POLE_PORT_L = new THREE.Vector3(0.7, -0.7, 0);
// Keep the receiver in front of the chest and outside the right shoulder.
const SMG_GRIP = new THREE.Vector3(-0.36, 1.24, 0.31);
const SMG_DIR = new THREE.Vector3(-0.14, 0.98, 0.1).normalize();
// Magazine points along local -Y, toward the camera (+Z in the body frame).
const SMG_TOP = new THREE.Vector3(0, 0.1, -1);
const ASSAULT_GRIP = new THREE.Vector3(-0.12, 1.2, 0.36);
const ASSAULT_DIR = new THREE.Vector3(0.5, -0.8, 0.3).normalize();
const ASSAULT_TOP = new THREE.Vector3(0.8, 0.5, 0);
const SMG_REST_HAND = new THREE.Vector3(0.28, 0.87, 0.03);
const SMG_REST_POLE = new THREE.Vector3(0.8, 0, -0.25);

export type AvatarState = 'entering' | 'idle' | 'leaving';
export type AvatarPose = 'ready' | 'port';

interface FadeMaterial {
  material: THREE.Material;
}

const _gunQ = new THREE.Quaternion();
const _upperQ = new THREE.Quaternion();
const _foreQ = new THREE.Quaternion();
const _elbow = new THREE.Vector3();
const _f = new THREE.Vector3();
const _origin = new THREE.Vector3();
const _grip = new THREE.Vector3();
const _pivot = new THREE.Vector3();
const _bx = new THREE.Vector3();
const _by = new THREE.Vector3();
const _bz = new THREE.Vector3();
const _basis = new THREE.Matrix4();
const _portQ = new THREE.Quaternion();
const _readyQ = new THREE.Quaternion();
const _portOrigin = new THREE.Vector3();
const _poleR = new THREE.Vector3();
const _poleL = new THREE.Vector3();
const _leftTarget = new THREE.Vector3();

export class LineupAvatar {
  readonly root = new THREE.Group();
  readonly body: THREE.Group;
  private readonly u: EnemyUserData;
  state: AvatarState = 'idle';
  fade = 0;
  slot: number;
  private x: number;
  private z: number;
  private yaw: number;
  private targetX = 0;
  private targetZ = 0;
  private targetYaw = 0;
  private walkW = 0;
  private walkPhase = 0;
  private time: number;
  private readonly phase: number;
  private readonly rate: number;
  private delay = 0;
  private lookTimer: number;
  private lookYaw = 0;
  private lookPitch = 0;
  private headYaw = 0;
  private headPitch = 0;
  private gesture = 0;
  private ready = false;
  private team: TeamId | null | undefined;
  private weapon: FirearmKey | null = null;
  private weaponBuild = '';
  private gunMaterials: THREE.Material[] = [];
  private fadeMaterials: FadeMaterial[] = [];
  private transparent = true;
  private pose: AvatarPose = 'ready';
  private poseBlend = 0; // 0 = low ready, 1 = high port

  constructor(
    readonly id: string,
    slot: number,
    start: { x: number; z: number; yaw: number },
    random: () => number = Math.random,
    readonly skin: SkinKey = DEFAULT_SKIN,
  ) {
    this.slot = slot;
    this.body = buildEnemyModel(skin);
    this.u = this.body.userData as EnemyUserData;
    this.u.muzzleFlash.visible = false;
    this.root.add(this.body);
    this.x = start.x;
    this.z = start.z;
    this.yaw = start.yaw;
    this.phase = random() * Math.PI * 2;
    this.rate = 0.85 + random() * 0.3;
    this.time = random() * 10;
    this.lookTimer = 1 + random() * 3;
    for (const material of getEnemyRenderResources(this.body).materials) {
      if (!material.transparent) this.fadeMaterials.push({ material });
    }
    this.applyOpacity(0);
    this.root.position.set(this.x, 0, this.z);
    this.root.rotation.y = this.yaw;
  }

  /** Where to stand; walking there if `walk`, else snapping. */
  setTarget(x: number, z: number, yaw: number, walk: boolean): void {
    this.targetX = x;
    this.targetZ = z;
    this.targetYaw = yaw;
    if (!walk) {
      this.x = x;
      this.z = z;
      this.yaw = yaw;
    }
  }

  /** Seconds to wait before the avatar starts fading / walking in. */
  setDelay(seconds: number): void {
    this.delay = Math.max(0, seconds);
  }

  setTeam(team: TeamId | null): void {
    if (this.team === team) return;
    this.team = team;
    const color = new THREE.Color(teamColor(team));
    const tint =
      team === null ? new THREE.Color(0xe6e6e6) : new THREE.Color(0xffffff).lerp(color, 0.6);
    if (this.skin === DEFAULT_SKIN) {
      for (const material of getEnemyRenderResources(this.body).hitMaterials) {
        if (material.map) material.color.copy(tint);
      }
      for (const eye of this.u.eyes) {
        const material = eye.material;
        if (material instanceof THREE.MeshBasicMaterial) material.color.copy(color);
      }
    } else {
      const markers = this.body.userData.teamMarkers as THREE.MeshStandardMaterial[] | undefined;
      for (const marker of markers ?? []) marker.color.copy(color);
    }
  }

  setWeapon(key: FirearmKey, customization?: WeaponCustomization): void {
    const build = JSON.stringify(customization) ?? '';
    if (this.weapon === key && this.weaponBuild === build) return;
    this.weapon = key;
    this.weaponBuild = build;
    this.disposeGunMaterials();
    try {
      displayHeldFirearm(this.u.gun, key, customization);
    } catch {
      return; // keep the rig's own default rifle
    }
    const held = this.u.gun.getObjectByName('heldFirearm');
    if (held) this.fitHeldSize(held, key);
    // The held model shares materials with a cached template: clone them so fading stays local.
    held?.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const source: THREE.Material | THREE.Material[] = part.material;
      if (Array.isArray(source)) {
        part.material = source.map((m) => this.cloneGunMaterial(m));
      } else {
        part.material = this.cloneGunMaterial(source);
      }
    });
    this.applyOpacity(this.fade);
  }

  /**
   * The world firearm models are far bigger than a soldier would carry (an AR is as long as
   * the body is tall), so shrink them to a believable length. The scale pivots on the right
   * hand's grip so the hands keep holding the gun where they did.
   */
  private fitHeldSize(held: THREE.Object3D, key: FirearmKey): void {
    // Measure in the gun's frame, not world space: the avatar can already be rotated
    // or holding the previous weapon upright when a new one is selected.
    const measurement = held.clone();
    measurement.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(measurement);
    const length = bounds.max.z - bounds.min.z;
    if (!(length > 0)) return;
    const category = FIREARM_CATALOG[key].category;
    const categoryScale = category === 'Rifles' ? 1.2 : category === 'SMGs' ? 0.85 : 1;
    const k = Math.min(1, HELD_MAX_LENGTH / length) * categoryScale;
    const grip = this.u.gripR.position;
    _grip.copy(held.position).sub(grip).multiplyScalar(k).add(grip);
    held.scale.multiplyScalar(k);
    held.position.copy(_grip);
    const muzzle = this.u.gun.getObjectByName('muzzle');
    if (muzzle) muzzle.position.sub(grip).multiplyScalar(k).add(grip);
  }

  setPose(pose: AvatarPose, snap = false): void {
    this.pose = pose;
    if (snap) this.poseBlend = pose === 'port' ? 1 : 0;
  }

  setReady(ready: boolean): void {
    if (ready && !this.ready && this.fade > 0.5) this.gesture = 1;
    this.ready = ready;
  }

  leave(): void {
    this.state = 'leaving';
  }

  /** Anchor for the nameplate, in world space (valid after a render). */
  headWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    return this.u.head.localToWorld(out.copy(HEAD_OFFSET));
  }

  get finished(): boolean {
    return this.state === 'leaving' && this.fade <= 0;
  }

  update(dt: number, random: () => number = Math.random): void {
    if (this.delay > 0) {
      this.delay -= dt;
      this.root.visible = false;
      return;
    }
    this.root.visible = true;
    this.time += dt * this.rate;

    // fade
    if (this.state === 'leaving') this.fade = Math.max(0, this.fade - dt / FADE_OUT);
    else this.fade = Math.min(1, this.fade + dt / FADE_IN);
    this.applyOpacity(this.fade);

    // locomotion toward the pedestal
    const dx = this.targetX - this.x;
    const dz = this.targetZ - this.z;
    const dist = Math.hypot(dx, dz);
    let speed = 0;
    let wantYaw = this.targetYaw;
    if (this.state === 'leaving') {
      // half a step back into the dark
      this.z -= dt * 0.35;
    } else if (dist > 0.02) {
      const step = Math.min(dist, WALK_SPEED * dt);
      this.x += (dx / dist) * step;
      this.z += (dz / dist) * step;
      speed = step / Math.max(dt, 1e-4);
      if (dist > 0.25) wantYaw = Math.atan2(dx, dz);
    } else {
      this.x = this.targetX;
      this.z = this.targetZ;
      if (this.state === 'entering') this.state = 'idle';
    }
    const turn = angleDelta(this.yaw, wantYaw);
    this.yaw += Math.sign(turn) * Math.min(Math.abs(turn), TURN_RATE * dt);
    this.root.position.set(this.x, 0, this.z);
    this.root.rotation.y = this.yaw;

    // look-around while idle
    this.lookTimer -= dt;
    if (this.lookTimer <= 0) {
      const glance = random() < 0.55;
      this.lookYaw = glance ? (random() - 0.5) * 1.1 : 0;
      this.lookPitch = glance ? (random() - 0.4) * 0.25 : 0;
      this.lookTimer = 2.5 + random() * 4;
    }
    this.gesture = Math.max(0, this.gesture - dt / 1.3);
    this.animate(dt, speed);
  }

  private animate(dt: number, speed: number): void {
    const u = this.u;
    const t = this.time + this.phase;
    const target = Math.min(1, speed / WALK_SPEED);
    this.walkW += (target - this.walkW) * Math.min(1, dt * 8);
    const w = this.walkW;
    const idle = 1 - w;
    this.walkPhase += (speed * dt * Math.PI) / (2 * STRIDE);
    const p = this.walkPhase;

    const breathe = Math.sin(t * 1.7);
    const shift = Math.sin(t * 0.42) + 0.35 * Math.sin(t * 0.97 + 1.3); // weight shift
    const nod = Math.sin(Math.PI * this.gesture) * this.gesture;

    // hips: stance drop, walk bob, weight shift roll
    const drop = idle * (0.018 + 0.006 * shift) + w * (0.04 + 0.015 * Math.cos(2 * p));
    u.hips.position.y = -drop;
    u.hips.position.x = idle * 0.012 * shift;
    u.hips.rotation.z = idle * 0.02 * shift;
    const hipY = LEG.hipY - drop;
    const legs = [
      { hip: u.legL, knee: u.kneeL, foot: u.footL, off: 0, stanceZ: 0.09 },
      { hip: u.legR, knee: u.kneeR, foot: u.footR, off: Math.PI, stanceZ: -0.05 },
    ];
    for (const leg of legs) {
      const s = Math.sin(p + leg.off);
      const swing = Math.max(0, -s);
      const zt = w * STRIDE * Math.cos(p + leg.off) + idle * leg.stanceZ;
      const sol = solveLeg(zt, LEG.ankleY + w * 0.12 * swing, hipY);
      leg.hip.rotation.x = sol.hip;
      leg.knee.rotation.x = sol.knee;
      leg.foot.rotation.x = sol.foot + w * 0.3 * swing;
    }

    // torso about the waist: breathing, counter-lean, a little chest lift on READY
    u.upper.rotation.set(
      0.015 * breathe * idle + 0.04 * w - 0.05 * nod,
      0.06 * Math.sin(t * 0.31) * idle + 0.05 * Math.sin(p) * w,
      -0.015 * shift * idle,
    );
    _pivot.copy(WAIST).applyEuler(u.upper.rotation);
    u.upper.position.set(
      WAIST.x - _pivot.x + u.hips.position.x,
      WAIST.y - _pivot.y - drop + 0.004 * breathe * idle,
      WAIST.z - _pivot.z,
    );

    // head: glance around, nod on READY
    const k = 1 - Math.exp(-dt * 3);
    this.headYaw += (this.lookYaw * idle - this.headYaw) * k;
    this.headPitch += (this.lookPitch * idle - this.headPitch) * k;
    u.head.rotation.set(-this.headPitch + 0.3 * nod, this.headYaw, 0.03 * shift * idle);

    // rifle: low ready (muzzle down across the body) blended with high port (muzzle up)
    const wantPort = this.pose === 'port' ? 1 : 0;
    this.poseBlend += (wantPort - this.poseBlend) * Math.min(1, dt * 4);
    const b = this.poseBlend * idle;
    const smg = this.weapon !== null && FIREARM_CATALOG[this.weapon].category === 'SMGs';
    const assault = this.weapon !== null && FIREARM_CATALOG[this.weapon].category === 'Rifles';
    const upright = smg ? b : 0;
    const yaw = LOW_YAW * idle + 0.1 * w;
    const pitch = LOW_PITCH + 0.01 * breathe + 0.35 * nod + 0.12 * w;
    _f.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    lookQuat(_f, _readyQ);
    _origin.copy(POCKET);
    _origin.y += 0.006 * breathe + 0.012 * Math.cos(2 * p) * w;
    _origin.addScaledVector(_grip.copy(u.stockPoint.position).applyQuaternion(_readyQ), -1);
    if (b > 0.001) {
      // basis: z = muzzle, y = gun top (kept facing away from the chest), x = y cross z
      _bz.copy(smg ? SMG_DIR : assault ? ASSAULT_DIR : PORT_DIR);
      _bz.x += 0.015 * shift;
      _bz.y += 0.02 * nod;
      _bz.normalize();
      _by.copy(smg ? SMG_TOP : assault ? ASSAULT_TOP : PORT_TOP);
      _by.addScaledVector(_bz, -_by.dot(_bz)).normalize();
      _bx.crossVectors(_by, _bz);
      _portQ.setFromRotationMatrix(_basis.makeBasis(_bx, _by, _bz));
      _portOrigin.copy(smg ? SMG_GRIP : assault ? ASSAULT_GRIP : PORT_GRIP);
      _portOrigin.y += 0.008 * breathe;
      _portOrigin.addScaledVector(_grip.copy(u.gripR.position).applyQuaternion(_portQ), -1);
      _gunQ.copy(_readyQ).slerp(_portQ, b);
      _origin.lerp(_portOrigin, b);
    } else {
      _gunQ.copy(_readyQ);
    }
    u.gun.position.copy(_origin);
    u.gun.quaternion.copy(_gunQ);
    this.armIK(u.armR, u.elbowR, u.handR, u.gripR, _poleR.copy(POLE_R).lerp(POLE_PORT_R, b));
    this.armIK(u.armL, u.elbowL, u.handL, u.gripL, _poleL.copy(POLE_L).lerp(POLE_PORT_L, b));
    if (upright > 0.001) {
      _leftTarget
        .copy(u.gripL.position)
        .applyQuaternion(_gunQ)
        .add(_origin)
        .lerp(SMG_REST_HAND, upright);
      solveArm(
        u.armL.position,
        _leftTarget,
        _poleL.lerp(SMG_REST_POLE, upright),
        ARM.upper,
        ARM.fore,
        _upperQ,
        _foreQ,
        _elbow,
      );
      u.armL.quaternion.copy(_upperQ);
      u.elbowL.quaternion.copy(_upperQ).invert().multiply(_foreQ);
      u.handL.quaternion.copy(_foreQ).invert().multiply(_gunQ);
    }
  }

  private armIK(
    shoulder: THREE.Object3D,
    elbow: THREE.Object3D,
    hand: THREE.Object3D,
    grip: THREE.Object3D,
    pole: THREE.Vector3,
  ): void {
    _grip.copy(grip.position).applyQuaternion(_gunQ).add(_origin);
    solveArm(shoulder.position, _grip, pole, ARM.upper, ARM.fore, _upperQ, _foreQ, _elbow);
    shoulder.quaternion.copy(_upperQ);
    elbow.quaternion.copy(_upperQ).invert().multiply(_foreQ);
    hand.quaternion.copy(_foreQ).invert().multiply(_gunQ);
  }

  private cloneGunMaterial(material: THREE.Material): THREE.Material {
    const clone = material.clone();
    this.gunMaterials.push(clone);
    if (!clone.transparent) this.fadeMaterials.push({ material: clone });
    return clone;
  }

  private disposeGunMaterials(): void {
    const gun = new Set(this.gunMaterials);
    this.fadeMaterials = this.fadeMaterials.filter((f) => !gun.has(f.material));
    for (const material of this.gunMaterials) material.dispose();
    this.gunMaterials = [];
  }

  private applyOpacity(alpha: number): void {
    const transparent = alpha < 0.999;
    const flip = transparent !== this.transparent;
    this.transparent = transparent;
    for (const { material } of this.fadeMaterials) {
      material.opacity = alpha;
      if (flip || material.transparent !== transparent) {
        material.transparent = transparent;
        material.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.disposeGunMaterials();
    disposeEnemyModel(this.body);
  }
}
