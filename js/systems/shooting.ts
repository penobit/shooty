import * as THREE from 'three';
import { camera } from '../core/scene';
import { raycaster } from '../core/raycaster';
import { player } from '../entities/player';
import { killEnemy } from './corpses';
import { enemies } from '../entities/enemies';
import { spawnImpact } from '../entities/impacts';
import { game, getEquippedWeapon } from '../state';
import type { HitZone } from '../weapons/definitions';
import { WEAPONS, zoneDamage } from '../weapons/definitions';
import { sounds } from '../audio/sounds';
import { updateHUD, showHitMarker } from '../ui/hud';
import { gunGroup } from '../models/weapons/viewmodel';
import { getDualPistols, type DualPistol } from '../models/weapons/firearms';
import { mapColliders } from '../world/map';
import { spawnEnemies } from '../entities/enemies';
import { registerKill, isUsingArmor } from './armor';
import { recordShot, getViewAngles, getSpreadScale } from './recoil';
import { getAds, lerp } from './ads';
import type { EnemyUserData } from './enemy-ai';
import { alertEnemy, alertEnemiesNear } from './enemy-ai';
import { getAvatarHitMeshes } from '../net/remote-players';
import { mpReportShot, mpRegisterHit } from './mp-game';
import { startReload } from './weapon-actions';
import { KNIFE_SLASH, KNIFE_STAB } from '../weapons/melee';
import { getDualPistolHand } from '../weapons/inventory';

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
  if (game.mode !== 'mp') alertEnemiesNear(camera.position, GUNSHOT_HEARING);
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
    isUsingArmor()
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

  raycaster.far = melee?.range ?? 100;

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

  const allTargets = [...enemyMeshes, ...mapColliders];
  const remoteDamage = new Map<string, number>();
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
    raycaster.set(camera.position, direction);
    const [hit] = raycaster.intersectObjects(allTargets, false);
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
    const damage = melee?.damage ?? zoneDamage(weapon, zone);
    const playerId = hit.object.userData.playerId as string | undefined;
    if (mp && playerId) remoteDamage.set(playerId, (remoteDamage.get(playerId) ?? 0) + damage);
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
    spawnImpact(hit.point, hit.face ? hit.face.normal : direction.clone().negate());
  }
  for (const [id, damage] of remoteDamage) mpRegisterHit(id, damage);
  for (const [enemy, hit] of localDamage) {
    const eu = enemy.userData as EnemyUserData;
    if (eu.dead) continue;
    eu.hp -= hit.damage;
    eu.hitFlash = 0.1;
    alertEnemy(enemy);
    const isKill = eu.hp <= 0;
    showHitMarker(isKill, hit.headshot);
    if (!isKill) {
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
