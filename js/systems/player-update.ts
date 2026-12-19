import { getWeaponDefinition } from '../weapons/equipped.ts';
import * as THREE from 'three';
import { camera } from '../core/scene.ts';
import { player } from '../entities/player.ts';
import { input } from './input.ts';
import { blocksWorldMove, getGroundHeight } from '../world/collision.ts';
import { getMapHalf, mapColliders } from '../world/map.ts';
import { sounds } from '../audio/sounds.ts';
import { updateRecoil, getRecoilKick, getViewAngles } from './recoil.ts';
import { game, getEquippedWeapon } from '../state.ts';
import { getWeaponSprintMultiplier } from '../weapons/definitions.ts';
import { updateAds, lerp, HIP_FOV } from './ads.ts';
import { isUsingArmor } from './armor.ts';
import { updateCrosshair } from '../ui/hud.ts';
import { updateScope } from '../ui/scope.ts';
import { enemies } from '../entities/enemies.ts';
import { getAvatarColliders } from '../net/remote-players.ts';
import { blocksCharacterMove, type CharacterBody } from '../world/character-collision.ts';
import { isThirdPerson } from './view-mode.ts';
import { positionThirdPersonCamera, thirdPersonFov, updateFovKick } from './third-person-camera.ts';
import {
  AIR_ACCEL,
  GROUND_FRICTION,
  GROUND_STOP_SPEED,
  SLIDE_BOOST,
  SLIDE_MIN_SPEED_FRACTION,
  TERMINAL_VELOCITY,
  accelerateToward,
  airAccelerate,
  applyFriction,
  applyLanding,
  groundAccelRate,
  landingSpeedScale,
  movementState,
  tickJumpTimers,
  updateLanding,
  updateSlideVelocity,
  type Vec2,
} from './movement-physics.ts';
import {
  detectTraversal,
  sampleTraversalFeet,
  startTraversal,
  traversalEyeHeight,
  traversalProgress,
  type TraversalKind,
} from './traversal.ts';
import { traversalCameraOffset } from './traversal-view.ts';
import { shatterGlassAt } from '../entities/glass.ts';
import { getWeaponHandSide } from '../models/weapons/weapon-hand.ts';
import { DOWNED_SPEED_MUL } from '../net/protocol.ts';
import { isLocalDowned } from './downed-state.ts';
import { isHoldActionActive } from './hold-action.ts';

export interface PlayerUpdateResult {
  moving: boolean;
  sprinting: boolean;
  crouched: boolean;
  prone: boolean;
  sliding: boolean;
  traversing: boolean;
  traversalKind: TraversalKind | null;
  /** Traversal progress 0..1 (0 when not traversing). */
  traversalT: number;
}

const EYE_HEIGHT = 1.6;
const CROUCH_HEIGHT = 1.05;
const PRONE_HEIGHT = 0.52;
const SLIDE_DURATION = 0.72;
const SLIDE_COOLDOWN = 0.5;
const MOVING_SPEED_THRESHOLD = 0.5;
const TRAVERSAL_EXIT_SPEED = 0.8;
const TRAVERSAL_GLASS_T = 0.25;
const cameraEye = new THREE.Vector3();
const traversalFeet = new THREE.Vector3();
const traversalDir = new THREE.Vector3();

