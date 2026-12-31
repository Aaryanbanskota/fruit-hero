import * as THREE from 'three';

/**
 * Shared GPU resource cache for procedural Roblox-style characters.
 * Reuses unit box geometries, textures, and materials to minimize draw calls
 * and prevent memory leaks across character edits and NPC instances.
 */
class ResourceCache {
  constructor() {
    this.geometries = new Map();
    this.textures = new Map();
    this.materials = new Map();
    this.glbCache = new Map();
  }

  getUnitBox() {
    return this.getGeometry('unit_box_1', () => new THREE.BoxGeometry(1, 1, 1));
  }

  getGeometry(key, factory) {
    if (this.geometries.has(key)) {
      return this.geometries.get(key);
    }
    const geo = factory();
    geo.userData.sharedResource = true;
    this.geometries.set(key, geo);
    return geo;
  }

  getTexture(key, factory) {
    if (this.textures.has(key)) {
      // Move to most-recently-used
      const existing = this.textures.get(key);
      this.textures.delete(key);
      this.textures.set(key, existing);
      return existing;
    }
    // Evict oldest textures if cache exceeds 32 entries to prevent memory bloat
    if (this.textures.size >= 32) {
      const oldestKey = this.textures.keys().next().value;
      const oldestTex = this.textures.get(oldestKey);
      this.textures.delete(oldestKey);
      oldestTex?.dispose();
    }
    const tex = factory();
    if (tex) {
      tex.userData.sharedResource = true;
      this.textures.set(key, tex);
    }
    return tex;
  }

  getMaterial(key, factory) {
    if (this.materials.has(key)) {
      return this.materials.get(key);
    }
    const mat = factory();
    mat.userData.sharedResource = true;
    this.materials.set(key, mat);
    return mat;
  }

  /**
   * Creates a clean, smooth Roblox-style material (Lambert on LOW, Standard on MED/HIGH).
   */
  createPartMaterial(colorHex, quality = 'MEDIUM', options = {}) {
    const color = new THREE.Color(colorHex || '#ffffff');
    if (quality === 'LOW') {
      return new THREE.MeshLambertMaterial({
        color,
        transparent: Boolean(options.transparent),
        opacity: options.opacity ?? 1,
        side: options.side ?? THREE.FrontSide,
      });
    }
    return new THREE.MeshStandardMaterial({
      color,
      roughness: options.roughness ?? 0.58,
      metalness: options.metalness ?? 0.05,
      transparent: Boolean(options.transparent),
      opacity: options.opacity ?? 1,
      side: options.side ?? THREE.FrontSide,
    });
  }

  disposeObject(root) {
    if (!root) return;
    root.traverse((obj) => {
      if (obj.geometry && !obj.geometry.userData?.sharedResource) {
        obj.geometry.dispose();
      }
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m) continue;
          if (m.map && !m.map.userData?.sharedResource) {
            m.map.dispose();
          }
          if (!m.userData?.sharedResource) {
            m.dispose();
          }
        }
      }
    });
  }

  clearAll() {
    for (const geo of this.geometries.values()) geo.dispose();
    for (const tex of this.textures.values()) tex.dispose();
    for (const mat of this.materials.values()) mat.dispose();
    this.geometries.clear();
    this.textures.clear();
    this.materials.clear();
  }
}

export const resourceCache = new ResourceCache();
