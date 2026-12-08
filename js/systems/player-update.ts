import * as THREE from 'three';
import { camera } from '../core/scene.ts';
import { player } from '../entities/player.ts';
import { input } from './input.ts';
import { blocksWorldMove, getGroundHeight } from '../world/collision.ts';
import { getMapHalf, mapColliders } from '../world/map.ts';
import { sounds } from '../audio/sounds.ts';
import { updateRecoil, getRecoilKick, getViewAngles } from './recoil.ts';
import { game, getEquippedWeapon } from '../state.ts';
import { getWeaponSprintMultiplier, WEAPONS } from '../weapons/definitions.ts';
import { updateAds, lerp, HIP_FOV } from './ads.ts';
import { isUsingArmor } from './armor.ts';
import { updateCrosshair } from '../ui/hud.ts';
import { updateScope } from '../ui/scope.ts';
import { enemies } from '../entities/enemies.ts';
import { getAvatarColliders } from '../net/remote-players.ts';
import { blocksCharacterMove, type CharacterBody } from '../world/character-collision.ts';
import { isThirdPerson } from './view-mode.ts';
import { positionThirdPersonCamera } from './third-person-camera.ts';
import { getWeaponHandSide } from '../models/weapons/weapon-hand.ts';

export interface PlayerUpdateResult {
  moving: boolean;
  sprinting: boolean;
  crouched: boolean;
  prone: boolean;
  sliding: boolean;
}

const EYE_HEIGHT = 1.6;
const CROUCH_HEIGHT = 1.05;
const PRONE_HEIGHT = 0.52;
const SLIDE_DURATION = 0.72;
const SLIDE_COOLDOWN = 0.75;

