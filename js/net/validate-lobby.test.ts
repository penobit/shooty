import { describe, expect, it } from 'vitest';
import { parseClientMsg, parseLobby, parseLoadout, sanitizeLoadout } from './validate.ts';
import { DEFAULT_LOADOUT } from '../weapons/loadout.ts';

const recon = { kit: 'recon', primary: 'sniper', secondary: 'pistol' };

describe('lobby client messages', () => {
  it('parses ready and loadout messages strictly', () => {
    expect(parseClientMsg({ t: 'ready', ready: true })).toEqual({ t: 'ready', ready: true });
    expect(parseClientMsg({ t: 'ready', ready: 'yes' })).toBeNull();
    expect(parseClientMsg({ t: 'loadout', loadout: { ...recon, extra: 1 } })).toEqual({
      t: 'loadout',
      loadout: recon,
    });
    expect(parseClientMsg({ t: 'loadout', loadout: { ...recon, primary: 'ar' } })).toBeNull();
    expect(parseClientMsg({ t: 'loadout' })).toBeNull();
    expect(parseClientMsg({ t: 'skin', skin: 'batman' })).toEqual({ t: 'skin', skin: 'batman' });
    expect(parseClientMsg({ t: 'skin', skin: 'invalid' })).toBeNull();
    expect(parseClientMsg({ t: 'skin', skin: 'rick' })).toEqual({ t: 'skin', skin: 'rick' });
    expect(parseClientMsg({ t: 'skin', skin: 'morty' })).toEqual({ t: 'skin', skin: 'morty' });
    expect(parseClientMsg({ t: 'skin', skin: 'link' })).toEqual({ t: 'skin', skin: 'link' });
  });

  it('falls back to the default loadout for invalid pose loadouts', () => {
    expect(parseLoadout(null)).toBeNull();
    expect(sanitizeLoadout({ kit: 'x' })).toEqual(DEFAULT_LOADOUT);
    expect(sanitizeLoadout({ kit: 'x' })).not.toBe(DEFAULT_LOADOUT);
    const s = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, weapon: 'ar' };
    expect(
      parseClientMsg({
        t: 'pose',
        s,
        weapons: { revision: 0, loadout: { kit: 'nope' }, ammo: [1, 2] },
      }),
    ).toMatchObject({ weapons: { loadout: DEFAULT_LOADOUT } });
  });
});

describe('lobby state', () => {
  const base = {
    config: { name: 'R', mode: 'tdm', maxScore: 5, maxPlayers: 8, map: 'foundry', camera: 'free' },
    scores: [0, 0],
    phase: 'lobby',
  };

  it('parses ready, loadouts, countdown, and visibility', () => {
    const lobby = parseLobby({
      ...base,
      config: { ...base.config, visibility: 'private' },
      countdownMs: 7000,
      players: [
        {
          id: 'a',
          name: 'A',
          team: 0,
          kills: 0,
          deaths: 0,
          ready: true,
          loadout: recon,
          skin: 'batman',
        },
        { id: 'b', name: 'B', team: 1, kills: 0, deaths: 0, ready: 'x', loadout: { kit: 'x' } },
      ],
    });
    expect(lobby?.config.visibility).toBe('private');
    expect(lobby?.countdownMs).toBe(7000);
    expect(lobby?.players[0]).toMatchObject({ ready: true, loadout: recon, skin: 'batman' });
    expect(lobby?.players[1]).not.toHaveProperty('ready');
    expect(lobby?.players[1]).not.toHaveProperty('loadout');
  });

  it('drops invalid countdowns and visibility', () => {
    for (const countdownMs of [null, -5, 'soon', Infinity]) {
      const lobby = parseLobby({
        ...base,
        config: { ...base.config, visibility: 'friends' },
        countdownMs,
        players: [],
      });
      expect(lobby).not.toHaveProperty('countdownMs');
      expect(lobby?.config).not.toHaveProperty('visibility');
    }
  });
});
