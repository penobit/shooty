import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

const mocks = vi.hoisted(() => ({ start: vi.fn(), damage: vi.fn(), active: vi.fn(() => false) }));
vi.mock('../entities/enemies.ts', () => ({ enemies: [] }));
vi.mock('../entities/player.ts', () => ({
  player: { pos: new THREE.Vector3(0, 1.6, 1), stanceHeight: 1.6, yaw: 0 },
}));
vi.mock('./shooting.ts', () => ({ damageSoloEnemy: mocks.damage }));
vi.mock('../settings/execution.ts', () => ({ getExecutionType: () => 'knife' }));
vi.mock('./execution-coordinator.ts', () => ({
  startSoloExecutionPresentation: mocks.start,
  isExecutionPresentationActive: mocks.active,
}));

import { enemies } from '../entities/enemies.ts';
import { trySoloExecution } from './execution.ts';

describe('solo execution', () => {
  beforeEach(() => {
    enemies.length = 0;
    vi.clearAllMocks();
    mocks.active.mockReturnValue(false);
  });
  it('uses feet height and defers the kill until presentation completes', () => {
    const enemy = new THREE.Group();
    enemy.rotation.y = Math.PI;
    enemies.push(enemy);
    trySoloExecution();
    expect(mocks.start).toHaveBeenCalledOnce();
    expect(mocks.start.mock.calls[0]?.[0]).toBe(enemy);
    expect(mocks.start.mock.calls[0]?.[1]).toBe('knife');
    expect(mocks.damage).not.toHaveBeenCalled();
    const complete = mocks.start.mock.calls[0]?.[2] as () => void;
    complete();
    expect(mocks.damage).toHaveBeenCalledOnce();
  });
  it('does not start while another execution is active', () => {
    mocks.active.mockReturnValue(true);
    trySoloExecution();
    expect(mocks.start).not.toHaveBeenCalled();
  });
});
