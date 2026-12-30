import * as THREE from 'three';
import { sharedLoader } from './avatarPreview.js';

const KIT_BASE = '/OpenWorld_Grand_Emerald_Continent_Kit/Modular_Pieces';
const GLB_BASE = '/glb';

const ASSET_PATHS = {
  oak: `${KIT_BASE}/01_Stylized_Oak_Tree.glb`,
  cottage: `${KIT_BASE}/03_Village_Cottage.glb`,
  lighthouse: `${KIT_BASE}/05_Coastal_Lighthouse.glb`,
  ruins: `${KIT_BASE}/06_Ancient_Stone_Ruins.glb`,
  dock: `${KIT_BASE}/08_Harbor_Wooden_Dock.glb`,
  chest: `${KIT_BASE}/11_Treasure_Chest.glb`,
  barrel: `${GLB_BASE}/EA03_Prop_Container_Barrel_01d.glb`,
  apple: `${GLB_BASE}/EA03_Items_House_Apple_01b.glb`,
};

const assetCache = new Map();

function loadSingleGlb(path) {
  if (assetCache.has(path)) {
    return Promise.resolve(assetCache.get(path));
  }
  return new Promise((resolve) => {
    sharedLoader.load(
      path,
      (gltf) => {
        assetCache.set(path, gltf.scene);
        resolve(gltf.scene);
      },
      undefined,
      () => resolve(null)
    );
  });
}

export async function preloadPirateAssets() {
  const entries = Object.entries(ASSET_PATHS);
  const loaded = await Promise.all(entries.map(([, path]) => loadSingleGlb(path)));
  const map = {};
  entries.forEach(([key], idx) => {
    map[key] = loaded[idx];
  });
  return map;
}

/**
 * Clones a loaded GLB asset, normalizes its base to y=0, and scales it to targetHeight.
 */
export function instantiateProp(template, targetHeight, rotationY = 0) {
  if (!template) return null;
  const clone = template.clone(true);
  const box = new THREE.Box3().setFromObject(clone);
  const size = new THREE.Vector3();
  box.getSize(size);
  const scale = size.y > 0 ? targetHeight / size.y : 1;
  clone.scale.setScalar(scale);

  clone.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(clone);
  const center = new THREE.Vector3();
  scaledBox.getCenter(center);
  clone.position.set(-center.x, -scaledBox.min.y, -center.z);

  const wrapper = new THREE.Group();
  wrapper.add(clone);
  wrapper.rotation.y = rotationY;

  clone.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = false;
      obj.receiveShadow = false;
    }
  });
  return wrapper;
}
