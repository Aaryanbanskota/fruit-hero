import {
  ASSET_CATALOG,
  createDefaultCharacterConfig,
  validateCharacterConfig,
} from '../catalog/assetCatalog.js';
import {
  BODY_PROPORTION_LIMITS,
  SKIN_TONE_PALETTE,
  VIBRANT_COLOR_PALETTE,
} from '../catalog/bodyParts.js';

const STORAGE_KEY_PRESETS = 'fruit_hero_character_presets_v1';
const STORAGE_KEY_ACTIVE = 'fruit_hero_active_character_v1';
const STORAGE_KEY_RECENT_COLORS = 'fruit_hero_recent_colors_v1';

const SUPABASE_URL = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_SUPABASE_URL : '';
const SUPABASE_ANON_KEY = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_SUPABASE_ANON_KEY : '';

function getPlayerSessionId() {
  const key = 'fruit_hero_player_uid_v1';
  let uid = localStorage.getItem(key);
  if (!uid) {
    uid = 'player_' + Math.random().toString(36).slice(2, 12);
    localStorage.setItem(key, uid);
  }
  return uid;
}

export function isSupabaseConfigured() {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

async function supabaseRequest(path, options = {}) {
  if (!isSupabaseConfigured()) return null;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    throw new Error(`Supabase error ${res.status}`);
  }
  return res.json();
}

export function loadLocalPresets() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PRESETS);
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map((c) => validateCharacterConfig(c));
    }
  } catch {
    // Ignore parse errors
  }
  const initial = [createDefaultCharacterConfig('character_001', 'Pirate Rookie')];
  saveLocalPresets(initial);
  return initial;
}

function saveLocalPresets(presets) {
  try {
    localStorage.setItem(STORAGE_KEY_PRESETS, JSON.stringify(presets));
  } catch {
    // Ignore quota errors
  }
}

export function getActiveCharacterId() {
  return localStorage.getItem(STORAGE_KEY_ACTIVE) || 'character_001';
}

export function setActiveCharacterId(characterId) {
  localStorage.setItem(STORAGE_KEY_ACTIVE, characterId);
}

export function getActiveCharacter() {
  const presets = loadLocalPresets();
  const activeId = getActiveCharacterId();
  return presets.find((p) => p.characterId === activeId) || presets[0];
}

export async function saveCharacterPreset(rawConfig) {
  const config = validateCharacterConfig({
    ...rawConfig,
    updatedAt: Date.now(),
  });

  const presets = loadLocalPresets();
  const idx = presets.findIndex((p) => p.characterId === config.characterId);
  if (idx >= 0) {
    presets[idx] = config;
  } else {
    presets.unshift(config);
  }
  saveLocalPresets(presets);
  setActiveCharacterId(config.characterId);

  if (isSupabaseConfigured()) {
    try {
      const playerId = getPlayerSessionId();
      await supabaseRequest('characters?on_conflict=character_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify({
          character_id: config.characterId,
          player_id: playerId,
          name: config.name,
          config,
          updated_at: new Date(config.updatedAt).toISOString(),
        }),
      });
    } catch (err) {
      console.warn('Supabase sync failed (saved locally):', err.message);
    }
  }

  return config;
}

export async function syncFromSupabase() {
  if (!isSupabaseConfigured()) return loadLocalPresets();
  try {
    const playerId = getPlayerSessionId();
    const rows = await supabaseRequest(
      `characters?player_id=eq.${encodeURIComponent(playerId)}&order=updated_at.desc`
    );
    if (Array.isArray(rows) && rows.length > 0) {
      const validated = rows.map((r) => validateCharacterConfig(r.config));
      saveLocalPresets(validated);
      return validated;
    }
  } catch (err) {
    console.warn('Supabase load skipped:', err.message);
  }
  return loadLocalPresets();
}

