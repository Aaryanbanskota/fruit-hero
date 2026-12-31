import * as THREE from 'three';
import { resourceCache } from '../engine/resourceCache.js';

export const EYE_CATALOG = [
  { id: 'eyes_anime', name: 'Anime Eyes', category: 'faces', assetType: 'procedural', defaultColor: '#1D4ED8', colorable: true, unlockLevel: 0, rarity: 'common' },
  { id: 'eyes_normal', name: 'Normal Eyes', category: 'faces', assetType: 'procedural', defaultColor: '#1E293B', colorable: true, unlockLevel: 0, rarity: 'common' },
  { id: 'eyes_happy', name: 'Happy Eyes', category: 'faces', assetType: 'procedural', defaultColor: '#1E293B', colorable: true, unlockLevel: 0, rarity: 'common' },
  { id: 'eyes_angry', name: 'Angry Eyes', category: 'faces', assetType: 'procedural', defaultColor: '#DC2626', colorable: true, unlockLevel: 0, rarity: 'common' },
  { id: 'eyes_serious', name: 'Serious Eyes', category: 'faces', assetType: 'procedural', defaultColor: '#0F172A', colorable: true, unlockLevel: 0, rarity: 'common' },
  { id: 'eyes_closed', name: 'Closed Eyes', category: 'faces', assetType: 'procedural', defaultColor: '#1E293B', colorable: true, unlockLevel: 0, rarity: 'common' },
  { id: 'eyes_sunglasses', name: 'Sunglasses', category: 'faces', assetType: 'procedural', defaultColor: '#0F172A', colorable: true, unlockLevel: 0, rarity: 'uncommon' },
];

export const MOUTH_CATALOG = [
  { id: 'mouth_smile', name: 'Smile', category: 'faces', assetType: 'procedural', defaultColor: '#7F1D1D', colorable: true, unlockLevel: 0, rarity: 'common' },
  { id: 'mouth_normal', name: 'Normal Mouth', category: 'faces', assetType: 'procedural', defaultColor: '#1E293B', colorable: true, unlockLevel: 0, rarity: 'common' },
  { id: 'mouth_angry', name: 'Angry Mouth', category: 'faces', assetType: 'procedural', defaultColor: '#7F1D1D', colorable: true, unlockLevel: 0, rarity: 'common' },
  { id: 'mouth_open', name: 'Open Mouth', category: 'faces', assetType: 'procedural', defaultColor: '#991B1B', colorable: true, unlockLevel: 0, rarity: 'common' },
  { id: 'mouth_serious', name: 'Serious Expression', category: 'faces', assetType: 'procedural', defaultColor: '#1E293B', colorable: true, unlockLevel: 0, rarity: 'common' },
];

