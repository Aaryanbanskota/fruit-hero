import * as THREE from 'three';
import { createHumanoidRig, applyRigProportions, BASE_DIMS } from './rig.js';
import { resourceCache } from './resourceCache.js';
import { getFaceTexture } from '../catalog/faces.js';
import { buildHairMesh } from '../catalog/hair.js';
import { getShirtTexture, getPantsTexture, createClothingMaterial } from '../catalog/clothing.js';
import { buildAccessoryMesh } from '../catalog/accessories.js';
import { getAssetById, validateCharacterConfig } from '../catalog/assetCatalog.js';

function addClothBox(parent, mat, sx, sy, sz, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(resourceCache.getUnitBox(), mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function clearGroup(group) {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    resourceCache.disposeObject(child);
  }
}

/**
 * Core Procedural Roblox-Style Character Builder.
 * Supports incremental updates so changing one property (color, face, hair, clothing, body slider)
 * never rebuilds the entire character.
 */
export class ProceduralCharacter {
  constructor(config = {}, quality = 'MEDIUM') {
    this.quality = quality;
    this.config = validateCharacterConfig(config);
    this.rig = createHumanoidRig(this.config.colors, this.quality);
    this.root = this.rig.root;

    this._hairGroup = null;
    this._equippedAccMap = new Map(); // id -> { group, color }
    this._lastState = {
      hairStyle: null,
      hairColor: null,
      shirtKey: null,
      pantsKey: null,
      shoesKey: null,
    };

    this.applyFullConfig(this.config);
  }

  applyFullConfig(rawConfig) {
    this.config = validateCharacterConfig(rawConfig);
    this.updateBody(this.config.body);
    this.updateColors(this.config.colors);
    this.updateFace(this.config.face);
    this.updateHair(this.config.hair);
    this.updateClothing(this.config.clothing);
    this.updateAccessories(this.config.accessories);
  }

  updateBody(body) {
    this.config.body = { ...this.config.body, ...body };
    applyRigProportions(this.rig, this.config.body);
  }

  updateColors(colors) {
    this.config.colors = { ...this.config.colors, ...colors };
    const c = this.config.colors;
    this.rig.parts.head.material.color.set(c.head);
    this.rig.parts.neck.material.color.set(c.head);
    this.rig.parts.torso.material.color.set(c.torso);
    this.rig.parts.leftArm.material.color.set(c.leftArm);
    this.rig.parts.rightArm.material.color.set(c.rightArm);
    this.rig.parts.leftHand.material.color.set(c.leftHand);
    this.rig.parts.rightHand.material.color.set(c.rightHand);
    this.rig.parts.leftLeg.material.color.set(c.leftLeg);
    this.rig.parts.rightLeg.material.color.set(c.rightLeg);
    this.rig.parts.leftFoot.material.color.set(c.leftFoot);
    this.rig.parts.rightFoot.material.color.set(c.rightFoot);
  }

  updateFace(face) {
    this.config.face = { ...this.config.face, ...face };
    const f = this.config.face;
    const tex = getFaceTexture(f.eyes, f.eyeColor, f.mouth, f.mouthColor);
    const mat = this.rig.parts.face.material;
    mat.map = tex;
    mat.needsUpdate = true;
  }

  updateHair(hair) {
    this.config.hair = { ...this.config.hair, ...hair };
    const h = this.config.hair;
    const needsRebuild =
      this._lastState.hairStyle !== h.style ||
      this._lastState.hairColor !== h.color;

    if (needsRebuild) {
      clearGroup(this.rig.attachments.hair);
      this._hairGroup = buildHairMesh(h.style, h.color, this.quality);
      this.rig.attachments.hair.add(this._hairGroup);
      this._lastState.hairStyle = h.style;
      this._lastState.hairColor = h.color;
    }

    if (this._hairGroup) {
      this._hairGroup.scale.setScalar(h.scale ?? 1.0);
      this._hairGroup.position.set(0, h.offsetY ?? 0, h.offsetZ ?? 0);
      this._hairGroup.rotation.set(0, h.rotationY ?? 0, 0);
    }
  }

  updateClothing(clothing) {
    this.config.clothing = { ...this.config.clothing, ...clothing };
    const cl = this.config.clothing;

    // 1. Shirt / Upper body
    const shirtKey = `${cl.shirt}_${cl.shirtColor}_${cl.shirtAccent}_${this.quality}`;
    if (this._lastState.shirtKey !== shirtKey) {
      this._lastState.shirtKey = shirtKey;
      clearGroup(this.rig.clothSlots.torso);
      clearGroup(this.rig.clothSlots.leftArm);
      clearGroup(this.rig.clothSlots.rightArm);

      if (cl.shirt && cl.shirt !== 'shirt_none') {
        const tex = getShirtTexture(cl.shirt, cl.shirtColor, cl.shirtAccent);
        const torsoMat = createClothingMaterial(cl.shirtColor, tex, this.quality);
        const sleeveMat = createClothingMaterial(cl.shirtColor, null, this.quality);
        const accentMat = createClothingMaterial(cl.shirtAccent, null, this.quality);

        // Torso shell slightly larger than base torso
        addClothBox(
          this.rig.clothSlots.torso,
          torsoMat,
          BASE_DIMS.torsoW + 0.03,
          BASE_DIMS.torsoH + 0.02,
          BASE_DIMS.torsoD + 0.03,
          0, 0, 0
        );

        // Sleeves & extra 3D geometry by garment type
        const hasFullSleeves = ['shirt_pirate_ruffle', 'shirt_jacket_denim', 'shirt_hoodie', 'shirt_pirate_coat', 'shirt_armor_plate'].includes(cl.shirt);
        const hasShortSleeves = ['shirt_tshirt_classic', 'shirt_tshirt_pirate'].includes(cl.shirt);

        if (hasFullSleeves || hasShortSleeves) {
          const sH = hasFullSleeves ? BASE_DIMS.armH * 0.88 : BASE_DIMS.armH * 0.42;
          const sY = hasFullSleeves ? 0.03 : BASE_DIMS.armH * 0.25;
          for (const slot of [this.rig.clothSlots.leftArm, this.rig.clothSlots.rightArm]) {
            addClothBox(slot, sleeveMat, BASE_DIMS.armW + 0.03, sH, BASE_DIMS.armD + 0.03, 0, sY, 0);
            if (cl.shirt === 'shirt_pirate_coat' || cl.shirt === 'shirt_armor_plate') {
              // Wrist cuff / pauldron
              addClothBox(slot, accentMat, BASE_DIMS.armW + 0.06, 0.08, BASE_DIMS.armD + 0.06, 0, -BASE_DIMS.armH * 0.36, 0);
            }
          }
        }

        if (cl.shirt === 'shirt_pirate_coat') {
          // Coat collar + shoulder capelet + coat tails
          addClothBox(this.rig.clothSlots.torso, accentMat, BASE_DIMS.torsoW + 0.14, 0.1, BASE_DIMS.torsoD + 0.08, 0, BASE_DIMS.torsoH * 0.46, -0.02);
          addClothBox(this.rig.clothSlots.torso, sleeveMat, BASE_DIMS.torsoW + 0.05, 0.38, 0.06, 0, -BASE_DIMS.torsoH * 0.56, -BASE_DIMS.torsoD * 0.48, 0.14, 0, 0);
        } else if (cl.shirt === 'shirt_hoodie') {
          // Resting hood on upper back
          addClothBox(this.rig.clothSlots.torso, sleeveMat, 0.46, 0.18, 0.22, 0, BASE_DIMS.torsoH * 0.42, -BASE_DIMS.torsoD * 0.55, -0.2, 0, 0);
        } else if (cl.shirt === 'shirt_armor_plate') {
          // Shoulder pauldrons + belt
          addClothBox(this.rig.clothSlots.leftArm, accentMat, BASE_DIMS.armW + 0.1, 0.14, BASE_DIMS.armD + 0.1, -0.02, BASE_DIMS.armH * 0.42, 0, 0, 0, 0.12);
          addClothBox(this.rig.clothSlots.rightArm, accentMat, BASE_DIMS.armW + 0.1, 0.14, BASE_DIMS.armD + 0.1, 0.02, BASE_DIMS.armH * 0.42, 0, 0, 0, -0.12);
          addClothBox(this.rig.clothSlots.torso, accentMat, BASE_DIMS.torsoW + 0.06, 0.1, BASE_DIMS.torsoD + 0.06, 0, -BASE_DIMS.torsoH * 0.42, 0);
        }
      }
    }

    // 2. Pants / Lower body
    const pantsKey = `${cl.pants}_${cl.pantsColor}_${cl.pantsAccent}_${this.quality}`;
    if (this._lastState.pantsKey !== pantsKey) {
      this._lastState.pantsKey = pantsKey;
      clearGroup(this.rig.clothSlots.leftLeg);
      clearGroup(this.rig.clothSlots.rightLeg);

      if (cl.pants && cl.pants !== 'pants_none') {
        const tex = getPantsTexture(cl.pants, cl.pantsColor, cl.pantsAccent);
        const legMat = createClothingMaterial(cl.pantsColor, tex, this.quality);
        const accentMat = createClothingMaterial(cl.pantsAccent, null, this.quality);
        const isShorts = cl.pants === 'pants_shorts';
        const legH = isShorts ? BASE_DIMS.legH * 0.55 : BASE_DIMS.legH * 0.96;
        const legY = isShorts ? BASE_DIMS.legH * 0.22 : 0.01;

        for (const slot of [this.rig.clothSlots.leftLeg, this.rig.clothSlots.rightLeg]) {
          addClothBox(slot, legMat, BASE_DIMS.legW + 0.03, legH, BASE_DIMS.legD + 0.03, 0, legY, 0);
          if (cl.pants === 'pants_armor') {
            addClothBox(slot, accentMat, BASE_DIMS.legW + 0.06, 0.12, BASE_DIMS.legD + 0.06, 0, 0.05, 0);
          }
        }
      }
    }

    // 3. Footwear
    const shoesKey = `${cl.shoes}_${cl.shoesColor}_${cl.shoesAccent}_${this.quality}`;
    if (this._lastState.shoesKey !== shoesKey) {
      this._lastState.shoesKey = shoesKey;
      clearGroup(this.rig.clothSlots.leftFoot);
      clearGroup(this.rig.clothSlots.rightFoot);

      if (cl.shoes && cl.shoes !== 'shoes_none') {
        const shoeMat = createClothingMaterial(cl.shoesColor, null, this.quality);
        const accentMat = createClothingMaterial(cl.shoesAccent, null, this.quality);

        for (const slot of [this.rig.clothSlots.leftFoot, this.rig.clothSlots.rightFoot]) {
          if (cl.shoes === 'shoes_sandals') {
            addClothBox(slot, shoeMat, BASE_DIMS.footW + 0.03, 0.06, BASE_DIMS.footD + 0.03, 0, -BASE_DIMS.footH * 0.3, 0);
            addClothBox(slot, accentMat, BASE_DIMS.footW + 0.04, 0.04, 0.1, 0, 0.02, 0.04);
          } else if (cl.shoes === 'shoes_sneakers') {
            addClothBox(slot, shoeMat, BASE_DIMS.footW + 0.04, BASE_DIMS.footH + 0.03, BASE_DIMS.footD + 0.04, 0, 0, 0);
            addClothBox(slot, accentMat, BASE_DIMS.footW + 0.05, 0.045, BASE_DIMS.footD + 0.05, 0, -BASE_DIMS.footH * 0.35, 0);
          } else {
            // Boots & Captain Boots
            addClothBox(slot, shoeMat, BASE_DIMS.footW + 0.04, BASE_DIMS.footH + 0.04, BASE_DIMS.footD + 0.04, 0, 0, 0);
            const shaftH = cl.shoes === 'shoes_captain_boots' ? 0.24 : 0.16;
            addClothBox(slot, shoeMat, BASE_DIMS.legW + 0.05, shaftH, BASE_DIMS.legD + 0.05, 0, BASE_DIMS.footH * 0.5 + shaftH * 0.5, -0.03);
            addClothBox(slot, accentMat, BASE_DIMS.legW + 0.07, 0.05, BASE_DIMS.legD + 0.07, 0, BASE_DIMS.footH * 0.5 + shaftH - 0.02, -0.03);
          }
        }
      }
    }
  }

  updateAccessories(accessories = []) {
    this.config.accessories = accessories;
    const nextMap = new Map();
    for (const entry of accessories) {
      const id = typeof entry === 'string' ? entry : entry.id;
      const item = getAssetById(id);
      if (item) {
        nextMap.set(id, { item, color: (typeof entry === 'object' ? entry.color : null) || item.defaultColor });
      }
    }

    // Remove unequipped or recolored accessories
    for (const [id, existing] of this._equippedAccMap.entries()) {
      const next = nextMap.get(id);
      if (!next || next.color !== existing.color) {
        if (existing.group.parent) existing.group.parent.remove(existing.group);
        resourceCache.disposeObject(existing.group);
        this._equippedAccMap.delete(id);
      }
    }

    // Add new accessories
    for (const [id, next] of nextMap.entries()) {
      if (this._equippedAccMap.has(id)) continue;
      const { item, color } = next;
      const attachNode = this.rig.attachments[item.attachment];
      if (!attachNode) continue;

      const meshGroup = buildAccessoryMesh(item, color, this.quality);
      meshGroup.position.set(...(item.positionOffset || [0, 0, 0]));
      meshGroup.rotation.set(...(item.rotationOffset || [0, 0, 0]));
      meshGroup.scale.set(...(item.scale || [1, 1, 1]));
      attachNode.add(meshGroup);
      this._equippedAccMap.set(id, { group: meshGroup, color });
    }
  }

  setQuality(quality) {
    if (this.quality === quality) return;
    this.quality = quality;
    const castShadow = quality !== 'LOW';
    this.root.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = castShadow;
      }
    });
  }

  dispose() {
    clearGroup(this.rig.attachments.hair);
    for (const existing of this._equippedAccMap.values()) {
      resourceCache.disposeObject(existing.group);
    }
    this._equippedAccMap.clear();
    resourceCache.disposeObject(this.root);
  }
}
