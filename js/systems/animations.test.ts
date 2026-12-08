import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { applyReloadPose, sampleBoltPose, sampleReloadPose } from './animations.ts';

function makeModel(overrides: Record<string, unknown> = {}) {
  const group = new Group();
  const mag = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  const newMag = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  const slide = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  const leftHand = new Group();
  const rightHand = new Group();
  Object.assign(group.userData, {
    magBasePos: new Vector3(0.1, 0.2, -0.3),
    leftHandBasePos: new Vector3(-0.2, 0.1, -0.1),
    rightHandBasePos: new Vector3(0.2, 0.1, -0.1),
    slideBasePos: new Vector3(0, 0.3, -0.4),
    mag,
    newMag,
    slide,
    leftHand,
    rightHand,
    slideTravel: 0.05,
    boltPoint: new Vector3(0.3, 0.2, -0.2),
    reloadHandOffset: new Vector3(0, 0.02, 0.08),
    boltHand: 'left',
    ...overrides,
  });
  group.add(mag, newMag, slide, leftHand, rightHand);
  return { group, mag, newMag, slide, leftHand, rightHand };
}

describe('weapon animation poses', () => {
  it('clamps reload time and advances magazine through reload stages', () => {
    expect(sampleReloadPose(-1).mag).toBe('seat');
    expect(sampleReloadPose(0.2).mag).toBe('held');
    expect(sampleReloadPose(0.3).mag).toBe('drop');
    expect(sampleReloadPose(0.4).mag).toBe('gone');
    expect(sampleReloadPose(2).newMag).toBe(false);
  });

  it('can omit bolt cycling and selects the requested hand for bolt poses', () => {
    expect(sampleReloadPose(0.8, 'left', false).slide).toBe(0);
    expect(sampleBoltPose(0.5, 'right').boltHand).toBe('right');
    expect(sampleBoltPose(2).slide).toBe(0);
  });

  it('falls back to the last key when the sample time is not a number', () => {
    const pose = sampleReloadPose(Number.NaN);
    expect(pose.mag).toBe('seat');
    expect(pose.hand.a).toBe('rest');
    expect(pose.hand.b).toBe('rest');
  });

  it('drives the mag, hands, and slide through every reload stage', () => {
    const model = makeModel();
    const held = sampleReloadPose(0.2);
    applyReloadPose(model.group, held, true);
    expect(model.mag.visible).toBe(true);
    expect(model.mag.position.equals(model.group.userData.magBasePos)).toBe(false);

    const drop = sampleReloadPose(0.3);
    applyReloadPose(model.group, drop, true);
    expect(model.mag.rotation.z).toBeGreaterThan(0);
    expect((model.mag.material as MeshBasicMaterial).transparent).toBe(true);

    const gone = sampleReloadPose(0.4);
    applyReloadPose(model.group, gone, true);
    expect(model.mag.visible).toBe(false);
    expect(model.newMag.visible).toBe(true);

    const racking = sampleReloadPose(0.8);
    applyReloadPose(model.group, racking, true);
    expect(model.slide.position.z).toBeGreaterThan(model.group.userData.slideBasePos.z);

    const seat = sampleReloadPose(1);
    applyReloadPose(model.group, seat, false);
    expect(model.mag.visible).toBe(true);
    expect(model.mag.position.equals(model.group.userData.magBasePos)).toBe(true);
    expect(model.newMag.visible).toBe(false);
  });

  it('uses the right hand and restores the idle hands for bolt poses', () => {
    const model = makeModel();
    const bolt = sampleBoltPose(0.5, 'right');
    applyReloadPose(model.group, bolt, true);
    expect(model.rightHand.position.equals(model.group.userData.rightHandBasePos)).toBe(false);
    expect(model.leftHand.position.equals(model.group.userData.leftHandBasePos)).toBe(true);

    applyReloadPose(model.group, sampleReloadPose(0, 'right'), false);
    expect(model.rightHand.position.equals(model.group.userData.rightHandBasePos)).toBe(true);

    const noAnchors = makeModel({ rightHandBasePos: undefined, boltPoint: undefined });
    applyReloadPose(noAnchors.group, bolt, true);
    expect(noAnchors.rightHand.position.x).toBeTypeOf('number');
  });

  it('handles missing optional model parts and a right-side charging handle', () => {
    const noOptional = makeModel({
      reloadHandOffset: undefined,
      slideTravel: undefined,
      boltHand: 'right',
    });
    applyReloadPose(noOptional.group, sampleReloadPose(0.2), true);
    applyReloadPose(noOptional.group, sampleBoltPose(0.5, 'right'), true);
    expect(noOptional.slide.rotation.y).toBeLessThan(0);

    const noHand = makeModel({ leftHand: undefined });
    applyReloadPose(noHand.group, sampleReloadPose(0.2), true);

    const withBareMesh = makeModel();
    withBareMesh.mag.material = null as unknown as MeshBasicMaterial;
    applyReloadPose(withBareMesh.group, sampleReloadPose(0.2), true);
    expect(withBareMesh.mag.visible).toBe(true);

    const crossingRest = makeModel();
    applyReloadPose(crossingRest.group, sampleReloadPose(0.05), true);
    expect(crossingRest.leftHand.position.equals(crossingRest.group.userData.leftHandBasePos)).toBe(
      false,
    );
  });
});
