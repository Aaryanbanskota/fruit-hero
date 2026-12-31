/**
 * Graphics Quality Presets & Device Capability Auto-Detection.
 */

export const QUALITY_PRESETS = {
  LOW: {
    id: 'LOW',
    label: 'Low (Battery / Integrated)',
    maxPixelRatio: 1.0,
    shadows: false,
    shadowMapSize: 512,
  },
  MEDIUM: {
    id: 'MEDIUM',
    label: 'Medium (Balanced)',
    maxPixelRatio: 1.5,
    shadows: true,
    shadowMapSize: 1024,
  },
  HIGH: {
    id: 'HIGH',
    label: 'High (Sharp)',
    maxPixelRatio: 2.0,
    shadows: true,
    shadowMapSize: 2048,
  },
};

export function detectRecommendedQuality() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'MEDIUM';
  }
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  if (cores <= 2 || mem <= 2 || (isMobile && mem <= 4)) {
    return 'LOW';
  }
  if (isMobile || cores <= 4 || mem <= 4) {
    return 'MEDIUM';
  }
  return 'HIGH';
}

export function applyQualityToRenderer(renderer, qualityId, keyLight = null) {
  const preset = QUALITY_PRESETS[qualityId] || QUALITY_PRESETS.MEDIUM;
  if (!renderer) return preset;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio));
  renderer.shadowMap.enabled = preset.shadows;

  if (keyLight && keyLight.shadow) {
    keyLight.castShadow = preset.shadows;
    if (keyLight.shadow.mapSize.width !== preset.shadowMapSize) {
      keyLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      if (keyLight.shadow.map) {
        keyLight.shadow.map.dispose();
        keyLight.shadow.map = null;
      }
    }
  }
  return preset;
}