function drawEyePair(ctx, eyeId, eyeColor) {
  const lx = 78;
  const rx = 178;
  const ey = 104;

  if (eyeId === 'eyes_sunglasses') {
    ctx.fillStyle = '#111827';
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 5;
    // Left lens
    ctx.beginPath();
    ctx.roundRect(38, 76, 76, 46, 10);
    ctx.fill();
    ctx.stroke();
    // Right lens
    ctx.beginPath();
    ctx.roundRect(142, 76, 76, 46, 10);
    ctx.fill();
    ctx.stroke();
    // Bridge
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(114, 92, 28, 7);
    // Glare
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath();
    ctx.moveTo(48, 82);
    ctx.lineTo(72, 82);
    ctx.lineTo(56, 114);
    ctx.lineTo(44, 114);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(152, 82);
    ctx.lineTo(176, 82);
    ctx.lineTo(160, 114);
    ctx.lineTo(148, 114);
    ctx.closePath();
    ctx.fill();
    return;
  }

  if (eyeId === 'eyes_closed') {
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    for (const cx of [lx, rx]) {
      ctx.beginPath();
      ctx.arc(cx, ey + 2, 22, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
    return;
  }

  if (eyeId === 'eyes_happy') {
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    for (const cx of [lx, rx]) {
      ctx.beginPath();
      ctx.arc(cx, ey + 14, 22, 1.15 * Math.PI, 1.85 * Math.PI);
      ctx.stroke();
    }
    // Rosy cheeks
    ctx.fillStyle = 'rgba(244, 63, 94, 0.35)';
    ctx.beginPath();
    ctx.ellipse(50, 134, 16, 9, 0, 0, Math.PI * 2);
    ctx.ellipse(206, 134, 16, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (eyeId === 'eyes_normal') {
    for (const cx of [lx, rx]) {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(cx, ey, 18, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = eyeColor;
      ctx.beginPath();
      ctx.ellipse(cx, ey + 1, 11, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0B0F19';
      ctx.beginPath();
      ctx.arc(cx, ey + 2, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(cx - 5, ey - 6, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  // Anime, Angry, Serious share expressive anime sclera + iris
  for (let i = 0; i < 2; i++) {
    const cx = i === 0 ? lx : rx;
    const sign = i === 0 ? 1 : -1;
    const h = eyeId === 'eyes_serious' ? 20 : 28;

    // Sclera
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(cx - 22, ey - h / 2, 44, h, 10);
    ctx.fill();

    // Iris
    ctx.fillStyle = eyeColor;
    ctx.beginPath();
    ctx.ellipse(cx, ey + 1, 14, h * 0.44, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pupil
    ctx.fillStyle = '#090D16';
    ctx.beginPath();
    ctx.ellipse(cx, ey + 2, 7.5, h * 0.25, 0, 0, Math.PI * 2);
    ctx.fill();

    // Anime shine
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx - 6, ey - 6, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + 6, ey + 6, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Upper lash / brow
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (eyeId === 'eyes_angry') {
      ctx.moveTo(cx - 24 * sign, ey - 24);
      ctx.lineTo(cx + 22 * sign, ey - 10);
    } else if (eyeId === 'eyes_serious') {
      ctx.moveTo(cx - 24, ey - 12);
      ctx.lineTo(cx + 24, ey - 12);
    } else {
      ctx.moveTo(cx - 23, ey - 15);
      ctx.quadraticCurveTo(cx, ey - 22, cx + 23, ey - 15);
    }
    ctx.stroke();
  }
}

function drawMouth(ctx, mouthId, mouthColor) {
  const mx = 128;
  const my = 176;
  ctx.strokeStyle = '#111827';
  ctx.fillStyle = mouthColor;
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (mouthId) {
    case 'mouth_smile': {
      ctx.beginPath();
      ctx.arc(mx, my - 8, 24, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
      break;
    }
    case 'mouth_open': {
      ctx.beginPath();
      ctx.arc(mx, my - 4, 22, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Tongue
      ctx.fillStyle = '#FB7185';
      ctx.beginPath();
      ctx.ellipse(mx, my + 8, 12, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'mouth_angry': {
      ctx.beginPath();
      ctx.moveTo(mx - 22, my + 8);
      ctx.quadraticCurveTo(mx, my - 10, mx + 22, my + 8);
      ctx.stroke();
      break;
    }
    case 'mouth_serious': {
      ctx.beginPath();
      ctx.moveTo(mx - 20, my + 2);
      ctx.lineTo(mx + 20, my + 2);
      ctx.stroke();
      break;
    }
    case 'mouth_normal':
    default: {
      ctx.beginPath();
      ctx.moveTo(mx - 16, my);
      ctx.quadraticCurveTo(mx, my + 8, mx + 16, my);
      ctx.stroke();
      break;
    }
  }
}

/**
 * Generates or retrieves a cached 256x256 CanvasTexture for the character's face.
 */
export function getFaceTexture(eyeId = 'eyes_anime', eyeColor = '#1D4ED8', mouthId = 'mouth_smile', mouthColor = '#7F1D1D') {
  const key = `face_${eyeId}_${eyeColor}_${mouthId}_${mouthColor}`;
  return resourceCache.getTexture(key, () => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    drawEyePair(ctx, eyeId, eyeColor);
    drawMouth(ctx, mouthId, mouthColor);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  });
}
