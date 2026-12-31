import { EYE_CATALOG, MOUTH_CATALOG } from './faces.js';
import { HAIR_CATALOG } from './hair.js';
import { SHIRT_CATALOG, PANTS_CATALOG, SHOES_CATALOG } from './clothing.js';
import { ACCESSORY_CATALOG } from './accessories.js';
import { ANIMATION_CATALOG } from './animations.js';
import { clampBodyProportions } from './bodyParts.js';

/**
 * Central expandable Asset Catalogue for the procedural character engine.
 * Supports procedural assets and future GLB items via unified metadata.
 */
export const ASSET_CATALOG = {
  eyes: EYE_CATALOG,
  mouths: MOUTH_CATALOG,
  hair: HAIR_CATALOG,
  shirts: SHIRT_CATALOG,
  pants: PANTS_CATALOG,
  shoes: SHOES_CATALOG,
  accessories: ACCESSORY_CATALOG,
  animations: ANIMATION_CATALOG,
};

const BY_ID = new Map();
for (const list of Object.values(ASSET_CATALOG)) {
  for (const item of list) {
    BY_ID.set(item.id, item);
  }
}

export function getAssetById(id) {
  return BY_ID.get(id) || null;
}

export function isValidAssetInCategory(categoryKey, id) {
  const list = ASSET_CATALOG[categoryKey];
  if (!list) return false;
  return list.some((item) => item.id === id);
}

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
export function normalizeHex(hex, fallback = '#FFFFFF') {
  if (typeof hex !== 'string') return fallback;
  const trimmed = hex.trim();
  return HEX_RE.test(trimmed) ? trimmed.toUpperCase() : fallback;
}

export function createDefaultCharacterConfig(id = 'char_default', name = 'Pirate Rookie') {
  return {
    characterId: id,
    name,
    body: clampBodyProportions({}),
    colors: {
      skinTone: '#F3C6A5',
      head: '#F3C6A5',
      torso: '#2563EB',
      leftArm: '#F3C6A5',
      rightArm: '#F3C6A5',
      leftHand: '#F3C6A5',
      rightHand: '#F3C6A5',
      leftLeg: '#1E293B',
      rightLeg: '#1E293B',
      leftFoot: '#451A03',
      rightFoot: '#451A03',
    },
    face: {
      eyes: 'eyes_anime',
      eyeColor: '#1D4ED8',
      mouth: 'mouth_smile',
      mouthColor: '#7F1D1D',
    },
    hair: {
      style: 'hair_spiky',
      color: '#1E293B',
      scale: 1.0,
      offsetY: 0,
      offsetZ: 0,
      rotationY: 0,
    },
    clothing: {
      shirt: 'shirt_pirate_coat',
      shirtColor: '#B91C1C',
      shirtAccent: '#FACC15',
      pants: 'pants_pirate',
      pantsColor: '#1E293B',
      pantsAccent: '#B45309',
      shoes: 'shoes_boots',
      shoesColor: '#451A03',
      shoesAccent: '#FACC15',
    },
    accessories: [
      { id: 'acc_straw_hat', color: '#FACC15' },
      { id: 'acc_gold_earring', color: '#FACC15' },
    ],
    updatedAt: Date.now(),
  };
}

/**
 * Validates and sanitizes a character configuration against the catalogue.
 * Prevents invalid IDs, broken proportions, or conflicting accessory slots.
 */
