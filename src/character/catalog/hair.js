import * as THREE from 'three';
import { resourceCache } from '../engine/resourceCache.js';

export const HAIR_CATALOG = [
  { id: 'hair_spiky', name: 'Spiky Anime Hair', category: 'hair', assetType: 'procedural', defaultColor: '#1E293B', attachment: 'head', unlockLevel: 0, rarity: 'common' },
  { id: 'hair_short', name: 'Short Hair', category: 'hair', assetType: 'procedural', defaultColor: '#3B2F2F', attachment: 'head', unlockLevel: 0, rarity: 'common' },
  { id: 'hair_long', name: 'Long Hair', category: 'hair', assetType: 'procedural', defaultColor: '#7C2D12', attachment: 'head', unlockLevel: 0, rarity: 'common' },
  { id: 'hair_messy', name: 'Messy Hair', category: 'hair', assetType: 'procedural', defaultColor: '#0F172A', attachment: 'head', unlockLevel: 0, rarity: 'common' },
  { id: 'hair_curly', name: 'Curly Hair', category: 'hair', assetType: 'procedural', defaultColor: '#451A03', attachment: 'head', unlockLevel: 0, rarity: 'common' },
  { id: 'hair_ponytail', name: 'Ponytail', category: 'hair', assetType: 'procedural', defaultColor: '#1E1B4B', attachment: 'head', unlockLevel: 0, rarity: 'uncommon' },
  { id: 'hair_straight', name: 'Straight Hair', category: 'hair', assetType: 'procedural', defaultColor: '#18181B', attachment: 'head', unlockLevel: 0, rarity: 'common' },
  { id: 'hair_pirate', name: 'Pirate Hair', category: 'hair', assetType: 'procedural', defaultColor: '#7F1D1D', attachment: 'head', unlockLevel: 0, rarity: 'rare' },
  { id: 'hair_bald', name: 'Bald', category: 'hair', assetType: 'procedural', defaultColor: '#1E293B', attachment: 'head', unlockLevel: 0, rarity: 'common' },
];

