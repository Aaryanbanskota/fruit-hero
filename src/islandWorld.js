import * as THREE from 'three';
import { loadCharacterModel } from './avatarPreview.js';
import { preloadPirateAssets, instantiateProp } from './pirateAssets.js';
import { ENEMY_ARCHETYPES } from './rpgSystem.js';
import { playClickSound, playCollectSound, playRespawnSound } from './sound.js';

const ISLAND_RADIUS = 44;
export const SPAWN_POINT = { x: 0, y: 0, z: 0 };
const QUEST_NPC_POS = { x: 4.5, z: -4.5 };

export class IslandWorld {
  constructor(container, minimapCanvas, options = {}) {
    this.container = container;
    this.minimapCanvas = minimapCanvas;
    this.minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
    this.avatar = options.avatar;
    this.role = options.role || 'thief';
    this.progression = options.progression;
    this.onStatsChange = options.onStatsChange || (() => {});
    this.onFruitCollect = options.onFruitCollect || (() => {});
    this.onNearQuestNpc = options.onNearQuestNpc || (() => {});
    this.onEnemyDefeat = options.onEnemyDefeat || (() => {});
    this.onReady = options.onReady || (() => {});

    this.disposed = false;
    this.isReady = false;
    this.clock = new THREE.Clock();
    this.animFrameId = null;

    this.keys = new Set();
    this.isDragging = false;
    this.dragMoved = false;
    this.lastPointer = { x: 0, y: 0 };
    this.playerYaw = 0;
    this.cameraPitch = 0.34;
    this.cameraDist = 6.5;

    this.playerGroup = new THREE.Group();
    this.playerModel = null;
    this.bones = null;
    this.velocityY = 0;
    this.isGrounded = true;
    this.isDead = false;
    this.deathTimer = 0;
    this.attackCooldown = 0;
    this.attackSwingTimer = 0;
    this.wasNearQuestNpc = false;

    const derived = this.progression.getDerived();
    this.health = derived.maxHealth;
    this.energy = derived.maxEnergy;
    this.fruitsCollected = 0;

    this.fruits = [];
    this.trees = [];
    this.colliders = [];
    this.enemies = [];
    this.questNpcGroup = null;
    this.questMarker = null;

    this._initScene();
    this._buildTerrain();
    this._bindEvents();
    this._loadAllWorldAssets();
    this._animate();
  }

