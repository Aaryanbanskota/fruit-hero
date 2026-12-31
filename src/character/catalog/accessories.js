import * as THREE from 'three';
import { resourceCache } from '../engine/resourceCache.js';

export const ACCESSORY_CATALOG = [
  // Hats / Caps / Crowns (slotGroup: 'headwear')
  {
    id: 'acc_straw_hat',
    name: 'Straw Pirate Hat',
    category: 'Hats',
    assetType: 'procedural',
    attachment: 'head',
    slotGroup: 'headwear',
    positionOffset: [0, 0.34, 0],
    rotationOffset: [-0.08, 0, 0],
    scale: [1, 1, 1],
    defaultColor: '#FACC15',
    colorable: true,
    unlockLevel: 0,
    rarity: 'rare',
  },
  {
    id: 'acc_pirate_bicorne',
    name: 'Captain Tricorne',
    category: 'Hats',
    assetType: 'procedural',
    attachment: 'head',
    slotGroup: 'headwear',
    positionOffset: [0, 0.36, 0],
    rotationOffset: [0, 0, 0],
    scale: [1, 1, 1],
    defaultColor: '#1E293B',
    colorable: true,
    unlockLevel: 0,
    rarity: 'epic',
  },
  {
    id: 'acc_captain_cap',
    name: 'Marine Cap',
    category: 'Caps',
    assetType: 'procedural',
    attachment: 'head',
    slotGroup: 'headwear',
    positionOffset: [0, 0.33, 0.02],
    rotationOffset: [-0.05, 0, 0],
    scale: [1, 1, 1],
    defaultColor: '#F8FAFC',
    colorable: true,
    unlockLevel: 0,
    rarity: 'common',
  },
  {
    id: 'acc_gold_crown',
    name: 'Sea King Crown',
    category: 'Crowns',
    assetType: 'procedural',
    attachment: 'head',
    slotGroup: 'headwear',
    positionOffset: [0, 0.35, 0],
    rotationOffset: [0, 0, 0],
    scale: [1, 1, 1],
    defaultColor: '#FBBF24',
    colorable: true,
    unlockLevel: 0,
    rarity: 'legendary',
  },

  // Horns (slotGroup: 'horns' - compatible with hats or standalone)
  {
    id: 'acc_oni_horns',
    name: 'Oni Horns',
    category: 'Horns',
    assetType: 'procedural',
    attachment: 'head',
    slotGroup: 'horns',
    positionOffset: [0, 0.28, 0.05],
    rotationOffset: [0, 0, 0],
    scale: [1, 1, 1],
    defaultColor: '#EF4444',
    colorable: true,
    unlockLevel: 0,
    rarity: 'rare',
  },

  // Glasses (slotGroup: 'eyewear')
  {
    id: 'acc_round_glasses',
    name: 'Navigator Glasses',
    category: 'Glasses',
    assetType: 'procedural',
    attachment: 'face',
    slotGroup: 'eyewear',
    positionOffset: [0, 0.04, 0.33],
    rotationOffset: [0, 0, 0],
    scale: [1, 1, 1],
    defaultColor: '#FACC15',
    colorable: true,
    unlockLevel: 0,
    rarity: 'common',
  },
  {
    id: 'acc_cool_shades',
    name: 'Admiral Shades',
    category: 'Glasses',
    assetType: 'procedural',
    attachment: 'face',
    slotGroup: 'eyewear',
    positionOffset: [0, 0.05, 0.33],
    rotationOffset: [0, 0, 0],
    scale: [1, 1, 1],
    defaultColor: '#111827',
    colorable: true,
    unlockLevel: 0,
    rarity: 'uncommon',
  },

  // Masks (slotGroup: 'faceMask')
  {
    id: 'acc_bandana_mask',
    name: 'Bandit Mask',
    category: 'Masks',
    assetType: 'procedural',
    attachment: 'face',
    slotGroup: 'faceMask',
    positionOffset: [0, -0.14, 0.01],
    rotationOffset: [0, 0, 0],
    scale: [1, 1, 1],
    defaultColor: '#1E293B',
    colorable: true,
    unlockLevel: 0,
    rarity: 'common',
  },
  {
    id: 'acc_oni_mask',
    name: 'Oni Half-Mask',
    category: 'Masks',
    assetType: 'procedural',
    attachment: 'face',
    slotGroup: 'faceMask',
    positionOffset: [0, -0.14, 0.02],
    rotationOffset: [0, 0, 0],
    scale: [1, 1, 1],
    defaultColor: '#DC2626',
    colorable: true,
    unlockLevel: 0,
    rarity: 'rare',
  },

  // Earrings (slotGroup: 'earwear')
  {
    id: 'acc_gold_earring',
    name: 'Gold Hoop Earring',
    category: 'Earrings',
    assetType: 'procedural',
    attachment: 'ears',
    slotGroup: 'earwear',
    positionOffset: [0, -0.04, 0],
    rotationOffset: [0, 0, 0],
    scale: [1, 1, 1],
    defaultColor: '#FACC15',
    colorable: true,
    unlockLevel: 0,
    rarity: 'common',
  },
  {
    id: 'acc_triple_earring',
    name: 'Triple Swordsman Earrings',
    category: 'Earrings',
    assetType: 'procedural',
    attachment: 'ears',
    slotGroup: 'earwear',
    positionOffset: [0, -0.04, 0],
    rotationOffset: [0, 0, 0],
    scale: [1, 1, 1],
    defaultColor: '#FBBF24',
    colorable: true,
    unlockLevel: 0,
    rarity: 'rare',
  },

  // Necklaces & Scarves (slotGroup: 'neckwear')
  {
    id: 'acc_red_scarf',
    name: 'Hero Scarf',
    category: 'Scarves',
    assetType: 'procedural',
    attachment: 'neck',
    slotGroup: 'neckwear',
    positionOffset: [0, 0, 0],
    rotationOffset: [0, 0, 0],
    scale: [1, 1, 1],
    defaultColor: '#EF4444',
    colorable: true,
    unlockLevel: 0,
    rarity: 'uncommon',
  },
  {
    id: 'acc_pirate_chain',
    name: 'Gold Pirate Chain',
    category: 'Necklaces',
    assetType: 'procedural',
    attachment: 'neck',
    slotGroup: 'neckwear',
    positionOffset: [0, -0.02, 0.04],
    rotationOffset: [0, 0, 0],
    scale: [1, 1, 1],
    defaultColor: '#FACC15',
    colorable: true,
    unlockLevel: 0,
    rarity: 'uncommon',
  },
  {
    id: 'acc_ruby_pendant',
    name: 'Ruby Pendant',
    category: 'Necklaces',
    assetType: 'procedural',
    attachment: 'neck',
    slotGroup: 'neckwear',
    positionOffset: [0, -0.03, 0.05],
    rotationOffset: [0, 0, 0],
    scale: [1, 1, 1],
    defaultColor: '#E11D48',
    colorable: true,
    unlockLevel: 0,
    rarity: 'rare',
  },

  // Backpacks & Wings (slotGroup: 'back')
  {
    id: 'acc_explorer_pack',
    name: 'Explorer Backpack',
    category: 'Backpacks',
    assetType: 'procedural',
    attachment: 'back',
    slotGroup: 'back',
    positionOffset: [0, 0.02, -0.24],
    rotationOffset: [0, 0, 0],
    scale: [1, 1, 1],
    defaultColor: '#92400E',
    colorable: true,
    unlockLevel: 0,
    rarity: 'common',
  },
  {
    id: 'acc_angel_wings',
    name: 'Sky Island Wings',
    category: 'Wings',
    assetType: 'procedural',
    attachment: 'back',
    slotGroup: 'back',
    positionOffset: [0, 0.1, -0.22],
    rotationOffset: [0, 0, 0],
    scale: [1, 1, 1],
    defaultColor: '#F8FAFC',
    colorable: true,
    unlockLevel: 0,
    rarity: 'epic',
  },
  {
    id: 'acc_dark_wings',
    name: 'Shadow Wings',
    category: 'Wings',
    assetType: 'procedural',
    attachment: 'back',
    slotGroup: 'back',
    positionOffset: [0, 0.1, -0.22],
    rotationOffset: [0, 0, 0],
    scale: [1, 1, 1],
    defaultColor: '#312E81',
    colorable: true,
    unlockLevel: 0,
    rarity: 'legendary',
  },

  // Swords & Weapons (slotGroup: 'weaponRight')
  {
    id: 'acc_cutlass',
    name: 'Pirate Cutlass',
    category: 'Swords',
    assetType: 'procedural',
    attachment: 'rightHand',
    slotGroup: 'weaponRight',
    positionOffset: [0, -0.06, 0.06],
    rotationOffset: [Math.PI / 2, 0, 0],
    scale: [1, 1, 1],
    defaultColor: '#E2E8F0',
    colorable: true,
    unlockLevel: 0,
    rarity: 'common',
  },
  {
    id: 'acc_katana',
    name: 'Blox Katana',
    category: 'Swords',
    assetType: 'procedural',
    attachment: 'rightHand',
    slotGroup: 'weaponRight',
    positionOffset: [0, -0.06, 0.06],
    rotationOffset: [Math.PI / 2, 0, 0],
    scale: [1, 1, 1],
    defaultColor: '#38BDF8',
    colorable: true,
    unlockLevel: 0,
    rarity: 'rare',
  },
  {
    id: 'acc_flintlock',
    name: 'Flintlock Pistol',
    category: 'Weapons',
    assetType: 'procedural',
    attachment: 'rightHand',
    slotGroup: 'weaponRight',
    positionOffset: [0, -0.05, 0.06],
    rotationOffset: [Math.PI / 2, 0, 0],
    scale: [1, 1, 1],
    defaultColor: '#78350F',
    colorable: true,
    unlockLevel: 0,
    rarity: 'uncommon',
  },
  {
    id: 'acc_trident',
    name: 'Sea Trident',
    category: 'Weapons',
    assetType: 'procedural',
    attachment: 'rightHand',
    slotGroup: 'weaponRight',
    positionOffset: [0, -0.06, 0.04],
    rotationOffset: [Math.PI / 2, 0, 0],
    scale: [1, 1, 1],
    defaultColor: '#FACC15',
    colorable: true,
    unlockLevel: 0,
    rarity: 'epic',
  },
];

