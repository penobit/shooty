import { getWeaponDefinition } from '../weapons/equipped.ts';
import * as THREE from 'three';
import { camera } from '../core/scene.ts';
import { castImpactRay, getImpactTargets } from '../core/raycaster.ts';
import { player } from '../entities/player.ts';
import { killEnemy } from './corpses.ts';
import { applyHitReaction } from './hit-reactions.ts';
import { enemies } from '../entities/enemies.ts';
import { spawnImpact } from '../entities/impacts.ts';
import { damageGlass } from '../entities/glass.ts';
import { game, getEquippedWeapon } from '../state.ts';
import type { HitZone } from '../weapons/definitions.ts';
import { zoneDamage } from '../weapons/definitions.ts';
import { sounds } from '../audio/sounds.ts';
import { updateHUD, showHitMarker, showArmorBreak } from '../ui/hud.ts';
import { gunGroup } from '../models/weapons/viewmodel.ts';
import { getDualPistols, type DualPistol } from '../models/weapons/firearms.ts';
import { spawnEnemies } from '../entities/enemies.ts';
import { registerKill, isUsingArmor } from './armor.ts';
import { recordShot, getViewAngles, getSpreadScale } from './recoil.ts';
import { getAds, lerp } from './ads.ts';
import type { EnemyUserData } from './enemy-ai.ts';
import { alertEnemy, alertEnemiesNear } from './enemy-ai.ts';
import { applyDamage } from './vitals.ts';
import { getAvatarHitMeshes } from '../net/remote-players.ts';
import { mpReportShot, mpRegisterHit } from './mp-game.ts';
import { startReload } from './weapon-actions.ts';
import { KNIFE_SLASH, KNIFE_STAB } from '../weapons/melee.ts';
import { getDualPistolHand } from '../weapons/inventory.ts';
import { isThirdPerson } from './view-mode.ts';
import {
  applyShotSpread,
  computeThirdPersonShot,
  getViewDirection,
  TPP_AIM_RANGE,
  type ThirdPersonShot,
} from './third-person-aim.ts';
import { isLocalDowned } from './downed-state.ts';
import { isHoldActionActive } from './hold-action.ts';
import { isThrowingGrenade } from './grenades.ts';

export { computeThirdPersonShot };

/** Applies an explosion to a solo enemy using the same armor and kill rules as gunfire. */
export function damageSoloEnemy(
  enemy: THREE.Group,
  damage: number,
  headshot: boolean,
  hit: { dir: THREE.Vector3; damage: number },
): void {
  const u = enemy.userData as EnemyUserData;
  if (u.dead || damage <= 0) return;
  const result = applyDamage({ hp: u.hp, armor: u.armor ?? 0 }, damage);
  u.hp = result.hp;
  u.armor = result.armor;
  u.hitFlash = 0.1;
  alertEnemy(enemy);
  const killed = u.hp <= 0;
  showHitMarker(killed, headshot);
  if (result.armorBroke && !killed) showArmorBreak();
  if (!killed) {
    sounds.hit();
    return;
  }
  registerKill(enemy.position.clone());
  sounds.kill();
  const index = enemies.indexOf(enemy);
  if (index !== -1) enemies.splice(index, 1);
  killEnemy(enemy, hit);
  game.score += 25;
  updateHUD();
  if (enemies.length === 0) setTimeout(spawnEnemies, 600);
}

const tppDirection = new THREE.Vector3();
const tppView = new THREE.Vector3();
const tppEye = new THREE.Vector3();
const tppShot: ThirdPersonShot = {
  origin: new THREE.Vector3(),
  direction: new THREE.Vector3(0, 0, -1),
  aimPoint: new THREE.Vector3(),
  aimHit: false,
};

const GUNSHOT_HEARING = 14; // enemies this close hear an unsuppressed shot

/** Surface normal of a hit in world space (face normals are object-local). */
export function getWorldNormal(hit: THREE.Intersection, fallbackDir: THREE.Vector3): THREE.Vector3 {
  if (!hit.face) return fallbackDir.clone().negate();
  const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
  // double-sided / back faces: always point against the incoming ray
  if (normal.dot(fallbackDir) > 0) normal.negate();
  return normal;
}

const GLASS_PASS_EPSILON = 0.02; // step past a pane so the next ray doesn't re-hit it
const MAX_GLASS_PANES = 4; // panes a single bullet can punch through

/**
 * Casts a shot ray that shatters any glass panes in its way and keeps going, returning
 * the first non-glass hit (enemy, player, or world) within the remaining range.
 */