  _initScene() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x6eb5e5);
    this.scene.fog = new THREE.FogExp2(0x88c8f2, 0.0075);

    this.camera = new THREE.PerspectiveCamera(58, w / h, 0.1, 240);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.BasicShadowMap;
    this.container.appendChild(this.renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xffe9c7, 0x3b5c34, 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff0cc, 1.85);
    sun.position.set(30, 46, 22);
    sun.castShadow = true;
    sun.shadow.mapSize.set(512, 512);
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 135;
    const d = 52;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    this.scene.add(sun);

    this.scene.add(this.playerGroup);
    this.playerGroup.position.set(
      SPAWN_POINT.x,
      this._getGroundHeight(SPAWN_POINT.x, SPAWN_POINT.z),
      SPAWN_POINT.z
    );
  }

  _getGroundHeight(x, z) {
    const r = Math.hypot(x, z);
    if (r <= 2.05) return 0.21;
    if (r <= 8.0) return 0.16;
    if (Math.abs(x) <= 2.2 && z >= ISLAND_RADIUS - 3 && z <= ISLAND_RADIUS + 10) return 0.23;
    if (r <= ISLAND_RADIUS - 4.0) return 0.11;
    return 0.06;
  }

  _buildTerrain() {
    // Pirate-era ocean
    const ocean = new THREE.Mesh(
      new THREE.CircleGeometry(220, 48),
      new THREE.MeshStandardMaterial({ color: 0x0b5d7a, roughness: 0.25, metalness: 0.12 })
    );
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -0.7;
    ocean.receiveShadow = true;
    this.scene.add(ocean);

    // Sandy beach ring
    const sand = new THREE.Mesh(
      new THREE.CylinderGeometry(ISLAND_RADIUS, ISLAND_RADIUS + 2.8, 1.2, 48),
      new THREE.MeshStandardMaterial({ color: 0xdfc890, roughness: 0.92 })
    );
    sand.position.y = -0.55;
    sand.receiveShadow = true;
    this.scene.add(sand);

    // Grass island top
    const grass = new THREE.Mesh(
      new THREE.CylinderGeometry(ISLAND_RADIUS - 4.2, ISLAND_RADIUS - 3.5, 0.5, 48),
      new THREE.MeshStandardMaterial({ color: 0x458b3c, roughness: 0.9 })
    );
    grass.position.y = -0.15;
    grass.receiveShadow = true;
    this.scene.add(grass);

    // Old cobblestone central plaza
    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(8.0, 8.3, 0.15, 24),
      new THREE.MeshStandardMaterial({ color: 0x857f74, roughness: 0.9 })
    );
    plaza.position.y = 0.08;
    plaza.receiveShadow = true;
    this.scene.add(plaza);

    // Center Spawn Point compass pad
    const spawnPad = new THREE.Mesh(
      new THREE.CylinderGeometry(1.9, 2.1, 0.12, 32),
      new THREE.MeshStandardMaterial({
        color: 0xb45309,
        emissive: 0x78350f,
        emissiveIntensity: 0.35,
        roughness: 0.4,
      })
    );
    spawnPad.position.set(SPAWN_POINT.x, 0.14, SPAWN_POINT.z);
    spawnPad.receiveShadow = true;
    this.scene.add(spawnPad);

    const spawnRing = new THREE.Mesh(
      new THREE.RingGeometry(1.55, 1.85, 32),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide })
    );
    spawnRing.rotation.x = -Math.PI / 2;
    spawnRing.position.set(SPAWN_POINT.x, 0.21, SPAWN_POINT.z);
    this.scene.add(spawnRing);
  }

  async _loadAllWorldAssets() {
    try {
      const [playerResult, assets] = await Promise.all([
        loadCharacterModel(this.avatar),
        preloadPirateAssets(),
      ]);
      if (this.disposed) return;

      // 1. Setup Player
      this.playerModel = playerResult.model;
      this.playerModel.rotation.y = Math.PI;
      this.playerGroup.add(this.playerModel);
      this.playerGroup.updateMatrixWorld(true);
      this.bones = this._setupRigBones(this.playerModel);
      this._applyIdlePose(0);

      // 2. Place Pirate-Era Island Assets from public/
      this._populatePirateIsland(assets);

      // 3. Spawn Quest Giver NPC + Enemy NPCs
      await Promise.all([
        this._spawnQuestNpc(),
        this._spawnEnemies(),
      ]);

      this.isReady = true;
      this.onReady();
      this._emitStats();
    } catch (err) {
      console.error('Failed to load island world assets:', err);
      this.isReady = true;
      this.onReady();
    }
  }

  _placeProp(template, x, z, height, rotY = 0, colliderRadius = 0) {
    const obj = instantiateProp(template, height, rotY);
    if (!obj) return null;
    const y = this._getGroundHeight(x, z) - 0.02;
    obj.position.set(x, y, z);
    this.scene.add(obj);
    if (colliderRadius > 0) {
      this.colliders.push({ x, z, radius: colliderRadius });
    }
    return obj;
  }

  _populatePirateIsland(assets) {
    // Landmarks
    this._placeProp(assets.lighthouse, -31, 22, 13.5, 0.6, 2.8);
    this._placeProp(assets.windmill, -18, 18, 10.5, -0.4, 2.4);
    this._placeProp(assets.cottage, -13, 4, 5.2, 0.5, 2.6);
    this._placeProp(assets.cottage, 13, 10, 5.0, -0.9, 2.6);
    this._placeProp(assets.ruins, -22, -16, 5.5, 0.8, 2.6);

    // Harbor dock & rowboat
    this._placeProp(assets.dock, 0, ISLAND_RADIUS + 2, 2.8, Math.PI / 2, 0);
    const boat = instantiateProp(assets.rowboat, 1.4, 0.4);
    if (boat) {
      boat.position.set(5.5, -0.55, ISLAND_RADIUS + 4.5);
      this.scene.add(boat);
    }

    // Pirate plaza & camp props
    this._placeProp(assets.campfire, 6.2, -1.5, 1.1, 0, 0.6);
    this._placeProp(assets.chest, 5.8, -5.8, 1.1, -0.6, 0.6);
    this._placeProp(assets.signpost, -5.5, -5.5, 2.5, 0.4, 0.4);
    this._placeProp(assets.lantern, 7.2, 4.5, 3.2, 0, 0.35);
    this._placeProp(assets.lantern, -7.2, 4.5, 3.2, 0, 0.35);
    this._placeProp(assets.barrel, -8.5, 2.0, 1.25, 0.2, 0.55);
    this._placeProp(assets.crate, -9.6, 3.0, 1.2, 0.5, 0.6);
    this._placeProp(assets.barrel, 9.2, 6.5, 1.25, 1.1, 0.55);
    this._placeProp(assets.fence, 9.5, -2.5, 1.4, 0.3, 0.7);
    this._placeProp(assets.fence, -9.5, -3.5, 1.4, -0.3, 0.7);

    // Trees
    const oakCoords = [
      [-15, -9], [16, -8], [-25, 6], [24, 12], [-8, 26], [28, -4],
    ];
    oakCoords.forEach(([x, z], i) => {
      this._placeProp(assets.oak, x, z, 7.2, i * 1.1, 1.0);
      this.trees.push({ x, z });
    });

    const pineCoords = [
      [-28, -8], [10, -28], [-15, -29], [22, 24], [-25, 20], [5, 30],
    ];
    pineCoords.forEach(([x, z], i) => {
      this._placeProp(assets.pine, x, z, 7.8, i * 0.9, 0.95);
      this.trees.push({ x, z });
    });

    // Boulders, bushes, grass
    const boulderCoords = [[-32, -2], [31, 6], [4, -33], [-18, 30]];
    boulderCoords.forEach(([x, z], i) => this._placeProp(assets.boulder, x, z, 2.5, i, 1.4));

    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.3;
      const dist = 12 + (i % 3) * 8;
      this._placeProp(assets.bush, Math.cos(a) * dist, Math.sin(a) * dist, 1.3, a, 0);
      this._placeProp(assets.grass, Math.cos(a + 0.2) * (dist - 3), Math.sin(a + 0.2) * (dist - 3), 0.7, a, 0);
    }

    // Collectible Apple Fruits on the ground
    for (let i = 0; i < 10; i++) {
      const mesh = instantiateProp(assets.apple, 0.8, i) || new THREE.Mesh(
        new THREE.SphereGeometry(0.4, 12, 12),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 })
      );
      this._placeFruitRandomly(mesh);
      this.scene.add(mesh);
      this.fruits.push({ mesh });
    }
  }

  _placeFruitRandomly(mesh) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 6 + Math.random() * (ISLAND_RADIUS - 12);
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    const groundY = this._getGroundHeight(x, z);
    mesh.position.set(x, groundY + 0.05, z);
  }

  async _spawnQuestNpc() {
    const { model } = await loadCharacterModel({ tint: '#f59e0b', scale: 1.05 });
    if (this.disposed) return;

    const group = new THREE.Group();
    const y = this._getGroundHeight(QUEST_NPC_POS.x, QUEST_NPC_POS.z);
    group.position.set(QUEST_NPC_POS.x, y, QUEST_NPC_POS.z);
    group.rotation.y = Math.atan2(-QUEST_NPC_POS.x, -QUEST_NPC_POS.z);
    group.add(model);
    group.updateMatrixWorld(true);
    const bones = this._setupRigBones(model);
    if (bones.leftArm) bones.leftArm.bone.quaternion.copy(bones.leftArm.rest).multiply(bones.leftArmDown);
    if (bones.rightArm) bones.rightArm.bone.quaternion.copy(bones.rightArm.rest).multiply(bones.rightArmDown);

    // Floating golden quest diamond marker
    const marker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 0),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.7 })
    );
    marker.position.y = 2.75;
    group.add(marker);

    this.scene.add(group);
    this.questNpcGroup = group;
    this.questMarker = marker;
    this.colliders.push({ x: QUEST_NPC_POS.x, z: QUEST_NPC_POS.z, radius: 0.65 });
  }

  async _spawnEnemies() {
    const tasks = [];
    for (const arch of Object.values(ENEMY_ARCHETYPES)) {
      for (const [x, z] of arch.positions) {
        tasks.push(this._createEnemy(arch, x, z));
      }
    }
    await Promise.all(tasks);
  }

  async _createEnemy(arch, x, z) {
    const { model } = await loadCharacterModel({ tint: arch.tint, scale: 1.0 });
    if (this.disposed) return;

    const group = new THREE.Group();
    const y = this._getGroundHeight(x, z);
    group.position.set(x, y, z);
    group.add(model);
    group.updateMatrixWorld(true);
    const bones = this._setupRigBones(model);
    if (bones.leftArm) bones.leftArm.bone.quaternion.copy(bones.leftArm.rest).multiply(bones.leftArmDown);
    if (bones.rightArm) bones.rightArm.bone.quaternion.copy(bones.rightArm.rest).multiply(bones.rightArmDown);

    // Enemy HP bar above head
    const barBg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.2, 0.14),
      new THREE.MeshBasicMaterial({ color: 0x111111, side: THREE.DoubleSide })
    );
    barBg.position.y = 2.55;
    group.add(barBg);

    const barFill = new THREE.Mesh(
      new THREE.PlaneGeometry(1.14, 0.1),
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide })
    );
    barFill.position.set(0, 2.55, 0.01);
    group.add(barFill);

    this.scene.add(group);
    this.enemies.push({
      type: arch.type,
      name: arch.name,
      maxHp: arch.maxHp,
      hp: arch.maxHp,
      spawnX: x,
      spawnZ: z,
      group,
      barBg,
      barFill,
      alive: true,
      respawnTimer: 0,
    });
  }

  _setupRigBones(root) {
    const tokens = {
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
      for (const [key, token] of Object.entries(tokens)) {
        if (!bones[key] && n.endsWith(token)) {
          bones[key] = { bone: obj, rest: obj.quaternion.clone() };
        }
      }
    });

    const computeArmDownQuat = (armEntry, foreArmEntry, sideSign) => {
      if (!armEntry || !foreArmEntry) return new THREE.Quaternion();
      const p0 = new THREE.Vector3();
      const p1 = new THREE.Vector3();
      armEntry.bone.getWorldPosition(p0);
      foreArmEntry.bone.getWorldPosition(p1);
      const currentDir = p1.sub(p0).normalize();
      const targetDir = new THREE.Vector3(sideSign * 0.14, -1, 0.04).normalize();
      const worldDelta = new THREE.Quaternion().setFromUnitVectors(currentDir, targetDir);

      const parentWorldQuat = new THREE.Quaternion();
      if (armEntry.bone.parent) {
        armEntry.bone.parent.getWorldQuaternion(parentWorldQuat);
      }
      const armWorldRest = parentWorldQuat.clone().multiply(armEntry.rest);
      return armWorldRest.clone().invert().multiply(worldDelta).multiply(armWorldRest);
    };

    const computeLocalSwingAxis = (entry, worldAxis) => {
      if (!entry) return new THREE.Vector3(1, 0, 0);
      const worldQuat = new THREE.Quaternion();
      entry.bone.getWorldQuaternion(worldQuat);
      return worldAxis.clone().applyQuaternion(worldQuat.invert()).normalize();
    };

    bones.leftArmDown = computeArmDownQuat(bones.leftArm, bones.leftForeArm, 1);
    bones.rightArmDown = computeArmDownQuat(bones.rightArm, bones.rightForeArm, -1);

    const worldRight = new THREE.Vector3(1, 0, 0);
    bones.leftArmSwingAxis = computeLocalSwingAxis(bones.leftArm, worldRight);
    bones.rightArmSwingAxis = computeLocalSwingAxis(bones.rightArm, worldRight);
    bones.leftLegSwingAxis = computeLocalSwingAxis(bones.leftUpLeg, worldRight);
    bones.rightLegSwingAxis = computeLocalSwingAxis(bones.rightUpLeg, worldRight);
    bones.leftKneeAxis = computeLocalSwingAxis(bones.leftLeg, worldRight);
    bones.rightKneeAxis = computeLocalSwingAxis(bones.rightLeg, worldRight);
    bones.spineAxis = computeLocalSwingAxis(bones.spine, worldRight);

    return bones;
  }

  _applyIdlePose(elapsed) {
    if (!this.bones) return;
    if (this.bones.leftArm) {
      this.bones.leftArm.bone.quaternion.copy(this.bones.leftArm.rest).multiply(this.bones.leftArmDown);
    }
    if (this.bones.rightArm) {
      this.bones.rightArm.bone.quaternion.copy(this.bones.rightArm.rest).multiply(this.bones.rightArmDown);
    }
    if (this.bones.leftForeArm) this.bones.leftForeArm.bone.quaternion.copy(this.bones.leftForeArm.rest);
    if (this.bones.rightForeArm) this.bones.rightForeArm.bone.quaternion.copy(this.bones.rightForeArm.rest);
    if (this.bones.leftUpLeg) this.bones.leftUpLeg.bone.quaternion.copy(this.bones.leftUpLeg.rest);
    if (this.bones.rightUpLeg) this.bones.rightUpLeg.bone.quaternion.copy(this.bones.rightUpLeg.rest);
    if (this.bones.leftLeg) this.bones.leftLeg.bone.quaternion.copy(this.bones.leftLeg.rest);
    if (this.bones.rightLeg) this.bones.rightLeg.bone.quaternion.copy(this.bones.rightLeg.rest);
    if (this.bones.spine) {
      const breath = new THREE.Quaternion().setFromAxisAngle(this.bones.spineAxis, Math.sin(elapsed * 1.8) * 0.015);
      this.bones.spine.bone.quaternion.copy(this.bones.spine.rest).multiply(breath);
    }
  }

  performAttack() {
    if (!this.isReady || this.isDead || this.attackCooldown > 0) return;
    this.attackCooldown = 0.35;
    this.attackSwingTimer = 0.22;
    playClickSound();

    const dmg = this.progression.getDerived().attackDamage;
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      const dist = this.playerGroup.position.distanceTo(enemy.group.position);
      if (dist <= 3.6) {
        enemy.hp = Math.max(0, enemy.hp - dmg);
        const ratio = enemy.hp / enemy.maxHp;
        enemy.barFill.scale.x = Math.max(0.01, ratio);
        enemy.barFill.position.x = -0.57 * (1 - ratio);

        if (enemy.hp <= 0) {
          enemy.alive = false;
          enemy.respawnTimer = 6.0;
          enemy.group.visible = false;
          this.onEnemyDefeat(enemy.type, enemy.name);
        }
      }
    }
  }

  respawn() {
    if (this.isDead) return;
    this.isDead = true;
    this.deathTimer = 0.55;
    this.health = 0;
    this._emitStats();
  }

  syncDerivedCaps() {
    const derived = this.progression.getDerived();
    this.health = Math.min(derived.maxHealth, this.health + 12);
    this.energy = Math.min(derived.maxEnergy, this.energy + 8);
    this._emitStats();
  }

  _emitStats() {
    const derived = this.progression.getDerived();
    this.onStatsChange({
      health: this.health,
      maxHealth: derived.maxHealth,
      energy: this.energy,
      maxEnergy: derived.maxEnergy,
      defense: derived.defense,
      level: this.progression.level,
      xp: this.progression.xp,
      xpToNext: this.progression.getXpToNext(),
      coins: this.progression.coins,
      statPoints: this.progression.statPoints,
    });
  }

  _bindEvents() {
    this._onKeyDown = (e) => {
      if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
        return;
      }
      this.keys.add(e.code);
      if (e.code === 'KeyF') {
        this.performAttack();
      }
    };
    this._onKeyUp = (e) => this.keys.delete(e.code);
    this._onPointerDown = (e) => {
      if (e.target !== this.renderer.domElement) return;
      this.isDragging = true;
      this.dragMoved = false;
      this.lastPointer = { x: e.clientX, y: e.clientY };
    };
    this._onPointerMove = (e) => {
      if (!this.isDragging) return;
      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) this.dragMoved = true;
      this.lastPointer = { x: e.clientX, y: e.clientY };
      this.playerYaw -= dx * 0.0065;
      this.cameraPitch = Math.max(0.14, Math.min(0.95, this.cameraPitch + dy * 0.005));
    };
    this._onPointerUp = (e) => {
      if (this.isDragging && !this.dragMoved && e.target === this.renderer.domElement) {
        this.performAttack();
      }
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

  _updateEnemies(delta) {
    for (const enemy of this.enemies) {
      if (!enemy.alive) {
        enemy.respawnTimer -= delta;
        if (enemy.respawnTimer <= 0) {
          enemy.alive = true;
          enemy.hp = enemy.maxHp;
          enemy.barFill.scale.x = 1;
          enemy.barFill.position.x = 0;
          enemy.group.visible = true;
        }
        continue;
      }
      enemy.barBg.lookAt(this.camera.position);
      enemy.barFill.lookAt(this.camera.position);
    }
    if (this.questMarker) {
      this.questMarker.rotation.y += delta * 2.0;
    }
  }

  _updatePlayer(delta, elapsed) {
    if (!this.isReady) return;
    const derived = this.progression.getDerived();

    if (this.attackCooldown > 0) this.attackCooldown -= delta;
    if (this.attackSwingTimer > 0) this.attackSwingTimer -= delta;

    if (this.isDead) {
      this.deathTimer -= delta;
      if (this.playerModel) {
        this.playerModel.rotation.x = THREE.MathUtils.lerp(this.playerModel.rotation.x, Math.PI / 2, 0.25);
      }
      if (this.deathTimer <= 0) {
        this.isDead = false;
        this.health = derived.maxHealth;
        this.energy = derived.maxEnergy;
        this.velocityY = 0;
        this.isGrounded = true;
        const spawnY = this._getGroundHeight(SPAWN_POINT.x, SPAWN_POINT.z);
        this.playerGroup.position.set(SPAWN_POINT.x, spawnY, SPAWN_POINT.z);
        if (this.playerModel) {
          this.playerModel.rotation.set(0, Math.PI, 0);
          this.playerModel.position.y = 0;
        }
        playRespawnSound();
      }
      this._emitStats();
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
      this.energy = Math.min(derived.maxEnergy, this.energy + 14 * delta);
    }

    this.playerGroup.rotation.y = this.playerYaw;

    if (forward !== 0) {
      const speed = isSprinting ? 11.5 : forward < 0 ? 4.6 : 6.8;
      this.playerGroup.position.x -= Math.sin(this.playerYaw) * forward * speed * delta;
      this.playerGroup.position.z -= Math.cos(this.playerYaw) * forward * speed * delta;

      const r = Math.hypot(this.playerGroup.position.x, this.playerGroup.position.z);
      const maxR = ISLAND_RADIUS - 1.5;
      if (r > maxR) {
        this.playerGroup.position.x *= maxR / r;
        this.playerGroup.position.z *= maxR / r;
      }

      const playerRadius = 0.45;
      for (const c of this.colliders) {
        const dx = this.playerGroup.position.x - c.x;
        const dz = this.playerGroup.position.z - c.z;
        const dist = Math.hypot(dx, dz);
        const minDist = c.radius + playerRadius;
        if (dist < minDist && dist > 0.0001) {
          this.playerGroup.position.x = c.x + (dx / dist) * minDist;
          this.playerGroup.position.z = c.z + (dz / dist) * minDist;
        }
      }
    }

    // Limb animation
    if (this.playerModel && this.bones) {
      this.playerModel.position.y = 0;
      if (this.attackSwingTimer > 0 && this.bones.rightArm) {
        const punchQ = new THREE.Quaternion().setFromAxisAngle(this.bones.rightArmSwingAxis, 1.3);
        this.bones.rightArm.bone.quaternion
          .copy(this.bones.rightArm.rest)
          .multiply(this.bones.rightArmDown)
          .multiply(punchQ);
      } else if (isMoving) {
        const freq = isSprinting ? 12.5 : 8.5;
        const dir = forward < 0 ? -1 : 1;
        const swing = Math.sin(elapsed * freq) * dir;
        const legAmp = isSprinting ? 0.7 : 0.48;
        const armAmp = isSprinting ? 0.72 : 0.45;

        if (this.bones.leftArm) {
          const swingQ = new THREE.Quaternion().setFromAxisAngle(this.bones.leftArmSwingAxis, swing * armAmp);
          this.bones.leftArm.bone.quaternion
            .copy(this.bones.leftArm.rest)
            .multiply(this.bones.leftArmDown)
            .multiply(swingQ);
        }
        if (this.bones.rightArm) {
          const swingQ = new THREE.Quaternion().setFromAxisAngle(this.bones.rightArmSwingAxis, -swing * armAmp);
          this.bones.rightArm.bone.quaternion
            .copy(this.bones.rightArm.rest)
            .multiply(this.bones.rightArmDown)
            .multiply(swingQ);
        }
        if (this.bones.leftUpLeg) {
          const legQ = new THREE.Quaternion().setFromAxisAngle(this.bones.leftLegSwingAxis, -swing * legAmp);
          this.bones.leftUpLeg.bone.quaternion.copy(this.bones.leftUpLeg.rest).multiply(legQ);
        }
        if (this.bones.rightUpLeg) {
          const legQ = new THREE.Quaternion().setFromAxisAngle(this.bones.rightLegSwingAxis, swing * legAmp);
          this.bones.rightUpLeg.bone.quaternion.copy(this.bones.rightUpLeg.rest).multiply(legQ);
        }
        if (this.bones.leftLeg) {
          const kneeQ = new THREE.Quaternion().setFromAxisAngle(this.bones.leftKneeAxis, Math.max(0, swing) * 0.6);
          this.bones.leftLeg.bone.quaternion.copy(this.bones.leftLeg.rest).multiply(kneeQ);
        }
        if (this.bones.rightLeg) {
          const kneeQ = new THREE.Quaternion().setFromAxisAngle(this.bones.rightKneeAxis, Math.max(0, -swing) * 0.6);
          this.bones.rightLeg.bone.quaternion.copy(this.bones.rightLeg.rest).multiply(kneeQ);
        }
        if (this.bones.spine) {
          const leanQ = new THREE.Quaternion().setFromAxisAngle(this.bones.spineAxis, isSprinting ? -0.15 : -0.07);
          this.bones.spine.bone.quaternion.copy(this.bones.spine.rest).multiply(leanQ);
        }
      } else {
        this._applyIdlePose(elapsed);
      }
    }

    const groundY = this._getGroundHeight(this.playerGroup.position.x, this.playerGroup.position.z);
    if (this.keys.has('Space') && this.isGrounded) {
      this.velocityY = 8.8;
      this.isGrounded = false;
    }

    if (!this.isGrounded) {
      this.velocityY -= 22 * delta;
      this.playerGroup.position.y += this.velocityY * delta;
      if (this.playerGroup.position.y <= groundY) {
        this.playerGroup.position.y = groundY;
        this.velocityY = 0;
        this.isGrounded = true;
      }
    } else {
      this.playerGroup.position.y = groundY;
    }

    // Check Quest NPC proximity
    const distToNpc = Math.hypot(
      this.playerGroup.position.x - QUEST_NPC_POS.x,
      this.playerGroup.position.z - QUEST_NPC_POS.z
    );
    const nearNpc = distToNpc < 4.0;
    if (nearNpc !== this.wasNearQuestNpc) {
      this.wasNearQuestNpc = nearNpc;
      this.onNearQuestNpc(nearNpc);
    }

    // Collect grounded fruits
    for (const fruit of this.fruits) {
      const dist = this.playerGroup.position.distanceTo(fruit.mesh.position);
      if (dist < 1.8) {
        this._placeFruitRandomly(fruit.mesh);
        this.fruitsCollected += 1;
        this.energy = Math.min(derived.maxEnergy, this.energy + 12);
        playCollectSound();
        this.onFruitCollect(this.fruitsCollected);
      }
    }

    this._emitStats();
  }

  _updateCamera() {
    const target = new THREE.Vector3(
      this.playerGroup.position.x,
      this.playerGroup.position.y + 1.55,
      this.playerGroup.position.z
    );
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
    ctx.fillStyle = '#0b5d7a';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#dfc890';
    ctx.beginPath();
    ctx.arc(cx, cy, ISLAND_RADIUS * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#458b3c';
    ctx.beginPath();
    ctx.arc(cx, cy, (ISLAND_RADIUS - 4.2) * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#166534';
    for (const t of this.trees) {
      ctx.beginPath();
      ctx.arc(cx + t.x * scale, cy + t.z * scale, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Enemy NPCs (red dots)
    ctx.fillStyle = '#ef4444';
    for (const e of this.enemies) {
      if (!e.alive) continue;
      ctx.beginPath();
      ctx.arc(cx + e.group.position.x * scale, cy + e.group.position.z * scale, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Quest NPC (gold dot)
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(cx + QUEST_NPC_POS.x * scale, cy + QUEST_NPC_POS.z * scale, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Player dot
    const px = cx + this.playerGroup.position.x * scale;
    const pz = cy + this.playerGroup.position.z * scale;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(px, pz, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  _animate() {
    if (this.disposed) return;
    this.animFrameId = requestAnimationFrame(() => this._animate());

    const delta = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    this._updatePlayer(delta, elapsed);
    this._updateEnemies(delta);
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
