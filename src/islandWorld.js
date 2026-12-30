import * as THREE from 'three';
import { loadCharacterModel } from './avatarPreview.js';
import { playCollectSound, playRespawnSound } from './sound.js';

const ISLAND_RADIUS = 40;
export const SPAWN_POINT = { x: 0, y: 0, z: 0 };

export class IslandWorld {
  constructor(container, minimapCanvas, options = {}) {
    this.container = container;
    this.minimapCanvas = minimapCanvas;
    this.minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
    this.avatar = options.avatar;
    this.role = options.role || 'thief';
    this.onStatsChange = options.onStatsChange || (() => {});
    this.onFruitCollect = options.onFruitCollect || (() => {});

    this.disposed = false;
    this.clock = new THREE.Clock();
    this.animFrameId = null;

    this.keys = new Set();
    this.isDragging = false;
    this.lastPointer = { x: 0, y: 0 };
    this.playerYaw = 0;
    this.cameraPitch = 0.36;
    this.cameraDist = 6.8;

    this.playerGroup = new THREE.Group();
    this.playerModel = null;
    this.bones = null;
    this.mixer = null;
    this.velocityY = 0;
    this.isGrounded = true;
    this.isDead = false;
    this.deathTimer = 0;

    this.health = 100;
    this.energy = 100;
    this.fruitsCollected = 0;
    this.level = 3000;
    this.xpPercent = 42;

    this.fruits = [];
    this.trees = [];

    this._initScene();
    this._buildIsland();
    this._spawnFruits(12);
    this._loadPlayer();
    this._bindEvents();
    this._animate();
  }