export function updatePlayer(dt: number): PlayerUpdateResult {
  updateRecoil(dt);
  const adsT = updateAds(dt);

  const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));

  const move = new THREE.Vector3();
  if (input.keys['w']) move.add(forward);
  if (input.keys['s']) move.sub(forward);
  if (input.keys['d']) move.add(right);
  if (input.keys['a']) move.sub(right);

  const movingForward = move.dot(forward) > 0.1;

  const weapon = WEAPONS[game.currentWeaponKey];
  // ADS takes priority over sprint until the aim button is released and the
  // sights have lowered. Firing itself does not interrupt sprint movement.
  const canSprint =
    input.keys['shift'] === true &&
    movingForward &&
    !isUsingArmor() &&
    !input.adsHeld &&
    adsT < 0.1;

  player.slideCooldown = Math.max(0, player.slideCooldown - dt);

  if (input.pronePressed) {
    player.stance = player.stance === 'prone' ? 'standing' : 'prone';
    if (player.sliding) player.slideCooldown = SLIDE_COOLDOWN;
    player.sliding = false;
    player.slideTimer = 0;
  }
  if (input.crouchPressed) {
    if (
      canSprint &&
      player.onGround &&
      !player.sliding &&
      player.slideCooldown <= 0 &&
      !input.pronePressed
    ) {
      player.sliding = true;
      player.slideTimer = SLIDE_DURATION;
      player.stance = 'crouching';
      player.slideDirection.copy(move).normalize();
    } else if (!input.pronePressed && !player.sliding) {
      player.stance = player.stance === 'crouching' ? 'standing' : 'crouching';
    }
  }
  input.crouchPressed = false;
  input.pronePressed = false;

  if (player.sliding && !player.onGround) {
    player.sliding = false;
    player.slideTimer = 0;
    player.slideCooldown = SLIDE_COOLDOWN;
    player.stance = 'crouching';
  }
  if (player.sliding && input.keys[' ']) {
    player.sliding = false;
    player.slideTimer = 0;
    player.slideCooldown = SLIDE_COOLDOWN;
    player.stance = 'standing';
    input.jumpBlockedUntilRelease = true;
  }
  if (player.sliding) {
    player.slideTimer = Math.max(0, player.slideTimer - dt);
    if (player.slideTimer === 0) {
      player.sliding = false;
      player.slideCooldown = SLIDE_COOLDOWN;
      if (input.keys['shift']) player.stance = 'standing';
    } else move.copy(player.slideDirection);
  }
  // Sprint resumes as soon as the slide ends, including during gunfire.
  if (canSprint && player.onGround && !player.sliding) player.stance = 'standing';
  const sprinting = canSprint && player.stance === 'standing' && !player.sliding;
  const targetHeight = player.sliding
    ? 0.78
    : player.stance === 'prone'
      ? PRONE_HEIGHT
      : player.stance === 'crouching'
        ? CROUCH_HEIGHT
        : EYE_HEIGHT;
  const previousHeight = player.stanceHeight;
  player.stanceHeight += (targetHeight - player.stanceHeight) * Math.min(1, dt * 12);
  // Keep the feet at the same world height while the eye moves with the stance.
  player.pos.y += player.stanceHeight - previousHeight;
  const stanceSpeed = player.stance === 'prone' ? 0.42 : player.stance === 'crouching' ? 0.68 : 1;
  const sprintSpeed =
    player.sprintSpeed * getWeaponSprintMultiplier(getEquippedWeapon() ? weapon.weight : 0);
  const speed = player.sliding
    ? sprintSpeed
    : (sprinting ? sprintSpeed : player.walkSpeed * stanceSpeed) * lerp(1, weapon.adsMoveMul, adsT);

  const feetY = player.pos.y - player.stanceHeight;
  const bodyHeight = Math.max(0.7, player.stanceHeight + 0.2);
  const proneOffset = player.stance === 'prone' ? 0.7 : 0;
  const bodyOffsetX = forward.x * proneOffset;
  const bodyOffsetZ = forward.z * proneOffset;
  const bodyRadius = player.radius + (player.stance === 'prone' ? 0.35 : 0);
  const bodies: CharacterBody[] =
    game.mode === 'mp'
      ? getAvatarColliders()
      : enemies
          .filter((enemy) => enemy.userData.dead !== true)
          .map((enemy) => ({
            x: enemy.position.x,
            y: enemy.position.y,
            z: enemy.position.z,
            radius: 0.5,
            height: 1.8,
          }));

  if (move.lengthSq() > 0) {
    move.normalize().multiplyScalar(speed * dt);
    const newX = player.pos.x + move.x;
    if (
      !blocksWorldMove(player.pos.x, player.pos.z, newX, player.pos.z, player.radius, feetY) &&
      !blocksCharacterMove(
        player.pos.x + bodyOffsetX,
        player.pos.z + bodyOffsetZ,
        newX + bodyOffsetX,
        player.pos.z + bodyOffsetZ,
        feetY,
        bodyRadius,
        bodyHeight,
        bodies,
      )
    ) {
      player.pos.x = newX;
    }
    const newZ = player.pos.z + move.z;
    if (
      !blocksWorldMove(player.pos.x, player.pos.z, player.pos.x, newZ, player.radius, feetY) &&
      !blocksCharacterMove(
        player.pos.x + bodyOffsetX,
        player.pos.z + bodyOffsetZ,
        player.pos.x + bodyOffsetX,
        newZ + bodyOffsetZ,
        feetY,
        bodyRadius,
        bodyHeight,
        bodies,
      )
    ) {
      player.pos.z = newZ;
    }

    // footsteps
    player.stepTimer -= dt * (sprinting ? 1.6 : player.stance === 'prone' ? 0.6 : 1);
    if (player.stepTimer <= 0 && player.onGround) {
      sounds.step();
      player.stepTimer = 0.45;
    }
  }

  // clamp to arena
  const bound = getMapHalf() - 1;
  player.pos.x = Math.max(-bound, Math.min(bound, player.pos.x));
  player.pos.z = Math.max(-bound, Math.min(bound, player.pos.z));

  // jump
  if (input.keys[' '] && !input.jumpBlockedUntilRelease && player.onGround) {
    player.velY = player.jumpForce;
    player.onGround = false;
    sounds.jump();
  }

  // gravity
  const previousFeetY = player.pos.y - player.stanceHeight;
  player.velY -= player.gravity * dt;
  player.pos.y += player.velY * dt;

  // ground collision (height-aware: basements and upper floors)
  const groundY = getGroundHeight(player.pos.x, player.pos.z, previousFeetY) + player.stanceHeight;
  if (player.pos.y <= groundY) {
    if (!player.onGround && player.velY < -3) {
      sounds.land();
    }
    player.pos.y = groundY;
    player.velY = 0;
    player.onGround = true;
  } else {
    player.onGround = false;
  }

  // camera
  const thirdPerson = isThirdPerson();
  const view = getViewAngles(player.pitch, player.yaw);
  if (thirdPerson) {
    positionThirdPersonCamera(camera, {
      eye: player.pos,
      stanceHeight: player.stanceHeight,
      yaw: view.yaw,
      pitch: view.pitch,
      adsT,
      handSide: getWeaponHandSide(),
      colliders: mapColliders,
    });
  } else {
    camera.position.copy(player.pos);
    camera.rotation.set(view.pitch, view.yaw, 0, 'YXZ');
  }

  // zoom: only touch the projection matrix when the FOV actually changes
  // scoped weapons: modest zoom while the gun comes up, then the scope zoom once the eyepiece is at the eye
  let fov: number;
  if (thirdPerson) {
    // The third-person ADS tuck replaces the scope view; keep a plain ADS zoom.
    fov = lerp(HIP_FOV, weapon.adsFov, adsT);
  } else if (weapon.scoped) {
    const p = Math.min(1, adsT / 0.5);
    const z = Math.min(1, Math.max(0, (adsT - 0.4) / 0.35));
    const zs = z * z * (3 - 2 * z);
    fov = lerp(lerp(HIP_FOV, weapon.adsFov, p), weapon.scopeFov as number, zs);
  } else {
    fov = lerp(HIP_FOV, weapon.adsFov, adsT);
  }
  if (camera.fov !== fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  updateCrosshair(thirdPerson ? 0 : adsT, getRecoilKick(), sprinting || player.sliding, dt);
  updateScope(thirdPerson ? 0 : adsT, dt);

  return {
    moving: move.lengthSq() > 0 && player.onGround,
    sprinting,
    crouched: player.stance === 'crouching',
    prone: player.stance === 'prone',
    sliding: player.sliding,
  };
}