function box(group, geo, mat, sx, sy, sz, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  group.add(m);
  return m;
}

export function buildAccessoryMesh(item, colorHex, quality = 'MEDIUM') {
  const group = new THREE.Group();
  group.name = `acc_${item.id}`;
  const geo = resourceCache.getUnitBox();
  const mainMat = resourceCache.createPartMaterial(colorHex || item.defaultColor, quality);
  const darkMat = resourceCache.createPartMaterial('#1E293B', quality);
  const goldMat = resourceCache.createPartMaterial('#FACC15', quality, { metalness: 0.4, roughness: 0.3 });
  const redMat = resourceCache.createPartMaterial('#DC2626', quality);

  switch (item.id) {
    case 'acc_straw_hat': {
      box(group, geo, mainMat, 1.12, 0.06, 1.12, 0, 0, 0);
      box(group, geo, mainMat, 0.68, 0.24, 0.68, 0, 0.14, 0);
      box(group, geo, redMat, 0.70, 0.08, 0.70, 0, 0.06, 0);
      break;
    }
    case 'acc_pirate_bicorne': {
      box(group, geo, mainMat, 1.05, 0.06, 0.85, 0, 0, 0);
      box(group, geo, mainMat, 0.82, 0.28, 0.56, 0, 0.14, 0);
      box(group, geo, goldMat, 0.86, 0.06, 0.58, 0, 0.26, 0);
      box(group, geo, goldMat, 0.16, 0.16, 0.06, 0, 0.14, 0.3);
      break;
    }
    case 'acc_captain_cap': {
      box(group, geo, mainMat, 0.68, 0.22, 0.68, 0, 0.08, 0);
      box(group, geo, darkMat, 0.62, 0.05, 0.28, 0, -0.02, 0.38);
      box(group, geo, goldMat, 0.16, 0.08, 0.05, 0, 0.1, 0.35);
      break;
    }
    case 'acc_gold_crown': {
      box(group, geo, mainMat, 0.58, 0.1, 0.58, 0, 0.02, 0);
      for (const [x, z] of [[-0.24, 0.24], [0, 0.25], [0.24, 0.24], [-0.24, -0.24], [0, -0.25], [0.24, -0.24]]) {
        box(group, geo, mainMat, 0.1, 0.14, 0.1, x, 0.14, z);
      }
      box(group, geo, redMat, 0.09, 0.09, 0.05, 0, 0.03, 0.3);
      break;
    }
    case 'acc_oni_horns': {
      box(group, geo, mainMat, 0.1, 0.26, 0.1, -0.22, 0.1, 0.06, 0.25, 0, 0.32);
      box(group, geo, mainMat, 0.1, 0.26, 0.1, 0.22, 0.1, 0.06, 0.25, 0, -0.32);
      break;
    }
    case 'acc_round_glasses': {
      box(group, geo, mainMat, 0.2, 0.16, 0.04, -0.15, 0, 0);
      box(group, geo, mainMat, 0.2, 0.16, 0.04, 0.15, 0, 0);
      box(group, geo, mainMat, 0.12, 0.04, 0.04, 0, 0.02, 0);
      const lensMat = resourceCache.createPartMaterial('#93C5FD', quality, { transparent: true, opacity: 0.45 });
      box(group, geo, lensMat, 0.15, 0.11, 0.05, -0.15, 0, 0.005);
      box(group, geo, lensMat, 0.15, 0.11, 0.05, 0.15, 0, 0.005);
      break;
    }
    case 'acc_cool_shades': {
      box(group, geo, mainMat, 0.24, 0.14, 0.05, -0.15, 0, 0);
      box(group, geo, mainMat, 0.24, 0.14, 0.05, 0.15, 0, 0);
      box(group, geo, mainMat, 0.1, 0.04, 0.05, 0, 0.03, 0);
      break;
    }
    case 'acc_bandana_mask': {
      box(group, geo, mainMat, 0.65, 0.24, 0.65, 0, 0, 0);
      break;
    }
    case 'acc_oni_mask': {
      box(group, geo, mainMat, 0.66, 0.26, 0.66, 0, 0, 0);
      const fangMat = resourceCache.createPartMaterial('#FFFFFF', quality);
      box(group, geo, fangMat, 0.07, 0.12, 0.06, -0.14, 0.02, 0.34);
      box(group, geo, fangMat, 0.07, 0.12, 0.06, 0.14, 0.02, 0.34);
      break;
    }
    case 'acc_gold_earring': {
      box(group, geo, mainMat, 0.05, 0.11, 0.09, -0.34, 0, 0);
      break;
    }
    case 'acc_triple_earring': {
      for (let i = 0; i < 3; i++) {
        box(group, geo, mainMat, 0.04, 0.11, 0.05, -0.34, -0.02, -0.06 + i * 0.06);
      }
      break;
    }
    case 'acc_red_scarf': {
      box(group, geo, mainMat, 0.66, 0.16, 0.48, 0, 0.02, 0);
      box(group, geo, mainMat, 0.18, 0.46, 0.08, 0.14, -0.22, -0.22, 0.2, 0, -0.12);
      break;
    }
    case 'acc_pirate_chain': {
      box(group, geo, mainMat, 0.56, 0.07, 0.42, 0, 0.01, 0);
      box(group, geo, mainMat, 0.18, 0.18, 0.06, 0, -0.14, 0.2);
      break;
    }
    case 'acc_ruby_pendant': {
      box(group, geo, goldMat, 0.54, 0.05, 0.4, 0, 0.02, 0);
      box(group, geo, mainMat, 0.14, 0.16, 0.07, 0, -0.12, 0.2);
      break;
    }
    case 'acc_explorer_pack': {
      box(group, geo, mainMat, 0.54, 0.62, 0.28, 0, 0, 0);
      box(group, geo, goldMat, 0.42, 0.18, 0.08, 0, -0.14, -0.16);
      box(group, geo, darkMat, 0.56, 0.12, 0.3, 0, 0.22, 0);
      break;
    }
    case 'acc_angel_wings':
    case 'acc_dark_wings': {
      for (const side of [-1, 1]) {
        box(group, geo, mainMat, 0.58, 0.22, 0.07, side * 0.38, 0.14, -0.05, 0, side * -0.28, side * 0.32);
        box(group, geo, mainMat, 0.48, 0.18, 0.06, side * 0.52, -0.04, -0.08, 0, side * -0.28, side * 0.1);
        box(group, geo, mainMat, 0.34, 0.14, 0.05, side * 0.44, -0.2, -0.06, 0, side * -0.28, side * -0.18);
      }
      break;
    }
    case 'acc_cutlass': {
      box(group, geo, darkMat, 0.08, 0.22, 0.08, 0, 0, 0);
      box(group, geo, goldMat, 0.22, 0.05, 0.12, 0, 0.12, 0);
      box(group, geo, mainMat, 0.06, 0.85, 0.14, 0, 0.56, 0);
      break;
    }
    case 'acc_katana': {
      box(group, geo, darkMat, 0.07, 0.26, 0.07, 0, 0, 0);
      box(group, geo, goldMat, 0.18, 0.04, 0.18, 0, 0.14, 0);
      box(group, geo, mainMat, 0.04, 0.98, 0.09, 0, 0.64, 0);
      break;
    }
    case 'acc_flintlock': {
      box(group, geo, mainMat, 0.08, 0.2, 0.12, 0, 0, 0, -0.25, 0, 0);
      box(group, geo, darkMat, 0.07, 0.09, 0.46, 0, 0.1, 0.16);
      box(group, geo, goldMat, 0.09, 0.1, 0.1, 0, 0.1, -0.02);
      break;
    }
    case 'acc_trident': {
      box(group, geo, darkMat, 0.07, 1.35, 0.07, 0, 0.45, 0);
      box(group, geo, mainMat, 0.36, 0.07, 0.07, 0, 1.12, 0);
      box(group, geo, mainMat, 0.06, 0.34, 0.06, 0, 1.28, 0);
      box(group, geo, mainMat, 0.06, 0.28, 0.06, -0.15, 1.25, 0);
      box(group, geo, mainMat, 0.06, 0.28, 0.06, 0.15, 1.25, 0);
      break;
    }
  }

  return group;
}
