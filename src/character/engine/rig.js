import * as THREE from 'three';
import { resourceCache } from './resourceCache.js';

/**
 * Base Roblox-style blocky dimensions (in meters) at scale 1.0,
 * normalized to ~2.2m total height to match IslandWorld.
 */
export const BASE_DIMS = {
  headW: 0.62,
  headH: 0.62,
  headD: 0.62,
  neckW: 0.24,
  neckH: 0.08,
  neckD: 0.24,
  torsoW: 0.72,
  torsoH: 0.72,
  torsoD: 0.38,
  armW: 0.28,
  armH: 0.62,
  armD: 0.28,
  handW: 0.24,
  handH: 0.14,
  handD: 0.24,
  legW: 0.32,
  legH: 0.68,
  legD: 0.32,
  footW: 0.33,
  footH: 0.14,
  footD: 0.38,
};

/**
 * Creates the modular humanoid joint hierarchy and base box meshes.
 * All meshes share the cached Unit BoxGeometry for minimal draw-call overhead.
 */
export function createHumanoidRig(colors, quality = 'MEDIUM') {
  const unitBox = resourceCache.getUnitBox();

  const makeBox = (name, colorHex) => {
    const mat = resourceCache.createPartMaterial(colorHex, quality);
    const mesh = new THREE.Mesh(unitBox, mat);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  const root = new THREE.Group();
  root.name = 'char_root';

  const pelvis = new THREE.Group();
  pelvis.name = 'joint_pelvis';
  root.add(pelvis);

  const torso = new THREE.Group();
  torso.name = 'joint_torso';
  pelvis.add(torso);

  const torsoMesh = makeBox('part_torso', colors.torso);
  torso.add(torsoMesh);

  // Clothing & back attachment groups on torso
  const torsoClothGroup = new THREE.Group();
  torsoClothGroup.name = 'cloth_torso';
  torso.add(torsoClothGroup);

  const backAttach = new THREE.Group();
  backAttach.name = 'attach_back';
  torso.add(backAttach);

  // Neck & Head
  const neck = new THREE.Group();
  neck.name = 'joint_neck';
  torso.add(neck);

  const neckMesh = makeBox('part_neck', colors.head);
  neck.add(neckMesh);

  const neckAttach = new THREE.Group();
  neckAttach.name = 'attach_neck';
  neck.add(neckAttach);

  const head = new THREE.Group();
  head.name = 'joint_head';
  neck.add(head);

  const headMesh = makeBox('part_head', colors.head);
  head.add(headMesh);

  // Face decal plane (front +Z of head)
  const faceGeo = resourceCache.getGeometry('face_plane_1', () => new THREE.PlaneGeometry(1, 1));
  const faceMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  const faceMesh = new THREE.Mesh(faceGeo, faceMat);
  faceMesh.name = 'part_face';
  head.add(faceMesh);

  const hairAttach = new THREE.Group();
  hairAttach.name = 'attach_hair';
  head.add(hairAttach);

  const headAttach = new THREE.Group();
  headAttach.name = 'attach_head';
  head.add(headAttach);

  const faceAttach = new THREE.Group();
  faceAttach.name = 'attach_face';
  head.add(faceAttach);

  const earsAttach = new THREE.Group();
  earsAttach.name = 'attach_ears';
  head.add(earsAttach);

  // Arms & Hands
  const leftShoulder = new THREE.Group();
  leftShoulder.name = 'joint_leftShoulder';
  torso.add(leftShoulder);
  const leftArmMesh = makeBox('part_leftArm', colors.leftArm);
  leftShoulder.add(leftArmMesh);
  const leftArmCloth = new THREE.Group();
  leftShoulder.add(leftArmCloth);
  const leftHandJoint = new THREE.Group();
  leftShoulder.add(leftHandJoint);
  const leftHandMesh = makeBox('part_leftHand', colors.leftHand);
  leftHandJoint.add(leftHandMesh);
  const leftHandAttach = new THREE.Group();
  leftHandAttach.name = 'attach_leftHand';
  leftHandJoint.add(leftHandAttach);

  const rightShoulder = new THREE.Group();
  rightShoulder.name = 'joint_rightShoulder';
  torso.add(rightShoulder);
  const rightArmMesh = makeBox('part_rightArm', colors.rightArm);
  rightShoulder.add(rightArmMesh);
  const rightArmCloth = new THREE.Group();
  rightShoulder.add(rightArmCloth);
  const rightHandJoint = new THREE.Group();
  rightShoulder.add(rightHandJoint);
  const rightHandMesh = makeBox('part_rightHand', colors.rightHand);
  rightHandJoint.add(rightHandMesh);
  const rightHandAttach = new THREE.Group();
  rightHandAttach.name = 'attach_rightHand';
  rightHandJoint.add(rightHandAttach);

  // Legs & Feet
  const leftHip = new THREE.Group();
  leftHip.name = 'joint_leftHip';
  pelvis.add(leftHip);
  const leftLegMesh = makeBox('part_leftLeg', colors.leftLeg);
  leftHip.add(leftLegMesh);
  const leftLegCloth = new THREE.Group();
  leftHip.add(leftLegCloth);
  const leftFootJoint = new THREE.Group();
  leftHip.add(leftFootJoint);
  const leftFootMesh = makeBox('part_leftFoot', colors.leftFoot);
  leftFootJoint.add(leftFootMesh);
  const leftFootCloth = new THREE.Group();
  leftFootJoint.add(leftFootCloth);

  const rightHip = new THREE.Group();
  rightHip.name = 'joint_rightHip';
  pelvis.add(rightHip);
  const rightLegMesh = makeBox('part_rightLeg', colors.rightLeg);
  rightHip.add(rightLegMesh);
  const rightLegCloth = new THREE.Group();
  rightHip.add(rightLegCloth);
  const rightFootJoint = new THREE.Group();
  rightHip.add(rightFootJoint);
  const rightFootMesh = makeBox('part_rightFoot', colors.rightFoot);
  rightFootJoint.add(rightFootMesh);
  const rightFootCloth = new THREE.Group();
  rightFootJoint.add(rightFootCloth);

  return {
    root,
    joints: {
      pelvis,
      torso,
      neck,
      head,
      leftShoulder,
      rightShoulder,
      leftHandJoint,
      rightHandJoint,
      leftHip,
      rightHip,
      leftFootJoint,
      rightFootJoint,
    },
    parts: {
      head: headMesh,
      neck: neckMesh,
      torso: torsoMesh,
      leftArm: leftArmMesh,
      rightArm: rightArmMesh,
      leftHand: leftHandMesh,
      rightHand: rightHandMesh,
      leftLeg: leftLegMesh,
      rightLeg: rightLegMesh,
      leftFoot: leftFootMesh,
      rightFoot: rightFootMesh,
      face: faceMesh,
    },
    clothSlots: {
      torso: torsoClothGroup,
      leftArm: leftArmCloth,
      rightArm: rightArmCloth,
      leftLeg: leftLegCloth,
      rightLeg: rightLegCloth,
      leftFoot: leftFootCloth,
      rightFoot: rightFootCloth,
    },
    attachments: {
      head: headAttach,
      hair: hairAttach,
      face: faceAttach,
      ears: earsAttach,
      neck: neckAttach,
      back: backAttach,
      leftHand: leftHandAttach,
      rightHand: rightHandAttach,
    },
    basePelvisY: BASE_DIMS.legH + BASE_DIMS.footH,
  };
}

/**
 * Updates all joint positions and part scales for the given body proportions
 * without recreating any geometries or materials.
 */
export function applyRigProportions(rig, body) {
  const {
    overallScale = 1,
    height = 1,
    headSize = 1.05,
    headWidth = 1,
    torsoWidth = 1,
    armLength = 1,
    armThickness = 1,
    legLength = 1,
    legThickness = 1,
  } = body;

  rig.root.scale.setScalar(overallScale);

  const torsoW = BASE_DIMS.torsoW * torsoWidth;
  const torsoH = BASE_DIMS.torsoH * height;
  const torsoD = BASE_DIMS.torsoD * (0.6 + 0.4 * torsoWidth);

  const legW = BASE_DIMS.legW * legThickness;
  const legH = BASE_DIMS.legH * legLength * height;
  const legD = BASE_DIMS.legD * legThickness;

  const footW = BASE_DIMS.footW * legThickness;
  const footH = BASE_DIMS.footH * Math.min(1.15, Math.max(0.85, height));
  const footD = BASE_DIMS.footD * (0.85 + 0.15 * legThickness);

  const armW = BASE_DIMS.armW * armThickness;
  const armH = BASE_DIMS.armH * armLength * height;
  const armD = BASE_DIMS.armD * armThickness;

  const handW = BASE_DIMS.handW * armThickness;
  const handH = BASE_DIMS.handH * Math.min(1.15, Math.max(0.85, armLength));
  const handD = BASE_DIMS.handD * armThickness;

  const neckW = BASE_DIMS.neckW * Math.min(1.2, torsoWidth);
  const neckH = BASE_DIMS.neckH * height;
  const neckD = BASE_DIMS.neckD;

  const headW = BASE_DIMS.headW * headSize * headWidth;
  const headH = BASE_DIMS.headH * headSize;
  const headD = BASE_DIMS.headD * headSize;

  const pelvisY = legH + footH;
  rig.basePelvisY = pelvisY;
  rig.joints.pelvis.position.set(0, pelvisY, 0);

  // Torso
  rig.joints.torso.position.set(0, 0, 0);
  rig.parts.torso.scale.set(torsoW, torsoH, torsoD);
  rig.parts.torso.position.set(0, torsoH / 2, 0);

  rig.clothSlots.torso.position.set(0, torsoH / 2, 0);
  rig.clothSlots.torso.scale.set(torsoW / BASE_DIMS.torsoW, torsoH / BASE_DIMS.torsoH, torsoD / BASE_DIMS.torsoD);

  rig.attachments.back.position.set(0, torsoH * 0.55, -(torsoD / 2 - BASE_DIMS.torsoD / 2));

  // Neck & Head
  rig.joints.neck.position.set(0, torsoH, 0);
  rig.parts.neck.scale.set(neckW, neckH, neckD);
  rig.parts.neck.position.set(0, neckH / 2, 0);
  rig.attachments.neck.position.set(0, neckH * 0.5, 0);

  rig.joints.head.position.set(0, neckH, 0);
  rig.parts.head.scale.set(headW, headH, headD);
  rig.parts.head.position.set(0, headH / 2, 0);

  // Face plane attached cleanly to front +Z of head
  rig.parts.face.scale.set(headW * 0.88, headH * 0.88, 1);
  rig.parts.face.position.set(0, headH * 0.5, headD / 2 + 0.004);

  // Head attachment points scale with head dimensions
  const headScaleVec = new THREE.Vector3(headW / BASE_DIMS.headW, headH / BASE_DIMS.headH, headD / BASE_DIMS.headD);
  rig.attachments.head.position.set(0, headH / 2, 0);
  rig.attachments.head.scale.copy(headScaleVec);

  rig.attachments.hair.position.set(0, headH / 2, 0);
  rig.attachments.hair.scale.copy(headScaleVec);

  rig.attachments.face.position.set(0, headH / 2, 0);
  rig.attachments.face.scale.copy(headScaleVec);

  rig.attachments.ears.position.set(0, headH / 2, 0);
  rig.attachments.ears.scale.copy(headScaleVec);

  // Shoulders & Arms
  const shoulderX = torsoW / 2 + armW / 2 + 0.02;
  const shoulderY = torsoH - 0.04;

  for (const side of ['left', 'right']) {
    const sign = side === 'left' ? -1 : 1;
    const shoulder = rig.joints[`${side}Shoulder`];
    const armMesh = rig.parts[`${side}Arm`];
    const armCloth = rig.clothSlots[`${side}Arm`];
    const handJoint = rig.joints[`${side}HandJoint`];
    const handMesh = rig.parts[`${side}Hand`];

    shoulder.position.set(sign * shoulderX, shoulderY, 0);
    armMesh.scale.set(armW, armH, armD);
    armMesh.position.set(0, -armH / 2, 0);

    armCloth.position.set(0, -armH / 2, 0);
    armCloth.scale.set(armW / BASE_DIMS.armW, armH / BASE_DIMS.armH, armD / BASE_DIMS.armD);

    handJoint.position.set(0, -armH, 0);
    handMesh.scale.set(handW, handH, handD);
    handMesh.position.set(0, -handH / 2, 0);
  }

  // Hips, Legs & Feet
  const hipX = Math.max(legW * 0.54, torsoW * 0.27);
  for (const side of ['left', 'right']) {
    const sign = side === 'left' ? -1 : 1;
    const hip = rig.joints[`${side}Hip`];
    const legMesh = rig.parts[`${side}Leg`];
    const legCloth = rig.clothSlots[`${side}Leg`];
    const footJoint = rig.joints[`${side}FootJoint`];
    const footMesh = rig.parts[`${side}Foot`];
    const footCloth = rig.clothSlots[`${side}Foot`];

    hip.position.set(sign * hipX, 0, 0);
    legMesh.scale.set(legW, legH, legD);
    legMesh.position.set(0, -legH / 2, 0);

    legCloth.position.set(0, -legH / 2, 0);
    legCloth.scale.set(legW / BASE_DIMS.legW, legH / BASE_DIMS.legH, legD / BASE_DIMS.legD);

    footJoint.position.set(0, -legH, 0);
    footMesh.scale.set(footW, footH, footD);
    footMesh.position.set(0, -footH / 2, 0.03);

    footCloth.position.set(0, -footH / 2, 0.03);
    footCloth.scale.set(footW / BASE_DIMS.footW, footH / BASE_DIMS.footH, footD / BASE_DIMS.footD);
  }
}