function addBox(group, boxGeo, mat, sx, sy, sz, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(boxGeo, mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  group.add(m);
  return m;
}

/**
 * Builds a modular, box-based Roblox/anime hairstyle group sized around a 0.62x0.62x0.62 head.
 */
export function buildHairMesh(styleId, colorHex, quality = 'MEDIUM') {
  const group = new THREE.Group();
  group.name = `hair_${styleId}`;
  if (!styleId || styleId === 'hair_bald') {
    return group;
  }

  const boxGeo = resourceCache.getUnitBox();
  const mat = resourceCache.createPartMaterial(colorHex || '#1E293B', quality, { roughness: 0.65 });

  // Base skull cap shared by most styles
  const addCap = (extraH = 0.14) => {
    addBox(group, boxGeo, mat, 0.66, extraH, 0.66, 0, 0.28, 0);
    addBox(group, boxGeo, mat, 0.66, 0.34, 0.14, 0, 0.08, -0.28);
  };

  switch (styleId) {
    case 'hair_short': {
      addCap(0.15);
      addBox(group, boxGeo, mat, 0.68, 0.18, 0.16, 0, 0.24, 0.26);
      addBox(group, boxGeo, mat, 0.12, 0.22, 0.56, -0.31, 0.16, -0.02);
      addBox(group, boxGeo, mat, 0.12, 0.22, 0.56, 0.31, 0.16, -0.02);
      break;
    }

    case 'hair_spiky': {
      addCap(0.14);
      // Spikes radiating up and outward
      const spikes = [
        [0, 0.42, 0.05, 0.22, 0.26, 0.22, 0.2, 0, 0],
        [-0.22, 0.39, 0.12, 0.18, 0.25, 0.18, 0.3, 0, 0.45],
        [0.22, 0.39, 0.12, 0.18, 0.25, 0.18, 0.3, 0, -0.45],
        [-0.25, 0.35, -0.15, 0.18, 0.24, 0.2, -0.25, 0, 0.4],
        [0.25, 0.35, -0.15, 0.18, 0.24, 0.2, -0.25, 0, -0.4],
        [0, 0.36, -0.24, 0.24, 0.24, 0.2, -0.4, 0, 0],
        // Front anime bangs
        [-0.18, 0.22, 0.32, 0.13, 0.24, 0.12, -0.22, 0, 0.18],
        [0.02, 0.23, 0.33, 0.14, 0.26, 0.12, -0.25, 0, -0.05],
        [0.2, 0.22, 0.32, 0.13, 0.23, 0.12, -0.22, 0, -0.18],
      ];
      for (const s of spikes) {
        addBox(group, boxGeo, mat, s[3], s[4], s[5], s[0], s[1], s[2], s[6], s[7], s[8]);
      }
      break;
    }

    case 'hair_long': {
      addCap(0.15);
      // Long side locks and back drape
      addBox(group, boxGeo, mat, 0.68, 0.72, 0.16, 0, -0.14, -0.28);
      addBox(group, boxGeo, mat, 0.14, 0.65, 0.32, -0.32, -0.08, -0.05);
      addBox(group, boxGeo, mat, 0.14, 0.65, 0.32, 0.32, -0.08, -0.05);
      addBox(group, boxGeo, mat, 0.62, 0.12, 0.14, 0, 0.26, 0.28);
      break;
    }

    case 'hair_messy': {
      addCap(0.14);
      const tufts = [
        [-0.18, 0.38, 0.18, 0.22, 0.16, 0.22, 0.18, 0.2, 0.25],
        [0.16, 0.39, 0.1, 0.24, 0.17, 0.22, -0.12, -0.2, -0.22],
        [-0.26, 0.24, 0.2, 0.16, 0.2, 0.18, 0.15, 0, 0.35],
        [0.26, 0.24, 0.2, 0.16, 0.2, 0.18, 0.15, 0, -0.35],
        [0, 0.26, 0.33, 0.44, 0.14, 0.14, -0.2, 0, 0.08],
        [0, 0.36, -0.24, 0.32, 0.22, 0.2, -0.3, 0, 0],
      ];
      for (const t of tufts) {
        addBox(group, boxGeo, mat, t[3], t[4], t[5], t[0], t[1], t[2], t[6], t[7], t[8]);
      }
      break;
    }

    case 'hair_curly': {
      addCap(0.16);
      // Blocky curls around crown & sides
      const curls = [
        [-0.24, 0.34, 0.22], [0, 0.36, 0.24], [0.24, 0.34, 0.22],
        [-0.32, 0.22, 0.05], [0.32, 0.22, 0.05],
        [-0.32, 0.06, -0.12], [0.32, 0.06, -0.12],
        [-0.2, 0.36, -0.18], [0.2, 0.36, -0.18], [0, 0.38, -0.22],
        [-0.22, 0.12, -0.32], [0, 0.12, -0.34], [0.22, 0.12, -0.32],
      ];
      for (const [x, y, z] of curls) {
        addBox(group, boxGeo, mat, 0.22, 0.22, 0.22, x, y, z, 0.2, 0.3, 0.1);
      }
      break;
    }

    case 'hair_ponytail': {
      addCap(0.14);
      addBox(group, boxGeo, mat, 0.62, 0.12, 0.14, 0, 0.26, 0.27);
      // Hair tie band
      const bandMat = resourceCache.createPartMaterial('#EF4444', quality);
      addBox(group, boxGeo, bandMat, 0.16, 0.12, 0.12, 0, 0.18, -0.36);
      // Flowing tail
      addBox(group, boxGeo, mat, 0.22, 0.52, 0.2, 0, -0.05, -0.44, 0.22, 0, 0);
      addBox(group, boxGeo, mat, 0.16, 0.24, 0.16, 0, -0.32, -0.5, 0.12, 0, 0);
      break;
    }

    case 'hair_straight': {
      addCap(0.12);
      // Sleek straight bob/cut with clean bangs
      addBox(group, boxGeo, mat, 0.64, 0.14, 0.12, 0, 0.24, 0.29);
      addBox(group, boxGeo, mat, 0.12, 0.44, 0.42, -0.31, 0.04, -0.05);
      addBox(group, boxGeo, mat, 0.12, 0.44, 0.42, 0.31, 0.04, -0.05);
      addBox(group, boxGeo, mat, 0.66, 0.48, 0.14, 0, 0.02, -0.28);
      break;
    }

    case 'hair_pirate': {
      // Wild pirate locks + signature headband
      addCap(0.14);
      const bandMat = resourceCache.createPartMaterial('#DC2626', quality);
      addBox(group, boxGeo, bandMat, 0.68, 0.11, 0.68, 0, 0.2, 0);
      // Bandana tails at back
      addBox(group, boxGeo, bandMat, 0.1, 0.26, 0.06, -0.1, 0.12, -0.37, 0.3, 0, 0.2);
      addBox(group, boxGeo, bandMat, 0.1, 0.22, 0.06, 0.08, 0.13, -0.37, 0.25, 0, -0.2);
      // Wild dreads/locks
      addBox(group, boxGeo, mat, 0.14, 0.5, 0.16, -0.32, -0.04, 0.06, 0, 0, 0.08);
      addBox(group, boxGeo, mat, 0.14, 0.5, 0.16, 0.32, -0.04, 0.06, 0, 0, -0.08);
      addBox(group, boxGeo, mat, 0.66, 0.42, 0.16, 0, -0.04, -0.3);
      addBox(group, boxGeo, mat, 0.24, 0.16, 0.18, 0.12, 0.34, 0.2, 0.2, 0, -0.2);
      break;
    }
  }

  return group;
}
