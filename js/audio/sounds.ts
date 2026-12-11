import { playTone, playNoise, playGunshot, type AudioPosition } from './audio.ts';
import { enemyStepVolume, ENEMY_STEP_PANNER_RANGE } from './footsteps.ts';

/** Listener-space position for a cue; omit to play it centred. */
export type SoundCue = (position?: AudioPosition) => void;

export interface SoundBank {
  pistolShot: SoundCue;
  arShot: SoundCue;
  sniperShot: SoundCue;
  shotgunShot: SoundCue;
  enemyShot: SoundCue;
  hit: SoundCue;
  kill: SoundCue;
  damage: SoundCue;
  reloadStart: SoundCue;
  reloadEnd: SoundCue;
  switchWeapon: SoundCue;
  pistolBolt: SoundCue;
  arBolt: SoundCue;
  sniperBolt: SoundCue;
  mp5Bolt: SoundCue;
  step: SoundCue;
  enemyStep: SoundCue;
  jump: SoundCue;
  land: SoundCue;
  empty: SoundCue;
  /** Shooter cue: the target's armor just cracked. */
  armorBreak: SoundCue;
  /** The local player's own armor just broke. */
  armorHitSelf: SoundCue;
}

export const sounds: SoundBank = {
  pistolShot: (position) => {
    playGunshot({
      tail: 0.22,
      volume: 0.45,
      bodyFreq: 5000,
      thumpStart: 220,
      thumpEnd: 50,
      crack: 1,
      position,
    });
  },
  arShot: (position) => {
    playGunshot({
      tail: 0.16,
      volume: 0.4,
      bodyFreq: 6000,
      thumpStart: 180,
      thumpEnd: 55,
      crack: 0.9,
      position,
    });
  },
  sniperShot: (position) => {
    playGunshot({
      tail: 0.9,
      volume: 0.6,
      bodyFreq: 4000,
      thumpStart: 140,
      thumpEnd: 30,
      crack: 1,
      echo: true,
      position,
    });
  },
  shotgunShot: (position) => {
    playGunshot({
      tail: 0.35,
      volume: 0.6,
      bodyFreq: 3200,
      thumpStart: 140,
      thumpEnd: 45,
      crack: 0.8,
      position,
    });
  },
  enemyShot: (position) => {
    playGunshot({
      tail: 0.18,
      volume: 0.3,
      bodyFreq: 3500,
      thumpStart: 160,
      thumpEnd: 50,
      crack: 0.7,
      position,
    });
  },
  hit: (position) => {
    playTone(800, 0.05, 'square', 0.12, true, position);
    playTone(1200, 0.05, 'sine', 0.08, true, position);
  },
  kill: (position) => {
    playTone(400, 0.1, 'square', 0.15, true, position);
    playTone(600, 0.1, 'sine', 0.12, true, position);
    playTone(900, 0.15, 'sine', 0.1, true, position);
  },
  damage: (position) => {
    playNoise(0.15, 0.2, 800, position);
    playTone(80, 0.2, 'sawtooth', 0.15, true, position);
  },
  reloadStart: (position) => {
    playNoise(0.06, 0.15, 2000, position);
    playTone(300, 0.06, 'square', 0.1, true, position);
  },
  reloadEnd: (position) => {
    playNoise(0.05, 0.18, 3000, position);
    playTone(500, 0.08, 'square', 0.12, true, position);
    playTone(700, 0.05, 'sine', 0.1, true, position);
  },
  switchWeapon: (position) => {
    playNoise(0.05, 0.12, 2500, position);
    playTone(350, 0.08, 'square', 0.1, true, position);
  },
  pistolBolt: (position) => {
    playNoise(0.055, 0.18, 3200, position);
    playTone(950, 0.045, 'square', 0.1, true, position);
  },
  arBolt: (position) => {
    playNoise(0.09, 0.2, 1800, position);
    playTone(520, 0.07, 'sawtooth', 0.12, true, position);
  },
  sniperBolt: (position) => {
    playNoise(0.13, 0.26, 1300, position);
    playTone(360, 0.1, 'square', 0.15, true, position);
    playTone(720, 0.055, 'triangle', 0.08, true, position);
  },
  mp5Bolt: (position) => {
    playNoise(0.07, 0.18, 2400, position);
    playTone(680, 0.05, 'square', 0.11, true, position);
  },
  step: (position) => {
    playNoise(0.04, 0.06, 400, position);
  },
  enemyStep: (position) => {
    const distance = position ? Math.hypot(position.x, position.y, position.z) : 0;
    playNoise(0.05, enemyStepVolume(distance), 350, position, ENEMY_STEP_PANNER_RANGE);
  },
  jump: (position) => {
    playTone(400, 0.1, 'sine', 0.1, true, position);
  },
  land: (position) => {
    playNoise(0.08, 0.12, 500, position);
  },
  empty: (position) => {
    playTone(200, 0.05, 'square', 0.08, true, position);
  },
  armorBreak: (position) => {
    // ceramic plate cracking: bright noise burst plus short inharmonic metallic pings
    playNoise(0.09, 0.32, 4200, position, 60, 'highpass');
    playNoise(0.16, 0.12, 7000, position, 60, 'highpass');
    playTone(2350, 0.07, 'triangle', 0.09, true, position);
    playTone(3170, 0.05, 'square', 0.05, true, position);
    playTone(1480, 0.12, 'sine', 0.08, true, position);
  },
  armorHitSelf: (position) => {
    // duller crunch with a low thud: your own plates giving way
    playNoise(0.14, 0.3, 2600, position, 60, 'highpass');
    playNoise(0.2, 0.22, 600, position);
    playTone(140, 0.18, 'sawtooth', 0.12, true, position);
    playTone(1900, 0.06, 'triangle', 0.06, true, position);
  },
};
