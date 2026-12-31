import * as THREE from 'three';
import { resourceCache } from '../engine/resourceCache.js';

export const SHIRT_CATALOG = [
  { id: 'shirt_pirate_coat', name: 'Pirate Captain Coat', category: 'clothing', slot: 'shirt', assetType: 'procedural', defaultColor: '#B91C1C', accentColor: '#FACC15', colorable: true, unlockLevel: 0, rarity: 'rare' },
  { id: 'shirt_tshirt_classic', name: 'Classic T-Shirt', category: 'clothing', slot: 'shirt', assetType: 'procedural', defaultColor: '#2563EB', accentColor: '#FFFFFF', colorable: true, unlockLevel: 0, rarity: 'common' },
  { id: 'shirt_tshirt_pirate', name: 'Striped Pirate Tee', category: 'clothing', slot: 'shirt', assetType: 'procedural', defaultColor: '#DC2626', accentColor: '#F8FAFC', colorable: true, unlockLevel: 0, rarity: 'common' },
  { id: 'shirt_pirate_ruffle', name: 'Buccaneer Shirt', category: 'clothing', slot: 'shirt', assetType: 'procedural', defaultColor: '#F8FAFC', accentColor: '#92400E', colorable: true, unlockLevel: 0, rarity: 'uncommon' },
  { id: 'shirt_jacket_denim', name: 'Explorer Jacket', category: 'clothing', slot: 'shirt', assetType: 'procedural', defaultColor: '#1D4ED8', accentColor: '#F59E0B', colorable: true, unlockLevel: 0, rarity: 'uncommon' },
  { id: 'shirt_hoodie', name: 'Adventure Hoodie', category: 'clothing', slot: 'shirt', assetType: 'procedural', defaultColor: '#7C3AED', accentColor: '#E2E8F0', colorable: true, unlockLevel: 0, rarity: 'common' },
  { id: 'shirt_armor_plate', name: 'Marine Armor', category: 'clothing', slot: 'shirt', assetType: 'procedural', defaultColor: '#CBD5E1', accentColor: '#0284C7', colorable: true, unlockLevel: 0, rarity: 'epic' },
  { id: 'shirt_sleeveless', name: 'Fighter Tank', category: 'clothing', slot: 'shirt', assetType: 'procedural', defaultColor: '#EA580C', accentColor: '#1E293B', colorable: true, unlockLevel: 0, rarity: 'common' },
  { id: 'shirt_none', name: 'No Shirt', category: 'clothing', slot: 'shirt', assetType: 'procedural', defaultColor: '#FFFFFF', accentColor: '#FFFFFF', colorable: false, unlockLevel: 0, rarity: 'common' },
];

export const PANTS_CATALOG = [
  { id: 'pants_normal', name: 'Normal Pants', category: 'clothing', slot: 'pants', assetType: 'procedural', defaultColor: '#1E293B', accentColor: '#475569', colorable: true, unlockLevel: 0, rarity: 'common' },
  { id: 'pants_shorts', name: 'Island Shorts', category: 'clothing', slot: 'pants', assetType: 'procedural', defaultColor: '#0284C7', accentColor: '#FACC15', colorable: true, unlockLevel: 0, rarity: 'common' },
  { id: 'pants_pirate', name: 'Pirate Trousers', category: 'clothing', slot: 'pants', assetType: 'procedural', defaultColor: '#3F2E21', accentColor: '#B45309', colorable: true, unlockLevel: 0, rarity: 'uncommon' },
  { id: 'pants_armor', name: 'Armor Greaves', category: 'clothing', slot: 'pants', assetType: 'procedural', defaultColor: '#94A3B8', accentColor: '#0369A1', colorable: true, unlockLevel: 0, rarity: 'epic' },
  { id: 'pants_none', name: 'No Pants', category: 'clothing', slot: 'pants', assetType: 'procedural', defaultColor: '#FFFFFF', accentColor: '#FFFFFF', colorable: false, unlockLevel: 0, rarity: 'common' },
];

export const SHOES_CATALOG = [
  { id: 'shoes_boots', name: 'Pirate Boots', category: 'clothing', slot: 'shoes', assetType: 'procedural', defaultColor: '#451A03', accentColor: '#FACC15', colorable: true, unlockLevel: 0, rarity: 'common' },
  { id: 'shoes_sneakers', name: 'Adventure Shoes', category: 'clothing', slot: 'shoes', assetType: 'procedural', defaultColor: '#EF4444', accentColor: '#FFFFFF', colorable: true, unlockLevel: 0, rarity: 'common' },
  { id: 'shoes_sandals', name: 'Straw Sandals', category: 'clothing', slot: 'shoes', assetType: 'procedural', defaultColor: '#D97706', accentColor: '#78350F', colorable: true, unlockLevel: 0, rarity: 'common' },
  { id: 'shoes_captain_boots', name: 'Admiral Boots', category: 'clothing', slot: 'shoes', assetType: 'procedural', defaultColor: '#0F172A', accentColor: '#FACC15', colorable: true, unlockLevel: 0, rarity: 'rare' },
  { id: 'shoes_none', name: 'Barefoot', category: 'clothing', slot: 'shoes', assetType: 'procedural', defaultColor: '#FFFFFF', accentColor: '#FFFFFF', colorable: false, unlockLevel: 0, rarity: 'common' },
];