export function castThroughGlass(
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  targets: THREE.Object3D[],
  far: number,
): THREE.Intersection | undefined {
  const from = origin.clone();
  let remaining = far;
  for (let pane = 0; pane <= MAX_GLASS_PANES; pane++) {
    const hit = castImpactRay(from, direction, targets, remaining);
    if (!hit) return undefined;
    if (pane === MAX_GLASS_PANES || !damageGlass(hit.object, hit.point, direction)) return hit;
    spawnImpact(hit.point, getWorldNormal(hit, direction), { kind: 'glass', dir: direction });
    remaining -= from.distanceTo(hit.point) + GLASS_PASS_EPSILON;
    if (remaining <= 0) return undefined;
    from.copy(hit.point).addScaledVector(direction, GLASS_PASS_EPSILON);
  }
  return undefined;
}

type FlashMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

function fireGun(pistol?: DualPistol): boolean {
  if (game.weapon.ammo <= 0) {
    sounds.empty();
    game.weapon.shootCooldown = 0.2;
    game.weapon.reloadOnRelease = true;
    return false;
  }

  const weapon = getWeaponDefinition(game.currentWeaponKey);
  game.weapon.shootCooldown = weapon.fireRate;
  game.weapon.ammo--;
  if (game.weapon.ammo <= 0) {
    if (weapon.boltAction) startReload(false);
    else game.weapon.reloadOnRelease = true;
  } else if (weapon.boltAction) {
    game.weapon.boltCycleTimer = 0.7;
    weapon.boltSound();
  }
  game.magAmmo[game.currentWeaponKey] = game.weapon.ammo;
  updateHUD();

  // recoil (viewmodel animation)
  if (pistol) pistol.recoil = 1;
  else game.weapon.recoilVel += weapon.recoilKick;

  // muzzle flash
  const flash = pistol?.flash ?? (gunGroup.userData.flash as FlashMesh | undefined);
  if (flash) {
    flash.visible = true;
    flash.material.opacity = 1;
  }

  // sound
  weapon.sound();
  if (game.mode !== 'mp') alertEnemiesNear(player.pos, GUNSHOT_HEARING);
  return true;
}

