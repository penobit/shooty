import { playTone, playNoise, playGunshot } from './audio';

export interface SoundBank {
  pistolShot: () => void;
  arShot: () => void;
  sniperShot: () => void;
  shotgunShot: () => void;
  enemyShot: () => void;
  hit: () => void;
  kill: () => void;
  damage: () => void;
  reloadStart: () => void;
  reloadEnd: () => void;
  switchWeapon: () => void;
  pistolBolt: () => void;
  arBolt: () => void;
  sniperBolt: () => void;
  mp5Bolt: () => void;
  step: () => void;
  enemyStep: () => void;
  jump: () => void;
  land: () => void;
  empty: () => void;
}

export const sounds: SoundBank = {
  pistolShot: () => {
    playGunshot({
      tail: 0.22,
      volume: 0.45,
      bodyFreq: 5000,
      thumpStart: 220,
      thumpEnd: 50,
      crack: 1,
    });
  },
  arShot: () => {
    playGunshot({
      tail: 0.16,
      volume: 0.4,
      bodyFreq: 6000,
      thumpStart: 180,
      thumpEnd: 55,
      crack: 0.9,
    });
  },
  sniperShot: () => {
    playGunshot({
      tail: 0.9,
      volume: 0.6,
      bodyFreq: 4000,
      thumpStart: 140,
      thumpEnd: 30,
      crack: 1,
      echo: true,
    });
  },
  shotgunShot: () => {
    playGunshot({
      tail: 0.35,
      volume: 0.6,
      bodyFreq: 3200,
      thumpStart: 140,
      thumpEnd: 45,
      crack: 0.8,
    });
  },
  enemyShot: () => {
    playGunshot({
      tail: 0.18,
      volume: 0.3,
      bodyFreq: 3500,
      thumpStart: 160,
      thumpEnd: 50,
      crack: 0.7,
    });
  },
  hit: () => {
    playTone(800, 0.05, 'square', 0.12);
    playTone(1200, 0.05, 'sine', 0.08);
  },
  kill: () => {
    playTone(400, 0.1, 'square', 0.15);
    playTone(600, 0.1, 'sine', 0.12);
    playTone(900, 0.15, 'sine', 0.1);
  },
  damage: () => {
    playNoise(0.15, 0.2, 800);
    playTone(80, 0.2, 'sawtooth', 0.15);
  },
  reloadStart: () => {
    playNoise(0.06, 0.15, 2000);
    playTone(300, 0.06, 'square', 0.1);
  },
  reloadEnd: () => {
    playNoise(0.05, 0.18, 3000);
    playTone(500, 0.08, 'square', 0.12);
    playTone(700, 0.05, 'sine', 0.1);
  },
  switchWeapon: () => {
    playNoise(0.05, 0.12, 2500);
    playTone(350, 0.08, 'square', 0.1);
  },
  pistolBolt: () => {
    playNoise(0.055, 0.18, 3200);
    playTone(950, 0.045, 'square', 0.1);
  },
  arBolt: () => {
    playNoise(0.09, 0.2, 1800);
    playTone(520, 0.07, 'sawtooth', 0.12);
  },
  sniperBolt: () => {
    playNoise(0.13, 0.26, 1300);
    playTone(360, 0.1, 'square', 0.15);
    playTone(720, 0.055, 'triangle', 0.08);
  },
  mp5Bolt: () => {
    playNoise(0.07, 0.18, 2400);
    playTone(680, 0.05, 'square', 0.11);
  },
  step: () => {
    playNoise(0.04, 0.06, 400);
  },
  enemyStep: () => {
    playNoise(0.05, 0.04, 350);
  },
  jump: () => {
    playTone(400, 0.1, 'sine', 0.1);
  },
  land: () => {
    playNoise(0.08, 0.12, 500);
  },
  empty: () => {
    playTone(200, 0.05, 'square', 0.08);
  },
};
