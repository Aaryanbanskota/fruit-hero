import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { ProceduralCharacter } from './character/engine/proceduralCharacter.js';
import { CharacterAnimationController } from './character/engine/animationController.js';
import { detectRecommendedQuality } from './character/engine/qualityManager.js';

const MODEL_URL = '/karma-thapa-small.glb';
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('/draco/gltf/');

export const sharedLoader = new GLTFLoader();
sharedLoader.setDRACOLoader(dracoLoader);

let cachedCharacterGltf = null;

/**
 * Loads karma-thapa-small.glb once, caches it, and clones a normalized instance
 * with SkeletonUtils so player + NPCs share zero bone/material state.
 */
export function loadCharacterModel(avatarConfig = {}) {
  const buildInstance = (gltf) => {
    const root = SkeletonUtils.clone(gltf.scene);
    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    box.getSize(size);

    const targetHeight = 2.2 * (avatarConfig.scale || 1);
    const scaleFactor = size.y > 0 ? targetHeight / size.y : 1;
    root.scale.setScalar(scaleFactor);

    root.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(root);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);
    root.position.x -= center.x;
    root.position.z -= center.z;
    root.position.y -= scaledBox.min.y;

    root.traverse((obj) => {
      if (obj.isMesh) {
        if (obj.material) {
          obj.material = Array.isArray(obj.material)
            ? obj.material.map((m) => m.clone())
            : obj.material.clone();
        }
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    applyAvatarStyle(root, avatarConfig);

    return {
      model: root,
      animations: gltf.animations || [],
    };
  };

  if (cachedCharacterGltf) {
    return Promise.resolve(buildInstance(cachedCharacterGltf));
  }

  return new Promise((resolve, reject) => {
    sharedLoader.load(
      MODEL_URL,
      (gltf) => {
        cachedCharacterGltf = gltf;
        resolve(buildInstance(gltf));
      },
      undefined,
      (err) => reject(err)
    );
  });
}

/**
 * Applies a subtle color tint to cloned materials on the character model.
 */
export function applyAvatarStyle(root, avatarConfig = {}) {
  if (!root) return;
  const tintColor = avatarConfig.tint ? new THREE.Color(avatarConfig.tint) : null;

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    materials.forEach((mat) => {
      if (!mat.userData.baseColor && mat.color) {
        mat.userData.baseColor = mat.color.clone();
      }
      if (mat.color && mat.userData.baseColor) {
        if (tintColor) {
          mat.color.copy(mat.userData.baseColor).lerp(tintColor, 0.28);
        } else {
          mat.color.copy(mat.userData.baseColor);
        }
      }
    });
  });
}

/**
 * Renders the interactive 3D character preview on the Landing Page.
 */
export class AvatarPreviewStage {
  constructor(container, initialAvatar) {
    this.container = container;
    this.avatar = initialAvatar;
    this.disposed = false;
    this.isVisible = true;
    this.characterGroup = new THREE.Group();
    this.characterModel = null;
    this.mixer = null;
    this.clock = new THREE.Clock();
    this.animFrameId = null;

    this._initScene();
    this._loadModel();
  }

  _initScene() {
    const width = this.container.clientWidth || 600;
    const height = this.container.clientHeight || 500;

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 50);
    this.camera.position.set(1.35, 1.35, 3.6);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.container.appendChild(this.renderer.domElement);

    // Studio lighting matching the dark reference backdrop
    const ambient = new THREE.AmbientLight(0xffffff, 1.15);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfff5e6, 2.1);
    keyLight.position.set(3, 5, 4);
    keyLight.castShadow = true;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x88b4ff, 0.9);
    rimLight.position.set(-3, 3, -3);
    this.scene.add(rimLight);

    // Circular ground shadow disc matching the reference image
    const discGeo = new THREE.CircleGeometry(1.05, 48);
    const discMat = new THREE.MeshBasicMaterial({
      color: 0x555555,
      transparent: true,
      opacity: 0.45,
    });
    const disc = new THREE.Mesh(discGeo, discMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.005;
    this.scene.add(disc);

    this.scene.add(this.characterGroup);

    // Slight angled pose matching reference image
    this.characterGroup.rotation.y = -0.45;

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enablePan = false;
    this.controls.enableZoom = false;
    this.controls.target.set(0, 1.05, 0);
    this.controls.minPolarAngle = Math.PI * 0.32;
    this.controls.maxPolarAngle = Math.PI * 0.56;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.update();

    this._onResize = () => {
      if (this.disposed) return;
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      if (!w || !h) return;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };
    window.addEventListener('resize', this._onResize);

    this._animate();
  }

  async _loadModel() {
    if (this.avatar && this.avatar.body && this.avatar.colors) {
      this.proceduralCharacter = new ProceduralCharacter(this.avatar, detectRecommendedQuality());
      this.characterModel = this.proceduralCharacter.root;
      this.characterGroup.add(this.characterModel);
      this.procAnim = new CharacterAnimationController(this.proceduralCharacter.rig);
      this.procAnim.setState('idle');
      return;
    }

    try {
      const { model, animations } = await loadCharacterModel(this.avatar);
      if (this.disposed) return;

      this.characterModel = model;
      this.characterGroup.add(model);

      if (animations.length > 0) {
        this.mixer = new THREE.AnimationMixer(model);
        const action = this.mixer.clipAction(animations[0]);
        action.play();
      }
    } catch (err) {
      console.error('Failed to load karma-thapa-small.glb:', err);
    }
  }

  setAvatar(avatarConfig) {
    this.avatar = avatarConfig;
    if (this.proceduralCharacter && avatarConfig?.body && avatarConfig?.colors) {
      this.proceduralCharacter.applyFullConfig(avatarConfig);
      return;
    }
    if (this.characterModel) {
      applyAvatarStyle(this.characterModel, avatarConfig);
    }
  }

  setVisible(visible) {
    this.isVisible = Boolean(visible);
    this.renderer.domElement.style.display = visible ? 'block' : 'none';
    if (visible && !this.animFrameId && !this.disposed) {
      this.clock.getDelta();
      this._animate();
    } else if (!visible && this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
  }

  _animate() {
    if (this.disposed || this.isVisible === false) {
      this.animFrameId = null;
      return;
    }
    this.animFrameId = requestAnimationFrame(() => this._animate());

    const delta = this.clock.getDelta();
    const elapsed = this.clock.elapsedTime;

    if (this.mixer) {
      this.mixer.update(delta);
    }
    if (this.procAnim) {
      this.procAnim.update(delta);
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.animFrameId);
    window.removeEventListener('resize', this._onResize);
    this.proceduralCharacter?.dispose();
    this.controls.dispose();
    this.renderer.forceContextLoss?.();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
