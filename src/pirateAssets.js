import * as THREE from 'three';
import { sharedLoader } from './avatarPreview.js';

const ISLAND_GLB_PATH = '/starter_pirates_island_blox_fruit.glb';
const CHEST_GLB_PATH = '/OpenWorld_Grand_Emerald_Continent_Kit/Modular_Pieces/11_Treasure_Chest.glb';
const JUNGLE_GLB_PATH = '/blox_fruits_jungle.glb';
const MARINE_FORT_GLB_PATH = '/marine-fort.glb';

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
  const [island, chest, jungle, marineFort] = await Promise.all([
    loadSingleGlb(ISLAND_GLB_PATH),
    loadSingleGlb(CHEST_GLB_PATH),
    loadSingleGlb(JUNGLE_GLB_PATH),
    loadSingleGlb(MARINE_FORT_GLB_PATH),
  ]);
  return { island, chest, jungle, marineFort };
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