/**
 * Generates a crisp procedural CanvasTexture for torso clothing so shirts are not flat colors.
 */
export function getShirtTexture(shirtId, primaryColor, accentColor) {
  const key = `tex_shirt_${shirtId}_${primaryColor}_${accentColor}`;
  return resourceCache.getTexture(key, () => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = primaryColor;
    ctx.fillRect(0, 0, 128, 128);

    if (shirtId === 'shirt_tshirt_pirate') {
      ctx.fillStyle = accentColor;
      for (let y = 12; y < 128; y += 26) {
        ctx.fillRect(0, y, 128, 10);
      }
    } else if (shirtId === 'shirt_tshirt_classic') {
      // Crew neck collar & chest emblem
      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.arc(64, 14, 22, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.arc(64, 56, 18, 0, Math.PI * 2);
      ctx.fill();
    } else if (shirtId === 'shirt_pirate_ruffle') {
      // V-neck laces
      ctx.fillStyle = accentColor;
      ctx.fillRect(58, 10, 12, 46);
      ctx.fillStyle = '#E2E8F0';
      for (let y = 16; y < 52; y += 10) {
        ctx.fillRect(52, y, 24, 3);
      }
      // Sash at bottom
      ctx.fillStyle = accentColor;
      ctx.fillRect(0, 104, 128, 24);
    } else if (shirtId === 'shirt_jacket_denim') {
      // Open jacket lapels & inner tee
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(46, 0, 36, 128);
      ctx.fillStyle = accentColor;
      ctx.fillRect(42, 0, 5, 128);
      ctx.fillRect(81, 0, 5, 128);
      // Pockets
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.fillRect(14, 36, 22, 24);
      ctx.fillRect(92, 36, 22, 24);
    } else if (shirtId === 'shirt_hoodie') {
      // Kangaroo pocket + drawstrings
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.roundRect(26, 76, 76, 34, 8);
      ctx.fill();
      ctx.fillStyle = accentColor;
      ctx.fillRect(52, 6, 5, 36);
      ctx.fillRect(71, 6, 5, 36);
    } else if (shirtId === 'shirt_pirate_coat') {
      // Gold trim & brass buttons
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(48, 0, 32, 128);
      ctx.fillStyle = accentColor;
      ctx.fillRect(44, 0, 6, 128);
      ctx.fillRect(78, 0, 6, 128);
      for (let y = 20; y < 110; y += 22) {
        ctx.beginPath();
        ctx.arc(34, y, 5, 0, Math.PI * 2);
        ctx.arc(94, y, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (shirtId === 'shirt_armor_plate') {
      // Metallic chest plate lines
      ctx.fillStyle = accentColor;
      ctx.fillRect(0, 0, 128, 16);
      ctx.fillRect(56, 16, 16, 92);
      ctx.strokeStyle = 'rgba(15,23,42,0.45)';
      ctx.lineWidth = 4;
      ctx.strokeRect(10, 22, 42, 44);
      ctx.strokeRect(76, 22, 42, 44);
    } else if (shirtId === 'shirt_sleeveless') {
      ctx.fillStyle = accentColor;
      ctx.fillRect(0, 0, 128, 10);
      ctx.fillRect(14, 0, 12, 128);
      ctx.fillRect(102, 0, 12, 128);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  });
}

export function getPantsTexture(pantsId, primaryColor, accentColor) {
  const key = `tex_pants_${pantsId}_${primaryColor}_${accentColor}`;
  return resourceCache.getTexture(key, () => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = primaryColor;
    ctx.fillRect(0, 0, 64, 64);

    if (pantsId === 'pants_pirate') {
      ctx.fillStyle = accentColor;
      ctx.fillRect(0, 0, 64, 10);
      ctx.fillRect(0, 48, 64, 16);
    } else if (pantsId === 'pants_armor') {
      ctx.fillStyle = accentColor;
      ctx.fillRect(0, 24, 64, 10);
      ctx.strokeStyle = 'rgba(15,23,42,0.45)';
      ctx.lineWidth = 3;
      ctx.strokeRect(6, 6, 52, 52);
    } else if (pantsId === 'pants_normal') {
      ctx.fillStyle = accentColor;
      ctx.fillRect(0, 0, 64, 8);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(28, 12, 8, 52);
    } else if (pantsId === 'pants_shorts') {
      ctx.fillStyle = accentColor;
      ctx.fillRect(0, 44, 64, 8);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  });
}

/**
 * Helper to create a material with optional procedural texture.
 */
export function createClothingMaterial(colorHex, texture, quality = 'MEDIUM', options = {}) {
  const params = {
    color: texture ? 0xffffff : new THREE.Color(colorHex || '#ffffff'),
    map: texture || null,
    roughness: options.roughness ?? 0.6,
    metalness: options.metalness ?? 0.05,
  };
  if (quality === 'LOW') {
    return new THREE.MeshLambertMaterial({ color: params.color, map: params.map });
  }
  return new THREE.MeshStandardMaterial(params);
}