  _initScene() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x7cc6fe);
    this.scene.fog = new THREE.FogExp2(0x8fd3ff, 0.0085);

    this.camera = new THREE.PerspectiveCamera(58, w / h, 0.1, 260);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xdff4ff, 0x3b6e3c, 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff6d6, 1.8);
    sun.position.set(28, 45, 22);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 130;
    const d = 48;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    this.scene.add(sun);

    this.scene.add(this.playerGroup);
    this.playerGroup.position.set(SPAWN_POINT.x, SPAWN_POINT.y, SPAWN_POINT.z);
  }

  _buildIsland() {
    // Ocean plane
    const oceanGeo = new THREE.CircleGeometry(220, 64);
    const oceanMat = new THREE.MeshStandardMaterial({
      color: 0x0e7490,
      roughness: 0.25,
      metalness: 0.1,
    });
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -0.7;
    ocean.receiveShadow = true;
    this.scene.add(ocean);

    // Sandy beach ring
    const sandGeo = new THREE.CylinderGeometry(ISLAND_RADIUS, ISLAND_RADIUS + 2.5, 1.2, 48);
    const sandMat = new THREE.MeshStandardMaterial({ color: 0xe9d8a6, roughness: 0.9 });
    const sand = new THREE.Mesh(sandGeo, sandMat);
    sand.position.y = -0.55;
    sand.receiveShadow = true;
    this.scene.add(sand);

    // Grass island top
    const grassGeo = new THREE.CylinderGeometry(ISLAND_RADIUS - 4.5, ISLAND_RADIUS - 3.5, 0.5, 48);
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x4ea847, roughness: 0.88 });
    const grass = new THREE.Mesh(grassGeo, grassMat);
    grass.position.y = -0.15;
    grass.receiveShadow = true;
    this.scene.add(grass);

    // Central stone plaza
    const plazaGeo = new THREE.CylinderGeometry(7.5, 7.8, 0.15, 24);
    const plazaMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.85 });
    const plaza = new THREE.Mesh(plazaGeo, plazaMat);
    plaza.position.y = 0.08;
    plaza.receiveShadow = true;
    this.scene.add(plaza);

    // Glowing Spawn Point pad at (0, 0, 0)
    const spawnPad = new THREE.Mesh(
      new THREE.CylinderGeometry(1.9, 2.1, 0.12, 32),
      new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        emissive: 0x0284c7,
        emissiveIntensity: 0.45,
        roughness: 0.3,
      })
    );
    spawnPad.position.set(SPAWN_POINT.x, 0.14, SPAWN_POINT.z);
    spawnPad.receiveShadow = true;
    this.scene.add(spawnPad);

    const spawnRing = new THREE.Mesh(
      new THREE.RingGeometry(1.55, 1.85, 32),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, side: THREE.DoubleSide })
    );
    spawnRing.rotation.x = -Math.PI / 2;
    spawnRing.position.set(SPAWN_POINT.x, 0.21, SPAWN_POINT.z);
    this.scene.add(spawnRing);

    // Wooden dock extending into ocean
    const dockGeo = new THREE.BoxGeometry(4, 0.35, 12);
    const dockMat = new THREE.MeshStandardMaterial({ color: 0x7c4a2d, roughness: 0.85 });
    const dock = new THREE.Mesh(dockGeo, dockMat);
    dock.position.set(0, 0.05, ISLAND_RADIUS + 4);
    dock.castShadow = true;
    dock.receiveShadow = true;
    this.scene.add(dock);

    // Stylized palm/island trees
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f855a, roughness: 0.75 });

    const treePositions = [
      [-14, -12], [16, -10], [-20, 8], [18, 15],
      [-8, 22], [25, -2], [-26, -6], [10, -24],
      [-15, -25], [22, 22], [-24, 19], [4, 28],
    ];

    treePositions.forEach(([x, z]) => {
      const group = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 4.2, 8), trunkMat);
      trunk.position.y = 2.1;
      trunk.castShadow = true;
      group.add(trunk);

      const canopy = new THREE.Mesh(new THREE.ConeGeometry(2.3, 3.2, 7), leafMat);
      canopy.position.y = 4.6;
      canopy.castShadow = true;
      group.add(canopy);

      const canopyTop = new THREE.Mesh(new THREE.ConeGeometry(1.7, 2.4, 7), leafMat);
      canopyTop.position.y = 6.0;
      canopyTop.castShadow = true;
      group.add(canopyTop);

      group.position.set(x, 0, z);
      this.scene.add(group);
      this.trees.push({ x, z });
    });

    // Small island outpost / patrol house
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.8 });
    const roofMat = new THREE.MeshStandardMaterial({
      color: this.role === 'police' ? 0x2563eb : 0xd97706,
      roughness: 0.7,
    });
    const house = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(5.5, 3.2, 4.5), wallMat);
    base.position.y = 1.6;
    base.castShadow = true;
    base.receiveShadow = true;
    house.add(base);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.4, 2.2, 4), roofMat);
    roof.position.y = 4.3;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    house.add(roof);

    house.position.set(-14, 0, 2);
    this.scene.add(house);
  }

  _spawnFruits(count) {
    const colors = [0xef4444, 0xf97316, 0xfacc15, 0xa855f7];
    const geo = new THREE.SphereGeometry(0.42, 14, 14);

    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: colors[i % colors.length],
        emissive: colors[i % colors.length],
        emissiveIntensity: 0.15,
        roughness: 0.35,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      this._placeFruitRandomly(mesh);
      this.scene.add(mesh);
      this.fruits.push({ mesh });
    }
  }

  _placeFruitRandomly(mesh) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 5 + Math.random() * (ISLAND_RADIUS - 10);
    // Rest firmly on the ground (sphere radius = 0.42)
    mesh.position.set(Math.cos(angle) * dist, 0.42, Math.sin(angle) * dist);
  }

  async _loadPlayer() {
    try {
      const { model, animations } = await loadCharacterModel(this.avatar);
      if (this.disposed) return;

      this.playerModel = model;
      this.bones = this._findRigBones(model);
      this.playerGroup.add(model);

      if (animations.length > 0) {
        this.mixer = new THREE.AnimationMixer(model);
        const action = this.mixer.clipAction(animations[0]);
        action.play();
      }
    } catch (err) {
      console.error('Failed to load player GLB in island:', err);
    }
  }

  _findRigBones(root) {
    const keys = {
      leftArm: 'leftarm',
      rightArm: 'rightarm',
      leftForeArm: 'leftforearm',
      rightForeArm: 'rightforearm',
      leftUpLeg: 'leftupleg',
      rightUpLeg: 'rightupleg',
      leftLeg: 'leftleg',
      rightLeg: 'rightleg',
      spine: 'spine1',
    };
    const bones = {};
    root.traverse((obj) => {
      if (!obj.isBone) return;
      const n = obj.name.toLowerCase();
      for (const [key, token] of Object.entries(keys)) {
        if (!bones[key] && n.endsWith(token)) {
          bones[key] = {
            bone: obj,
            rest: obj.quaternion.clone(),
          };
        }
      }
    });
    return bones;
  }

  _poseBone(entry, rx = 0, ry = 0, rz = 0) {
    if (!entry) return;
    const euler = new THREE.Euler(rx, ry, rz, 'XYZ');
    const delta = new THREE.Quaternion().setFromEuler(euler);
    entry.bone.quaternion.copy(entry.rest).multiply(delta);
  }

  respawn() {
    if (this.isDead) return;
    this.isDead = true;
    this.deathTimer = 0.55;
    this.health = 0;
    this.onStatsChange({
      health: this.health,
      energy: this.energy,
      level: this.level,
      xpPercent: this.xpPercent,
    });
  }

  _bindEvents() {
    this._onKeyDown = (e) => {
      if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
        return;
      }
      this.keys.add(e.code);
    };
    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };
    this._onPointerDown = (e) => {
      if (e.target !== this.renderer.domElement) return;
      this.isDragging = true;
      this.lastPointer = { x: e.clientX, y: e.clientY };
    };
    this._onPointerMove = (e) => {
      if (!this.isDragging) return;
      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      this.lastPointer = { x: e.clientX, y: e.clientY };
      // Rotating mouse rotates character & camera together so camera stays behind character's back
      this.playerYaw -= dx * 0.0065;
      this.cameraPitch = Math.max(0.14, Math.min(0.95, this.cameraPitch + dy * 0.005));
    };
    this._onPointerUp = () => {
      this.isDragging = false;
    };
    this._onResize = () => {
      if (this.disposed) return;
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('resize', this._onResize);
  }

  _updatePlayer(delta, elapsed) {
    if (this.isDead) {
      this.deathTimer -= delta;
      if (this.playerModel) {
        this.playerModel.rotation.x = THREE.MathUtils.lerp(this.playerModel.rotation.x, Math.PI / 2, 0.25);
      }
      if (this.deathTimer <= 0) {
        this.isDead = false;
        this.health = 100;
        this.energy = 100;
        this.velocityY = 0;
        this.isGrounded = true;
        this.playerGroup.position.set(SPAWN_POINT.x, SPAWN_POINT.y, SPAWN_POINT.z);
        if (this.playerModel) {
          this.playerModel.rotation.set(0, 0, 0);
          this.playerModel.position.y = 0;
        }
        playRespawnSound();
      }
      this.onStatsChange({
        health: this.health,
        energy: this.energy,
        level: this.level,
        xpPercent: this.xpPercent,
      });
      return;
    }

    let forward = 0;
    let turn = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) turn += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) turn -= 1;

    if (turn !== 0) {
      this.playerYaw += turn * 2.4 * delta;
    }

    const isMoving = forward !== 0 || turn !== 0;
    const wantsSprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const isSprinting = forward > 0 && wantsSprint && this.energy > 2;

    if (isSprinting) {
      this.energy = Math.max(0, this.energy - 26 * delta);
    } else {
      this.energy = Math.min(100, this.energy + 14 * delta);
    }

    // Character always faces playerYaw (camera stays locked behind back)
    this.playerGroup.rotation.y = this.playerYaw;

    if (forward !== 0) {
      const speed = isSprinting ? 11.5 : forward < 0 ? 4.6 : 6.8;
      // Forward is -Z in local character space when rotation.y = 0
      this.playerGroup.position.x -= Math.sin(this.playerYaw) * forward * speed * delta;
      this.playerGroup.position.z -= Math.cos(this.playerYaw) * forward * speed * delta;

      const r = Math.hypot(this.playerGroup.position.x, this.playerGroup.position.z);
      const maxR = ISLAND_RADIUS - 1.5;
      if (r > maxR) {
        this.playerGroup.position.x *= maxR / r;
        this.playerGroup.position.z *= maxR / r;
      }
    }

    // Keep feet planted on ground unless jumping; animate limbs naturally without bouncing
    if (this.playerModel && this.bones) {
      this.playerModel.position.y = 0;
      if (isMoving) {
        const freq = isSprinting ? 13 : 8.5;
        const dir = forward < 0 ? -1 : 1;
        const swing = Math.sin(elapsed * freq) * dir;
        const legAmp = isSprinting ? 0.72 : 0.48;
        const armAmp = isSprinting ? 0.75 : 0.45;

        // Lower arms from T-pose (x ~ 1.15) and swing forward/back (z)
        this._poseBone(this.bones.leftArm, 1.15, 0, swing * armAmp);
        this._poseBone(this.bones.rightArm, 1.15, 0, -swing * armAmp);
        this._poseBone(this.bones.leftForeArm, 0.35 + Math.max(0, -swing) * 0.45, 0, 0);
        this._poseBone(this.bones.rightForeArm, 0.35 + Math.max(0, swing) * 0.45, 0, 0);

        // Swing thighs and bend knees naturally
        this._poseBone(this.bones.leftUpLeg, -swing * legAmp, 0, 0);
        this._poseBone(this.bones.rightUpLeg, swing * legAmp, 0, 0);
        this._poseBone(this.bones.leftLeg, Math.max(0, swing) * 0.65, 0, 0);
        this._poseBone(this.bones.rightLeg, Math.max(0, -swing) * 0.65, 0, 0);
        this._poseBone(this.bones.spine, isSprinting ? 0.16 : 0.08, swing * 0.06, 0);
      } else {
        // Relaxed standing pose (arms down at sides, no T-pose, no bounce)
        this._poseBone(this.bones.leftArm, 1.18, 0, 0.05);
        this._poseBone(this.bones.rightArm, 1.18, 0, -0.05);
        this._poseBone(this.bones.leftForeArm, 0.18, 0, 0);
        this._poseBone(this.bones.rightForeArm, 0.18, 0, 0);
        this._poseBone(this.bones.leftUpLeg, 0, 0, 0);
        this._poseBone(this.bones.rightUpLeg, 0, 0, 0);
        this._poseBone(this.bones.leftLeg, 0, 0, 0);
        this._poseBone(this.bones.rightLeg, 0, 0, 0);
        this._poseBone(this.bones.spine, Math.sin(elapsed * 1.8) * 0.015, 0, 0);
      }
    }

    // Jump & gravity
    if (this.keys.has('Space') && this.isGrounded) {
      this.velocityY = 8.8;
      this.isGrounded = false;
    }

    if (!this.isGrounded) {
      this.velocityY -= 22 * delta;
      this.playerGroup.position.y += this.velocityY * delta;
      if (this.playerGroup.position.y <= 0) {
        this.playerGroup.position.y = 0;
        this.velocityY = 0;
        this.isGrounded = true;
      }
    }

    // Fruits sit on the ground (no floating/bouncing)
    for (const fruit of this.fruits) {
      const dist = this.playerGroup.position.distanceTo(fruit.mesh.position);
      if (dist < 1.8) {
        this._placeFruitRandomly(fruit.mesh);
        this.fruitsCollected += 1;
        this.energy = Math.min(100, this.energy + 12);
        this.xpPercent += 8;
        if (this.xpPercent >= 100) {
          this.xpPercent -= 100;
          this.level += 1;
        }
        playCollectSound();
        this.onFruitCollect(this.fruitsCollected);
      }
    }

    this.onStatsChange({
      health: this.health,
      energy: this.energy,
      level: this.level,
      xpPercent: this.xpPercent,
    });
  }

  _updateCamera() {
    const target = new THREE.Vector3(
      this.playerGroup.position.x,
      this.playerGroup.position.y + 1.55,
      this.playerGroup.position.z
    );
    // Camera locked behind character's back (+Z in character local space)
    const offsetX = Math.sin(this.playerYaw) * Math.cos(this.cameraPitch) * this.cameraDist;
    const offsetY = Math.sin(this.cameraPitch) * this.cameraDist;
    const offsetZ = Math.cos(this.playerYaw) * Math.cos(this.cameraPitch) * this.cameraDist;

    this.camera.position.set(target.x + offsetX, target.y + offsetY, target.z + offsetZ);
    this.camera.lookAt(target);
  }

  _drawMinimap() {
    const ctx = this.minimapCtx;
    if (!ctx) return;

    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const scale = (w * 0.44) / ISLAND_RADIUS;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, 0, w, h);

    // Sand & grass
    ctx.fillStyle = '#e9d8a6';
    ctx.beginPath();
    ctx.arc(cx, cy, ISLAND_RADIUS * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#4ea847';
    ctx.beginPath();
    ctx.arc(cx, cy, (ISLAND_RADIUS - 4.5) * scale, 0, Math.PI * 2);
    ctx.fill();

    // Trees
    ctx.fillStyle = '#166534';
    for (const t of this.trees) {
      ctx.beginPath();
      ctx.arc(cx + t.x * scale, cy + t.z * scale, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fruits
    ctx.fillStyle = '#f97316';
    for (const f of this.fruits) {
      ctx.beginPath();
      ctx.arc(cx + f.mesh.position.x * scale, cy + f.mesh.position.z * scale, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Spawn Point marker
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx + SPAWN_POINT.x * scale, cy + SPAWN_POINT.z * scale, 5, 0, Math.PI * 2);
    ctx.stroke();

    // Player dot
    const px = cx + this.playerGroup.position.x * scale;
    const pz = cy + this.playerGroup.position.z * scale;
    ctx.fillStyle = '#111111';
    ctx.beginPath();
    ctx.arc(px, pz, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(px, pz, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  _animate() {
    if (this.disposed) return;
    this.animFrameId = requestAnimationFrame(() => this._animate());

    const delta = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    if (this.mixer) {
      this.mixer.update(delta);
    }

    this._updatePlayer(delta, elapsed);
    this._updateCamera();
    this._drawMinimap();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.animFrameId);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('resize', this._onResize);
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
