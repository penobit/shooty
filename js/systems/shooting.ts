import * as THREE from 'three';
import { camera } from '../core/scene.ts';
import { castImpactRay, getImpactTargets } from '../core/raycaster.ts';
import { player } from '../entities/player.ts';
import { killEnemy, type KillInfo } from './corpses.ts';
import { enemies } from '../entities/enemies.ts';
import { spawnImpact } from '../entities/impacts.ts';
import { damageGlass } from '../entities/glass.ts';
import { game, getEquippedWeapon } from '../state.ts';
import type { HitZone } from '../weapons/definitions.ts';
import { WEAPONS, zoneDamage } from '../weapons/definitions.ts';
import { sounds } from '../audio/sounds.ts';
import { updateHUD, showHitMarker } from '../ui/hud.ts';
import { gunGroup } from '../models/weapons/viewmodel.ts';
import { getDualPistols, type DualPistol } from '../models/weapons/firearms.ts';
import { spawnEnemies } from '../entities/enemies.ts';
import { registerKill, isUsingArmor } from './armor.ts';
import { recordShot, getViewAngles, getSpreadScale } from './recoil.ts';
import { getAds, lerp } from './ads.ts';
import type { EnemyUserData } from './enemy-ai.ts';
import { alertEnemy, alertEnemiesNear } from './enemy-ai.ts';
import { getAvatarHitMeshes } from '../net/remote-players.ts';
import { mpReportShot, mpRegisterHit } from './mp-game.ts';
import { startReload } from './weapon-actions.ts';
import { KNIFE_SLASH, KNIFE_STAB } from '../weapons/melee.ts';
import { getDualPistolHand } from '../weapons/inventory.ts';
import { isThrowingGrenade } from './grenades.ts';

const GUNSHOT_HEARING = 14; // enemies this close hear an unsuppressed shot

type FlashMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

function fireGun(pistol?: DualPistol): boolean {
  if (game.weapon.ammo <= 0) {
    sounds.empty();
    game.weapon.shootCooldown = 0.2;
    game.weapon.reloadOnRelease = true;
    return false;
  }

  const weapon = WEAPONS[game.currentWeaponKey];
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
    isThrowingGrenade()
  )
    return;
  const weapon = WEAPONS[key];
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
    const direction = new THREE.Vector3(0, 0, -1).applyEuler(rotation);
    // Let the active muzzle converge on the same crosshair aim point as the shot.
    const origin = firingPistol?.muzzle.getWorldPosition(new THREE.Vector3()) ?? camera.position;
    if (firingPistol) direction.multiplyScalar(100).add(camera.position).sub(origin).normalize();
    mpReportShot(key, origin, direction, firingHand);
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
    const direction = new THREE.Vector3(
      (Math.random() - 0.5) * spread,
      (Math.random() - 0.5) * spread,
      -1,
    )
      .applyEuler(rotation)
      .normalize();
    const hit = castImpactRay(camera.position, direction, allTargets, melee?.range ?? 100);
    if (!hit) {
      if (!melee && pellet === 0) {
        spawnImpact(
          camera.position.clone().addScaledVector(direction, 80),
          direction.clone().negate(),
        );
      }
      continue;
    }
    const zone = (hit.object.userData.zone as HitZone | undefined) ?? 'torso';
    const hitNormal = hit.face ? hit.face.normal : direction.clone().negate();
    if (damageGlass(hit.object, hit.point)) {
      spawnImpact(hit.point, hitNormal);
      continue;
    }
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
    spawnImpact(hit.point, hitNormal);
  }
  for (const [id, hit] of remoteDamage) mpRegisterHit(id, hit.damage, hit.headshot);
  for (const [enemy, hit] of localDamage) damageSoloEnemy(enemy, hit.damage, hit.headshot, hit);
}

// Applies player damage (bullets, knife, grenades) to a solo enemy, handling the kill.
export function damageSoloEnemy(
  enemy: THREE.Group,
  damage: number,
  headshot: boolean,
  info?: KillInfo,
): void {
  const eu = enemy.userData as EnemyUserData;
  if (eu.dead) return;
  eu.hp -= damage;
  eu.hitFlash = 0.1;
  alertEnemy(enemy);
  const isKill = eu.hp <= 0;
  showHitMarker(isKill, headshot);
  if (!isKill) {
    sounds.hit();
    return;
  }
  registerKill(enemy.position.clone());
  sounds.kill();
  const idx = enemies.indexOf(enemy);
  if (idx !== -1) enemies.splice(idx, 1);
  killEnemy(enemy, info);
  game.score += 25;
  updateHUD();
  if (enemies.length === 0) setTimeout(spawnEnemies, 600);
}
