/**
 * Body proportions, limits, skin tone palettes, and color presets.
 * Keeps blocky Roblox / Blox Fruits humanoid proportions consistent.
 */

export const BODY_PROPORTION_LIMITS = {
  overallScale: { label: 'Overall Size (Fair-Play)', min: 0.90, max: 1.12, step: 0.01, default: 1.0 },
  height: { label: 'Body Height', min: 0.90, max: 1.12, step: 0.01, default: 1.0 },
  headSize: { label: 'Head Size', min: 0.88, max: 1.22, step: 0.01, default: 1.05 },
  headWidth: { label: 'Head Width', min: 0.88, max: 1.18, step: 0.01, default: 1.0 },
  torsoWidth: { label: 'Torso Width', min: 0.85, max: 1.20, step: 0.01, default: 1.0 },
  armLength: { label: 'Arm Length', min: 0.88, max: 1.14, step: 0.01, default: 1.0 },
  armThickness: { label: 'Arm Thickness', min: 0.82, max: 1.20, step: 0.01, default: 1.0 },
  legLength: { label: 'Leg Length', min: 0.88, max: 1.14, step: 0.01, default: 1.0 },
  legThickness: { label: 'Leg Thickness', min: 0.82, max: 1.20, step: 0.01, default: 1.0 },
};

export const BODY_PRESETS = [
  {
    id: 'balanced',
    name: 'Classic Pirate',
    values: { overallScale: 1.0, height: 1.0, headSize: 1.05, headWidth: 1.0, torsoWidth: 1.0, armLength: 1.0, armThickness: 1.0, legLength: 1.0, legThickness: 1.0 },
  },
  {
    id: 'chibi',
    name: 'Chibi Hero',
    values: { overallScale: 0.94, height: 0.94, headSize: 1.20, headWidth: 1.10, torsoWidth: 0.95, armLength: 0.92, armThickness: 0.95, legLength: 0.90, legThickness: 0.95 },
  },
  {
    id: 'brawler',
    name: 'Heavy Brawler',
    values: { overallScale: 1.06, height: 1.04, headSize: 0.96, headWidth: 1.02, torsoWidth: 1.18, armLength: 1.04, armThickness: 1.18, legLength: 1.02, legThickness: 1.16 },
  },
  {
    id: 'agile',
    name: 'Swift Swordsman',
    values: { overallScale: 1.0, height: 1.08, headSize: 1.0, headWidth: 0.96, torsoWidth: 0.92, armLength: 1.06, armThickness: 0.88, legLength: 1.10, legThickness: 0.90 },
  },
];

export const SKIN_TONE_PALETTE = [
  { name: 'Warm Sand', hex: '#F3C6A5' },
  { name: 'Peach', hex: '#F7D3BA' },
  { name: 'Sunlit Tan', hex: '#D9A078' },
  { name: 'Golden Bronze', hex: '#C68642' },
  { name: 'Caramel', hex: '#A5694F' },
  { name: 'Deep Umber', hex: '#6F4E37' },
  { name: 'Espresso', hex: '#4B3222' },
  { name: 'Classic Yellow', hex: '#F5CD30' },
  { name: 'Pale Ivory', hex: '#FDE8D7' },
  { name: 'Oceanic Blue', hex: '#60A5FA' },
  { name: 'Emerald Oni', hex: '#4ADE80' },
  { name: 'Cyborg Steel', hex: '#94A3B8' },
];

export const VIBRANT_COLOR_PALETTE = [
  '#EF4444', '#F97316', '#FACC15', '#22C55E', '#14B8A6', '#3B82F6',
  '#6366F1', '#A855F7', '#EC4899', '#FFFFFF', '#94A3B8', '#1E293B',
  '#0F172A', '#7C2D12', '#B45309', '#1D4ED8',
];

export const COLORABLE_BODY_PARTS = [
  { key: 'head', label: 'Head' },
  { key: 'torso', label: 'Torso' },
  { key: 'leftArm', label: 'Left Arm' },
  { key: 'rightArm', label: 'Right Arm' },
  { key: 'leftHand', label: 'Left Hand' },
  { key: 'rightHand', label: 'Right Hand' },
  { key: 'leftLeg', label: 'Left Leg' },
  { key: 'rightLeg', label: 'Right Leg' },
  { key: 'leftFoot', label: 'Left Foot' },
  { key: 'rightFoot', label: 'Right Foot' },
];

export function clampBodyProportions(body = {}) {
  const result = {};
  for (const [key, spec] of Object.entries(BODY_PROPORTION_LIMITS)) {
    const raw = typeof body[key] === 'number' && !Number.isNaN(body[key]) ? body[key] : spec.default;
    result[key] = Math.round(Math.min(spec.max, Math.max(spec.min, raw)) * 100) / 100;
  }
  // Enforce fair-play combined height cap so players cannot gain hitbox advantages
  const combined = result.overallScale * result.height;
  if (combined < 0.88) {
    result.height = Math.ceil((0.88 / result.overallScale) * 100) / 100;
  } else if (combined > 1.15) {
    result.height = Math.floor((1.15 / result.overallScale) * 100) / 100;
  }
  return result;
}