export function validateCharacterConfig(raw = {}, playerLevel = 999) {
  const def = createDefaultCharacterConfig(raw.characterId || 'char_custom', raw.name || 'Pirate Hero');

  const body = clampBodyProportions(raw.body || {});
  const rawColors = raw.colors || {};
  const skinTone = normalizeHex(rawColors.skinTone, def.colors.skinTone);

  const colors = {
    skinTone,
    head: normalizeHex(rawColors.head, skinTone),
    torso: normalizeHex(rawColors.torso, def.colors.torso),
    leftArm: normalizeHex(rawColors.leftArm, rawColors.arms || skinTone),
    rightArm: normalizeHex(rawColors.rightArm, rawColors.arms || skinTone),
    leftHand: normalizeHex(rawColors.leftHand, skinTone),
    rightHand: normalizeHex(rawColors.rightHand, skinTone),
    leftLeg: normalizeHex(rawColors.leftLeg, rawColors.legs || def.colors.leftLeg),
    rightLeg: normalizeHex(rawColors.rightLeg, rawColors.legs || def.colors.rightLeg),
    leftFoot: normalizeHex(rawColors.leftFoot, def.colors.leftFoot),
    rightFoot: normalizeHex(rawColors.rightFoot, def.colors.rightFoot),
  };

  const rawFace = raw.face || {};
  const face = {
    eyes: isValidAssetInCategory('eyes', rawFace.eyes) ? rawFace.eyes : def.face.eyes,
    eyeColor: normalizeHex(rawFace.eyeColor, def.face.eyeColor),
    mouth: isValidAssetInCategory('mouths', rawFace.mouth) ? rawFace.mouth : def.face.mouth,
    mouthColor: normalizeHex(rawFace.mouthColor, def.face.mouthColor),
  };

  const rawHair = raw.hair || {};
  const hair = {
    style: isValidAssetInCategory('hair', rawHair.style) ? rawHair.style : def.hair.style,
    color: normalizeHex(rawHair.color, def.hair.color),
    scale: Math.min(1.3, Math.max(0.8, Number(rawHair.scale) || 1.0)),
    offsetY: Math.min(0.15, Math.max(-0.15, Number(rawHair.offsetY) || 0)),
    offsetZ: Math.min(0.15, Math.max(-0.15, Number(rawHair.offsetZ) || 0)),
    rotationY: Math.min(0.55, Math.max(-0.55, Number(rawHair.rotationY) || 0)),
  };

  const rawCloth = raw.clothing || {};
  const clothing = {
    shirt: isValidAssetInCategory('shirts', rawCloth.shirt) ? rawCloth.shirt : def.clothing.shirt,
    shirtColor: normalizeHex(rawCloth.shirtColor, def.clothing.shirtColor),
    shirtAccent: normalizeHex(rawCloth.shirtAccent, def.clothing.shirtAccent),
    pants: isValidAssetInCategory('pants', rawCloth.pants) ? rawCloth.pants : def.clothing.pants,
    pantsColor: normalizeHex(rawCloth.pantsColor, def.clothing.pantsColor),
    pantsAccent: normalizeHex(rawCloth.pantsAccent, def.clothing.pantsAccent),
    shoes: isValidAssetInCategory('shoes', rawCloth.shoes) ? rawCloth.shoes : def.clothing.shoes,
    shoesColor: normalizeHex(rawCloth.shoesColor, def.clothing.shoesColor),
    shoesAccent: normalizeHex(rawCloth.shoesAccent, def.clothing.shoesAccent),
  };

  // Validate accessories & enforce slotGroup exclusivity
  const accessories = [];
  const usedSlots = new Set();
  const inputAcc = Array.isArray(raw.accessories) ? raw.accessories : def.accessories;
  for (const entry of inputAcc) {
    const id = typeof entry === 'string' ? entry : entry?.id;
    const item = getAssetById(id);
    if (!item || !isValidAssetInCategory('accessories', id)) continue;
    if ((item.unlockLevel || 0) > playerLevel) continue;
    if (item.slotGroup && usedSlots.has(item.slotGroup)) continue;
    if (item.slotGroup) usedSlots.add(item.slotGroup);
    accessories.push({
      id: item.id,
      color: normalizeHex(typeof entry === 'object' ? entry.color : null, item.defaultColor),
    });
  }

  return {
    characterId: String(raw.characterId || def.characterId).slice(0, 48),
    name: String(raw.name || def.name).trim().slice(0, 28) || 'Pirate Hero',
    body,
    colors,
    face,
    hair,
    clothing,
    accessories,
    updatedAt: raw.updatedAt || Date.now(),
  };
}