export function updatePlayer(dt: number): PlayerUpdateResult {
  // Knocked down (bomb mode): forced prone crawl, no sprint/jump/stance changes/traversal and
  // no aiming. Holding F on a revive / plant / defuse roots the player in place.
  const downed = isLocalDowned();
  const holding = !downed && isHoldActionActive();
  const locked = downed || holding;
  if (locked) {
    input.adsHeld = false;
    player.traversal = null;
    player.sliding = false;
    player.slideTimer = 0;
  }
  if (downed) player.stance = 'prone';
  updateRecoil(dt);
  const adsT = updateAds(dt);

  const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));

  const move = new THREE.Vector3();
  if (!holding) {
    if (input.keys['w']) move.add(forward);
    if (input.keys['s']) move.sub(forward);
    if (input.keys['d']) move.add(right);
    if (input.keys['a']) move.sub(right);
  }

  const movingForward = move.dot(forward) > 0.1;

  const weapon = getWeaponDefinition(game.currentWeaponKey);
  // ADS takes priority over sprint until the aim button is released and the
  // sights have lowered. Firing itself does not interrupt sprint movement.
  const canSprint =
    !locked &&
    player.traversal === null &&
    input.keys['shift'] === true &&
    movingForward &&
    !isUsingArmor() &&
    !input.adsHeld &&
    adsT < 0.1;

  player.slideCooldown = Math.max(0, player.slideCooldown - dt);

  const weaponSprintSpeed =
    player.sprintSpeed * getWeaponSprintMultiplier(getEquippedWeapon() ? weapon.weight : 0);
  const vel: Vec2 = { x: player.velX, z: player.velZ };
  const landing = movementState.landing;

  const endSlide = (stand: boolean): void => {
    player.sliding = false;
    player.slideTimer = 0;
    player.slideCooldown = SLIDE_COOLDOWN;
    if (stand) player.stance = 'standing';
  };

  if (locked) {
    input.pronePressed = false;
    input.crouchPressed = false;
  }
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
      const boosted = Math.max(weaponSprintSpeed, Math.hypot(vel.x, vel.z)) * SLIDE_BOOST;
      vel.x = player.slideDirection.x * boosted;
      vel.z = player.slideDirection.z * boosted;
    } else if (!input.pronePressed && !player.sliding) {
      player.stance = player.stance === 'crouching' ? 'standing' : 'crouching';
    }
  }
  input.crouchPressed = false;
  input.pronePressed = false;

  if (player.sliding && !player.onGround) {
    endSlide(false);
    player.stance = 'crouching';
  }
  if (player.sliding && input.keys[' ']) {
    endSlide(false);
    player.stance = 'standing';
    input.jumpBlockedUntilRelease = true;
  }
  if (
    !locked &&
    (player.stance === 'prone' || player.stance === 'crouching') &&
    !player.sliding &&
    input.keys[' '] &&
    !movementState.jumpWasDown
  ) {
    // space while prone or crouching stands up instead of jumping
    player.stance = 'standing';
    input.jumpBlockedUntilRelease = true;
  }
  if (player.sliding) {
    player.slideTimer = Math.max(0, player.slideTimer - dt);
    const slideSpeed = updateSlideVelocity(vel, move.x, move.z, dt);
    if (slideSpeed > 1e-6) player.slideDirection.set(vel.x / slideSpeed, 0, vel.z / slideSpeed);
    if (player.slideTimer === 0 || slideSpeed < player.walkSpeed * SLIDE_MIN_SPEED_FRACTION) {
      endSlide(false);
      if (input.keys['shift']) player.stance = 'standing';
    }
  }
  // Sprint resumes as soon as the slide ends, including during gunfire.
  if (canSprint && player.onGround && !player.sliding) player.stance = 'standing';
  // jump input: coyote time and buffering
  const jumpDown = !locked && input.keys[' '] === true;
  const jumpPressed = jumpDown && !movementState.jumpWasDown && !input.jumpBlockedUntilRelease;
  movementState.jumpWasDown = jumpDown;
  const timers = tickJumpTimers(movementState.jump, player.onGround, jumpPressed, dt);

  // vault / climb / window: a fresh jump press while moving forward into an obstacle
  if (
    !player.traversal &&
    jumpPressed &&
    (player.onGround || (timers.coyote > 0 && player.velY <= 0)) &&
    player.stance !== 'prone' &&
    !player.sliding &&
    move.lengthSq() > 0 &&
    move.clone().normalize().dot(forward) > 0.5
  ) {
    const plan = detectTraversal(
      { x: player.pos.x, y: player.pos.y - player.stanceHeight, z: player.pos.z },
      forward.x,
      forward.z,
      player.radius,
    );
    if (plan) {
      player.traversal = startTraversal(plan);
      timers.buffer = 0;
      timers.coyote = 0;
      player.stance = 'standing';
      player.sliding = false;
      player.slideTimer = 0;
      sounds.jump();
    }
  }
  const traversing = player.traversal !== null;
  const kindOf: TraversalKind = player.traversal?.kind ?? 'vault';
  let traversalT = 0;
  const sprinting = canSprint && !traversing && player.stance === 'standing' && !player.sliding;
  const targetHeight = player.sliding
    ? 0.78
    : player.stance === 'prone'
      ? PRONE_HEIGHT
      : player.stance === 'crouching'
        ? CROUCH_HEIGHT
        : EYE_HEIGHT;
  let horizontalSpeed = 0;
  const hasInput = move.lengthSq() > 0;
  if (player.traversal) {
    const state = player.traversal;
    state.elapsed += dt;
    traversalT = traversalProgress(state);
    sampleTraversalFeet(state, traversalT, traversalFeet);
    player.stanceHeight = traversalEyeHeight(state.kind, traversalT);
    player.pos.set(traversalFeet.x, traversalFeet.y + player.stanceHeight, traversalFeet.z);
    player.velY = 0;
    player.onGround = false;
    player.stance = 'standing';
    if (
      state.kind === 'window' &&
      state.window &&
      !state.glassBroken &&
      traversalT >= TRAVERSAL_GLASS_T
    ) {
      state.glassBroken = true;
      traversalDir.set(state.dirX, 0, state.dirZ);
      shatterGlassAt(state.window.x, state.window.y, state.window.z, traversalDir);
    }
    if (traversalT >= 1) {
      player.velX = state.dirX * player.walkSpeed * TRAVERSAL_EXIT_SPEED;
      player.velZ = state.dirZ * player.walkSpeed * TRAVERSAL_EXIT_SPEED;
      player.traversal = null;
      sounds.step();
    } else {
      player.velX = 0;
      player.velZ = 0;
    }
    vel.x = player.velX;
    vel.z = player.velZ;
    horizontalSpeed = 0;
  } else {
    const previousHeight = player.stanceHeight;
    player.stanceHeight += (targetHeight - player.stanceHeight) * Math.min(1, dt * 12);
    // Keep the feet at the same world height while the eye moves with the stance.
    player.pos.y += player.stanceHeight - previousHeight;
    const stanceSpeed = player.stance === 'prone' ? 0.42 : player.stance === 'crouching' ? 0.68 : 1;
    const speed = downed
      ? player.walkSpeed * DOWNED_SPEED_MUL * landingSpeedScale(landing)
      : (sprinting ? weaponSprintSpeed : player.walkSpeed * stanceSpeed) *
        lerp(1, weapon.adsMoveMul, adsT) *
        landingSpeedScale(landing);

    if (!player.sliding) {
      if (move.lengthSq() > 0) move.normalize();
      if (player.onGround) {
        if (hasInput) {
          accelerateToward(vel, move.x * speed, move.z * speed, groundAccelRate(sprinting), dt);
        } else {
          applyFriction(vel, GROUND_FRICTION, GROUND_STOP_SPEED, dt);
        }
      } else if (hasInput) {
        airAccelerate(vel, move.x, move.z, speed, AIR_ACCEL, dt);
      }
    }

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

    const dx = vel.x * dt;
    if (dx !== 0) {
      const newX = player.pos.x + dx;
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
      } else {
        vel.x = 0;
      }
    }
    const dz = vel.z * dt;
    if (dz !== 0) {
      const newZ = player.pos.z + dz;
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
      } else {
        vel.z = 0;
      }
    }

    // clamp to arena
    const bound = getMapHalf() - 1;
    const clampedX = Math.max(-bound, Math.min(bound, player.pos.x));
    const clampedZ = Math.max(-bound, Math.min(bound, player.pos.z));
    if (clampedX !== player.pos.x) vel.x = 0;
    if (clampedZ !== player.pos.z) vel.z = 0;
    player.pos.x = clampedX;
    player.pos.z = clampedZ;

    horizontalSpeed = Math.hypot(vel.x, vel.z);
    player.velX = vel.x;
    player.velZ = vel.z;

    // footsteps scale with actual speed
    if (player.onGround && horizontalSpeed > MOVING_SPEED_THRESHOLD) {
      player.stepTimer -= dt * (horizontalSpeed / player.walkSpeed);
      if (player.stepTimer <= 0) {
        sounds.step();
        player.stepTimer = 0.45;
      }
    }

    const wantsJump = (jumpDown && !input.jumpBlockedUntilRelease) || timers.buffer > 0;
    const canJump = player.onGround || (timers.coyote > 0 && player.velY <= 0);
    if (wantsJump && canJump) {
      player.velY = player.jumpForce;
      player.onGround = false;
      timers.coyote = 0;
      timers.buffer = 0;
      sounds.jump();
    }

    // gravity
    const previousFeetY = player.pos.y - player.stanceHeight;
    player.velY = Math.max(TERMINAL_VELOCITY, player.velY - player.gravity * dt);
    player.pos.y += player.velY * dt;

    // ground collision (height-aware: basements and upper floors)
    const groundY =
      getGroundHeight(player.pos.x, player.pos.z, previousFeetY) + player.stanceHeight;
    if (player.pos.y <= groundY) {
      if (!player.onGround) {
        const impact = -player.velY;
        if (player.velY < -3) sounds.land();
        const scale = applyLanding(landing, impact);
        player.velX *= scale;
        player.velZ *= scale;
      }
      player.pos.y = groundY;
      player.velY = 0;
      player.onGround = true;
    } else {
      player.onGround = false;
    }
    updateLanding(landing, dt);
  }

  // camera
  const thirdPerson = isThirdPerson();
  const view = getViewAngles(player.pitch, player.yaw);
  if (thirdPerson) {
    positionThirdPersonCamera(camera, {
      eye: cameraEye.copy(player.pos).setY(player.pos.y + landing.offset),
      stanceHeight: player.stanceHeight,
      yaw: view.yaw,
      pitch: view.pitch,
      adsT,
      handSide: getWeaponHandSide(),
      colliders: mapColliders,
      dt,
      stance: player.stance,
      sprinting,
      sliding: player.sliding,
      speed: horizontalSpeed,
      recoilKick: getRecoilKick(),
      scoped: weapon.scoped ?? false,
    });
  } else {
    const tv = traversing ? traversalCameraOffset(kindOf, traversalT) : { y: 0, pitch: 0, roll: 0 };
    camera.position.copy(player.pos);
    camera.position.y += landing.offset + tv.y;
    camera.rotation.set(view.pitch + tv.pitch, view.yaw, tv.roll, 'YXZ');
  }

  // zoom: only touch the projection matrix when the FOV actually changes
  // scoped weapons: modest zoom while the gun comes up, then the scope zoom once the eyepiece is at the eye
  let fov: number;
  if (thirdPerson) {
    // The third-person ADS tuck replaces the scope view; scoped weapons just zoom a bit more.
    fov = thirdPersonFov(HIP_FOV, weapon.adsFov, weapon.scopeFov, weapon.scoped ?? false, adsT);
  } else if (weapon.scoped) {
    const p = Math.min(1, adsT / 0.5);
    const z = Math.min(1, Math.max(0, (adsT - 0.4) / 0.35));
    const zs = z * z * (3 - 2 * z);
    fov = lerp(lerp(HIP_FOV, weapon.adsFov, p), weapon.scopeFov as number, zs);
  } else {
    fov = lerp(HIP_FOV, weapon.adsFov, adsT);
  }
  fov += updateFovKick(dt, sprinting, player.sliding, thirdPerson);
  if (Math.abs(camera.fov - fov) > 0.01) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  updateCrosshair(thirdPerson ? 0 : adsT, getRecoilKick(), sprinting || player.sliding, dt);
  updateScope(thirdPerson ? 0 : adsT, dt);

  return {
    moving: !traversing && hasInput && player.onGround && horizontalSpeed > MOVING_SPEED_THRESHOLD,
    sprinting,
    crouched: player.stance === 'crouching',
    prone: player.stance === 'prone',
    sliding: player.sliding,
    traversing: traversing,
    traversalKind: traversing ? kindOf : null,
    traversalT: traversing ? traversalT : 0,
  };
}