export async function deleteCharacterPreset(characterId) {
  let presets = loadLocalPresets().filter((p) => p.characterId !== characterId);
  if (presets.length === 0) {
    presets = [createDefaultCharacterConfig('character_001', 'Pirate Rookie')];
  }
  saveLocalPresets(presets);
  if (getActiveCharacterId() === characterId) {
    setActiveCharacterId(presets[0].characterId);
  }
  if (isSupabaseConfigured()) {
    try {
      await supabaseRequest(`characters?character_id=eq.${encodeURIComponent(characterId)}`, {
        method: 'DELETE',
      });
    } catch {
      // Ignore network errors
    }
  }
  return presets;
}

export function getRecentColors() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_RECENT_COLORS);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function pushRecentColor(hex) {
  if (!hex) return getRecentColors();
  const norm = hex.toUpperCase();
  const list = getRecentColors().filter((c) => c !== norm);
  list.unshift(norm);
  const trimmed = list.slice(0, 12);
  try {
    localStorage.setItem(STORAGE_KEY_RECENT_COLORS, JSON.stringify(trimmed));
  } catch {
    // Ignore
  }
  return trimmed;
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function randomizeCharacterConfig(characterId = 'character_001', name = 'Pirate Rookie') {
  const skin = pick(SKIN_TONE_PALETTE).hex;
  const shirt = pick(ASSET_CATALOG.shirts.filter((s) => s.id !== 'shirt_none'));
  const pants = pick(ASSET_CATALOG.pants.filter((p) => p.id !== 'pants_none'));
  const shoes = pick(ASSET_CATALOG.shoes.filter((s) => s.id !== 'shoes_none'));
  const hair = pick(ASSET_CATALOG.hair);
  const eyes = pick(ASSET_CATALOG.eyes);
  const mouth = pick(ASSET_CATALOG.mouths);

  const body = {};
  for (const [key, spec] of Object.entries(BODY_PROPORTION_LIMITS)) {
    const spread = (spec.max - spec.min) * 0.45;
    const mid = spec.default;
    const val = mid + (Math.random() * 2 - 1) * spread;
    body[key] = Math.round(Math.min(spec.max, Math.max(spec.min, val)) * 100) / 100;
  }

  // Pick 1-3 compatible accessories
  const accList = [];
  const usedSlots = new Set();
  const count = 1 + Math.floor(Math.random() * 3);
  const shuffled = [...ASSET_CATALOG.accessories].sort(() => Math.random() - 0.5);
  for (const item of shuffled) {
    if (accList.length >= count) break;
    if (item.slotGroup && usedSlots.has(item.slotGroup)) continue;
    if (item.slotGroup) usedSlots.add(item.slotGroup);
    accList.push({ id: item.id, color: item.defaultColor });
  }

  return validateCharacterConfig({
    characterId,
    name,
    body,
    colors: {
      skinTone: skin,
      head: skin,
      torso: pick(VIBRANT_COLOR_PALETTE),
      leftArm: skin,
      rightArm: skin,
      leftHand: skin,
      rightHand: skin,
      leftLeg: pick(VIBRANT_COLOR_PALETTE),
      rightLeg: pick(VIBRANT_COLOR_PALETTE),
      leftFoot: shoes.defaultColor,
      rightFoot: shoes.defaultColor,
    },
    face: {
      eyes: eyes.id,
      eyeColor: pick(VIBRANT_COLOR_PALETTE),
      mouth: mouth.id,
      mouthColor: mouth.defaultColor,
    },
    hair: {
      style: hair.id,
      color: pick(VIBRANT_COLOR_PALETTE),
      scale: 1.0,
      offsetY: 0,
      offsetZ: 0,
      rotationY: 0,
    },
    clothing: {
      shirt: shirt.id,
      shirtColor: pick(VIBRANT_COLOR_PALETTE),
      shirtAccent: pick(VIBRANT_COLOR_PALETTE),
      pants: pants.id,
      pantsColor: pick(VIBRANT_COLOR_PALETTE),
      pantsAccent: pick(VIBRANT_COLOR_PALETTE),
      shoes: shoes.id,
      shoesColor: shoes.defaultColor,
      shoesAccent: pick(VIBRANT_COLOR_PALETTE),
    },
    accessories: accList,
  });
}