export function shoot(sprintingOrSliding = false, heavy = false): void {
  const key = getEquippedWeapon();
  if (
    !key ||
    game.gameOver ||
    game.weapon.reloading ||
    game.weapon.switching ||
    game.weapon.boltCycleTimer > 0 ||
    game.weapon.shootCooldown > 0 ||
    isUsingArmor() ||
    isThrowingGrenade() ||
    isLocalDowned() || // knocked down / reviving (systems/downed.ts)
    isHoldActionActive()
  )
    return;
  const weapon = getWeaponDefinition(key);
  const model = gunGroup.userData.activeModel as THREE.Object3D | undefined;
  const dual = key === 'elites' && model ? getDualPistols(model) : undefined;
  const firingHand = dual ? getDualPistolHand(game.weapon.ammo) : undefined;
  const firingPistol = firingHand && dual?.[firingHand];
  const melee = key === 'knife' ? (heavy ? KNIFE_STAB : KNIFE_SLASH) : null;
  if (melee) {
    game.weapon.knifeAttack = heavy ? 'stab' : 'slash';
    game.weapon.shootCooldown = melee.cooldown;
    weapon.sound();
  } else if (!fireGun(firingPistol)) return;

  // ray from camera, using the same recoiled view angles the camera shows
  const view = getViewAngles(player.pitch, player.yaw);
  // add spread: weapon.hipSpread when hip firing, scaled down by adsSpreadMul while aimed.
  // spread widens during sustained fire (less so while aimed).
  const adsT = sprintingOrSliding ? 0 : getAds();
  const spreadMul = lerp(1, weapon.adsSpreadMul, adsT);
  const spread =
    weapon.hipSpread *
    spreadMul *
    getSpreadScale(game.currentWeaponKey, adsT) *
    (sprintingOrSliding ? 2 : 1);
  // offset in view space (before rotating) so the spread is centred on the crosshair
  const rotation = new THREE.Euler(view.pitch, view.yaw, 0, 'YXZ');

  // the kick for this shot applies after its ray, so the crosshair was on target
  if (!melee) recordShot(key, adsT);

  const mp = game.mode === 'mp';
  const enemyMeshes: THREE.Mesh[] = [];
  if (mp) {
    // remote avatars of BOTH teams stop bullets; only the other team takes damage (mpRegisterHit)
    enemyMeshes.push(...getAvatarHitMeshes());
  } else {
    for (const e of enemies) {
      e.traverseVisible((child: THREE.Object3D) => {
        if ((child as THREE.Mesh).isMesh) {
          child.userData.enemyRef = e;
          enemyMeshes.push(child as THREE.Mesh);
        }
      });
    }
  }

  const allTargets = getImpactTargets(enemyMeshes);

  // Third person: the camera sits behind the player, so aim with the camera ray and
  // shoot from the player's eye toward that point (melee just swings along the view).
  const tpp = isThirdPerson();
  if (tpp) {
    getViewDirection(tppView);
    tppEye.copy(player.pos);
    if (melee) {
      tppShot.origin.copy(tppEye);
      tppShot.direction.copy(tppView);
    } else {
      computeThirdPersonShot(
        camera.position,
        tppView,
        tppEye,
        (origin, dir, far) => {
          const hit = castImpactRay(origin, dir, allTargets, far);
          return hit ? hit.point : null;
        },
        TPP_AIM_RANGE,
        tppShot,
      );
    }
  }
  const rayOrigin = tpp ? tppShot.origin : camera.position;

  if (mp) {
    const direction = tpp
      ? tppShot.direction.clone()
      : new THREE.Vector3(0, 0, -1).applyEuler(rotation);
    // Let the active muzzle converge on the same crosshair aim point as the shot.
    const origin = tpp
      ? tppShot.origin.clone()
      : (firingPistol?.muzzle.getWorldPosition(new THREE.Vector3()) ?? camera.position);
    if (firingPistol && !tpp)
      direction.multiplyScalar(100).add(camera.position).sub(origin).normalize();
    mpReportShot(key, origin, direction, firingHand);
  }

  const remoteDamage = new Map<string, { damage: number; headshot: boolean }>();
  const localDamage = new Map<
    THREE.Group,
    {
      damage: number;
      headshot: boolean;
      point: THREE.Vector3;
      object: THREE.Object3D;
      dir: THREE.Vector3;
    }
  >();
  const pellets = weapon.pellets ?? 1;
  for (let pellet = 0; pellet < pellets; pellet++) {
    const direction = tpp
      ? applyShotSpread(tppDirection.copy(tppShot.direction), melee ? 0 : spread).clone()
      : new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, -1)
          .applyEuler(rotation)
          .normalize();
    const hit = castThroughGlass(rayOrigin, direction, allTargets, melee?.range ?? 100);
    if (!hit) continue;
    const zone = (hit.object.userData.zone as HitZone | undefined) ?? 'torso';
    const hitNormal = getWorldNormal(hit, direction);
    const damage = melee?.damage ?? zoneDamage(weapon, zone);
    const playerId = hit.object.userData.playerId as string | undefined;
    if (mp && playerId) {
      const previous = remoteDamage.get(playerId);
      const headshot = !melee && zone === 'head';
      if (previous) {
        previous.damage += damage;
        previous.headshot ||= headshot;
      } else {
        remoteDamage.set(playerId, { damage, headshot });
      }
    }
    const enemy = mp ? undefined : (hit.object.userData.enemyRef as THREE.Group | undefined);
    if (enemy) {
      const previous = localDamage.get(enemy);
      if (previous) {
        previous.damage += damage;
        previous.headshot ||= !melee && zone === 'head';
      } else {
        localDamage.set(enemy, {
          damage,
          headshot: !melee && zone === 'head',
          dir: direction,
          point: hit.point,
          object: hit.object,
        });
      }
    }
    const fleshy = Boolean(playerId ?? hit.object.userData.enemyRef);
    spawnImpact(hit.point, hitNormal, {
      kind: fleshy ? 'flesh' : 'world',
      dir: direction,
    });
  }
  for (const [id, hit] of remoteDamage) mpRegisterHit(id, hit.damage, hit.headshot);
  for (const [enemy, hit] of localDamage) {
    const eu = enemy.userData as EnemyUserData;
    if (eu.dead) continue;
    const result = applyDamage({ hp: eu.hp, armor: eu.armor ?? 0 }, hit.damage);
    eu.hp = result.hp;
    eu.armor = result.armor;
    eu.hitFlash = 0.1;
    alertEnemy(enemy);
    const isKill = eu.hp <= 0;
    showHitMarker(isKill, hit.headshot);
    if (result.armorBroke && !isKill) showArmorBreak();
    if (!isKill) {
      applyHitReaction(enemy, hit.dir, hit.damage, hit.object);
      sounds.hit();
      continue;
    }
    registerKill(enemy.position.clone());
    sounds.kill();
    const idx = enemies.indexOf(enemy);
    if (idx !== -1) enemies.splice(idx, 1);
    killEnemy(enemy, hit);
    game.score += 25;
    updateHUD();
    if (enemies.length === 0) setTimeout(spawnEnemies, 600);
  }
}
