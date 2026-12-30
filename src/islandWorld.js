import * as THREE from 'three';
import { loadCharacterModel } from './avatarPreview.js';
import { preloadPirateAssets, instantiateProp } from './pirateAssets.js';
import { ENEMY_ARCHETYPES } from './rpgSystem.js';
import { playClickSound, playCollectSound, playRespawnSound } from './sound.js';

const ISLAND_RADIUS = 105;
export const SPAWN_POINT = { x: 0, y: 0, z: 4 };
const QUEST_NPC_POS = { x: 0, z: -6 };
const RENDER_DISTANCE = 95;

export class IslandWorld {
  constructor(container, minimapCanvas, options = {}) {
    this.container = container;
    this.minimapCanvas = minimapCanvas;
    this.minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
    this.avatar = options.avatar;
    this.role = options.role || 'thief';
    this.progression = options.progression;
    this.onStatsChange = options.onStatsChange || (() => {});
    this.onChestCollect = options.onChestCollect || (() => {});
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
    this.combatSelected = false;
    this.sprintToggled = false;
    this.attackCooldown = 0;
    this.attackSwingTimer = 0;
    this.punchHand = 0;
    this.wasNearQuestNpc = false;

    const derived = this.progression.getDerived();
    this.health = derived.maxHealth;
    this.energy = derived.maxEnergy;

    this.chests = [];
    this.trees = [];
    this.colliders = [];
    this.boxColliders = [];
    this.cullableProps = [];
    this.enemies = [];
    this.groundMeshes = [];
    this.waterY = -0.35;
    this.groundRaycaster = new THREE.Raycaster();
    this.rayOrigin = new THREE.Vector3();
    this.rayDown = new THREE.Vector3(0, -1, 0);
    this.lastGroundX = Infinity;
    this.lastGroundZ = Infinity;
    this.cachedGroundY = 0.2;
    this.questNpcGroup = null;
    this.questMarker = null;

    this._initScene();
    this._buildOceanBackdrop();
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

    this.camera = new THREE.PerspectiveCamera(58, w / h, 0.1, 280);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = false;
    this.container.appendChild(this.renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xffe9c7, 0x3b5c34, 1.15);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff0cc, 1.55);
    sun.position.set(30, 46, 22);
    this.scene.add(sun);

    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.65, 16),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3 })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.02;
    this.playerGroup.add(shadowDisc);

    this.scene.add(this.playerGroup);
    this.playerGroup.position.set(
      SPAWN_POINT.x,
      this._getGroundHeight(SPAWN_POINT.x, SPAWN_POINT.z),
      SPAWN_POINT.z
    );
  }

  /**
   * Raycasts downward ONLY against walkable ground meshes (Island / PORT)
   * so fences, houses, and roofs never teleport the player upward.
   */
  _getGroundHeight(x, z, force = false) {
    if (this.groundMeshes.length === 0) return 0.5;
    if (!force && Math.abs(x - this.lastGroundX) < 0.05 && Math.abs(z - this.lastGroundZ) < 0.05) {
      return this.cachedGroundY;
    }
    this.rayOrigin.set(x, 60, z);
    this.groundRaycaster.set(this.rayOrigin, this.rayDown);
    const hits = this.groundRaycaster.intersectObjects(this.groundMeshes, false);
    let y = this.cachedGroundY;
    if (hits.length > 0) {
      y = hits[0].point.y;
    }
    if (!force) {
      this.lastGroundX = x;
      this.lastGroundZ = z;
      this.cachedGroundY = y;
    }
    return y;
  }

  /**
   * Finds a guaranteed on-land point (above water) by raycasting groundMeshes
   * and stepping inward toward (0,0) if the target coordinate is in the sea.
   */
  _findSafeLandPoint(targetX, targetZ) {
    for (let step = 0; step <= 10; step++) {
      const t = 1 - step * 0.1;
      const x = targetX * t;
      const z = targetZ * t;
      this.rayOrigin.set(x, 60, z);
      this.groundRaycaster.set(this.rayOrigin, this.rayDown);
      const hits = this.groundRaycaster.intersectObjects(this.groundMeshes, false);
      if (hits.length > 0 && hits[0].point.y > this.waterY + 0.25) {
        return { x, y: hits[0].point.y, z };
      }
    }
    const fallbackY = this._getGroundHeight(0, 0, true);
    return { x: 0, y: fallbackY, z: 0 };
  }

  _buildOceanBackdrop() {
    const ocean = new THREE.Mesh(
      new THREE.CircleGeometry(360, 36),
      new THREE.MeshBasicMaterial({ color: 0x0b5d7a })
    );
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -0.35;
    this.scene.add(ocean);
  }

  _setupCustomIsland(islandScene) {
    if (!islandScene) return;
    const island = islandScene.clone(true);
    const box = new THREE.Box3().setFromObject(island);
    const size = new THREE.Vector3();
    box.getSize(size);
    const maxSpan = Math.max(size.x, size.z) || 1;
    // Scale island up to 220m span so character is naturally proportioned to houses & fences
    const scale = 220 / maxSpan;
    island.scale.setScalar(scale);

    island.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(island);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);
    island.position.set(-center.x, -scaledBox.min.y - 0.5, -center.z);
    island.updateMatrixWorld(true);

    const obstaclePrefixes = ['house', 'mill', 'fence', 'tree', 'mast', 'shops', 'quests', 'cube', 'cylinder'];

    island.traverse((obj) => {
      const name = (obj.name || '').toLowerCase();

      if (obj.isMesh) {
        obj.castShadow = false;
        obj.receiveShadow = false;
        if (name.includes('water')) {
          this.waterY = new THREE.Box3().setFromObject(obj).max.y;
          return;
        }
        // Only Island ground and PORT dock are walkable surfaces
        if (name.startsWith('island') || name.startsWith('port')) {
          this.groundMeshes.push(obj);
          return;
        }
      }

      // Build AABB hitboxes for houses, fences, mills, trees, and props
      const isObstacleGroup = obstaclePrefixes.some((p) => name.startsWith(p));
      if (isObstacleGroup && !name.includes('material')) {
        const b = new THREE.Box3().setFromObject(obj);
        const w = b.max.x - b.min.x;
        const d = b.max.z - b.min.z;
        const h = b.max.y - b.min.y;
        if (h > 0.45 && w > 0.25 && d > 0.25 && w < 45 && d < 45) {
          this.boxColliders.push({
            minX: b.min.x,
            maxX: b.max.x,
            minZ: b.min.z,
            maxZ: b.max.z,
          });
        }
      }
    });

    this.scene.add(island);

    // Position player cleanly on island land at Spawn Point (no blue ring!)
    const spawnPt = this._findSafeLandPoint(SPAWN_POINT.x, SPAWN_POINT.z);
    SPAWN_POINT.x = spawnPt.x;
    SPAWN_POINT.z = spawnPt.z;
    this.playerGroup.position.set(spawnPt.x, spawnPt.y, spawnPt.z);
  }

  async _loadAllWorldAssets() {
    try {
      const [playerResult, assets] = await Promise.all([
        loadCharacterModel(this.avatar),
        preloadPirateAssets(),
      ]);
      if (this.disposed) return;

      this.playerModel = playerResult.model;
      this.playerModel.rotation.y = Math.PI;
      this.playerGroup.add(this.playerModel);
      this.playerGroup.updateMatrixWorld(true);
      this.bones = this._setupRigBones(this.playerModel);
      this._applyIdlePose(0);

      this._setupCustomIsland(assets.island);
      this._spawnTreasureChests(assets);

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

  _placeProp(template, x, z, height, rotY = 0, colliderRadius = 0, sinkOffset = 0.02) {
    const obj = instantiateProp(template, height, rotY);
    if (!obj) return null;
    const y = this._getGroundHeight(x, z) - sinkOffset;
    obj.position.set(x, y, z);
    this.scene.add(obj);
    this.cullableProps.push(obj);
    if (colliderRadius > 0) {
      this.colliders.push({ x, z, radius: colliderRadius });
    }
    return obj;
  }

  _spawnTreasureChests(assets) {
    // Collectible Treasure Chests guaranteed to spawn on solid island land
    const chestCoords = [
      [-12, -8, 0.4],
      [12, -8, -0.4],
      [-28, 8, 1.2],
      [28, 8, -1.2],
      [-14, 24, 0],
      [14, -24, Math.PI],
    ];
    chestCoords.forEach(([tx, tz, rotY]) => {
      const pt = this._findSafeLandPoint(tx, tz);
      const mesh = instantiateProp(assets.chest, 1.25, rotY) || new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.8, 0.8),
        new THREE.MeshLambertMaterial({ color: 0xd97706 })
      );
      mesh.position.set(pt.x, pt.y, pt.z);
      this.scene.add(mesh);
      this.chests.push({
        mesh,
        x: pt.x,
        z: pt.z,
        active: true,
        respawnTimer: 0,
        rewardCoins: 50,
      });
    });
  }

  _createQuestSignSprite() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 160);

    // ? badge
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(128, 52, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 128, 54);

    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 6;
    ctx.font = '900 34px sans-serif';
    ctx.strokeText('QUEST', 128, 126);
    ctx.fillText('QUEST', 128, 126);

    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(1.8, 1.15, 1);
    sprite.position.y = 3.1;
    return sprite;
  }

  async _spawnQuestNpc() {
    const { model } = await loadCharacterModel({ tint: '#38bdf8', scale: 1.05 });
    if (this.disposed) return;

    const pt = this._findSafeLandPoint(QUEST_NPC_POS.x, QUEST_NPC_POS.z);
    QUEST_NPC_POS.x = pt.x;
    QUEST_NPC_POS.z = pt.z;

    const group = new THREE.Group();
    group.position.set(pt.x, pt.y, pt.z);
    group.rotation.y = Math.atan2(SPAWN_POINT.x - QUEST_NPC_POS.x, SPAWN_POINT.z - QUEST_NPC_POS.z);
    group.add(model);
    group.updateMatrixWorld(true);
    const bones = this._setupRigBones(model);
    if (bones.leftArm) bones.leftArm.bone.quaternion.copy(bones.leftArm.rest).multiply(bones.leftArmDown);
    if (bones.rightArm) bones.rightArm.bone.quaternion.copy(bones.rightArm.rest).multiply(bones.rightArmDown);

    // Glowing yellow/cyan ring under Quest Giver (like reference image 4)
    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(1.55, 1.8, 28),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
    );
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.04;
    group.add(outerRing);

    const innerRing = new THREE.Mesh(
      new THREE.CircleGeometry(1.55, 28),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.55 })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.03;
    group.add(innerRing);

    const marker = this._createQuestSignSprite();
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

  async _createEnemy(arch, tx, tz) {
    const { model } = await loadCharacterModel({ tint: arch.tint, scale: 1.0 });
    if (this.disposed) return;

    const pt = this._findSafeLandPoint(tx, tz);
    const group = new THREE.Group();
    group.position.set(pt.x, pt.y, pt.z);
    group.add(model);
    group.updateMatrixWorld(true);
    const bones = this._setupRigBones(model);
    if (bones.leftArm) bones.leftArm.bone.quaternion.copy(bones.leftArm.rest).multiply(bones.leftArmDown);
    if (bones.rightArm) bones.rightArm.bone.quaternion.copy(bones.rightArm.rest).multiply(bones.rightArmDown);

    const hitboxRing = new THREE.Mesh(
      new THREE.RingGeometry(2.05, 2.2, 20),
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.35 })
    );
    hitboxRing.rotation.x = -Math.PI / 2;
    hitboxRing.position.y = 0.05;
    group.add(hitboxRing);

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
      damage: arch.damage,
      spawnX: pt.x,
      spawnZ: pt.z,
      group,
      bones,
      barBg,
      barFill,
      alive: true,
      respawnTimer: 0,
      attackTimer: 0,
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
    const worldUp = new THREE.Vector3(0, 1, 0);
    bones.leftArmSwingAxis = computeLocalSwingAxis(bones.leftArm, worldRight);
    bones.rightArmSwingAxis = computeLocalSwingAxis(bones.rightArm, worldRight);
    bones.leftLegSwingAxis = computeLocalSwingAxis(bones.leftUpLeg, worldRight);
    bones.rightLegSwingAxis = computeLocalSwingAxis(bones.rightUpLeg, worldRight);
    bones.leftKneeAxis = computeLocalSwingAxis(bones.leftLeg, worldRight);
    bones.rightKneeAxis = computeLocalSwingAxis(bones.rightLeg, worldRight);
    bones.spineAxis = computeLocalSwingAxis(bones.spine, worldRight);
    bones.spineTwistAxis = computeLocalSwingAxis(bones.spine, worldUp);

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

  setCombatSelected(selected) {
    this.combatSelected = Boolean(selected);
  }

  performAttack() {
    if (!this.isReady || this.isDead || !this.combatSelected || this.attackCooldown > 0) return;
    this.attackCooldown = 0.34;
    this.attackSwingTimer = 0.24;
    this.punchHand = 1 - this.punchHand;
    playClickSound();

    const hitX = this.playerGroup.position.x - Math.sin(this.playerYaw) * 1.0;
    const hitZ = this.playerGroup.position.z - Math.cos(this.playerYaw) * 1.0;
    const playerHitRadius = 2.2;
    const enemyHitRadius = 0.85;
    const dmg = this.progression.getDerived().attackDamage;

    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      const dx = enemy.group.position.x - hitX;
      const dz = enemy.group.position.z - hitZ;
      const dy = Math.abs(enemy.group.position.y - this.playerGroup.position.y);
      if (Math.hypot(dx, dz) <= playerHitRadius + enemyHitRadius && dy < 2.2) {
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
      fragments: this.progression.fragments,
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
      } else if (e.code === 'KeyQ') {
        this.sprintToggled = !this.sprintToggled;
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

  _updateWorldAndEnemies(delta) {
    const px = this.playerGroup.position.x;
    const pz = this.playerGroup.position.z;

    for (const prop of this.cullableProps) {
      const dist = Math.hypot(prop.position.x - px, prop.position.z - pz);
      prop.visible = dist < RENDER_DISTANCE;
    }

    const derived = this.progression.getDerived();

    for (const enemy of this.enemies) {
      if (!enemy.alive) {
        enemy.respawnTimer -= delta;
        if (enemy.respawnTimer <= 0) {
          enemy.alive = true;
          enemy.hp = enemy.maxHp;
          enemy.barFill.scale.x = 1;
          enemy.barFill.position.x = 0;
          enemy.group.position.set(enemy.spawnX, this._getGroundHeight(enemy.spawnX, enemy.spawnZ), enemy.spawnZ);
          enemy.group.visible = true;
        }
        continue;
      }

      const dx = px - enemy.group.position.x;
      const dz = pz - enemy.group.position.z;
      const dist = Math.hypot(dx, dz);

      enemy.group.visible = dist < RENDER_DISTANCE;
      if (!enemy.group.visible) continue;

      enemy.barBg.lookAt(this.camera.position);
      enemy.barFill.lookAt(this.camera.position);

      if (enemy.attackTimer > 0) enemy.attackTimer -= delta;

      if (!this.isDead && dist < 6.5 && Math.abs(this.playerGroup.position.y - enemy.group.position.y) < 2.2) {
        enemy.group.rotation.y = Math.atan2(dx, dz);
        if (dist > 1.8) {
          const moveSpeed = 3.2 * delta;
          enemy.group.position.x += (dx / dist) * moveSpeed;
          enemy.group.position.z += (dz / dist) * moveSpeed;
          enemy.group.position.y = this._getGroundHeight(enemy.group.position.x, enemy.group.position.z);
        }

        if (dist <= 2.2 && enemy.attackTimer <= 0) {
          enemy.attackTimer = 1.1;
          const mitigated = Math.max(1, enemy.damage - Math.floor(derived.defense * 0.25));
          this.health = Math.max(0, this.health - mitigated);
          if (this.health <= 0) {
            this.respawn();
          }
        }
      }
    }

    // Chest collection & respawn
    for (const chest of this.chests) {
      if (!chest.active) {
        chest.respawnTimer -= delta;
        if (chest.respawnTimer <= 0) {
          chest.active = true;
          chest.mesh.visible = true;
        }
        continue;
      }
      const dist = Math.hypot(px - chest.x, pz - chest.z);
      chest.mesh.visible = dist < RENDER_DISTANCE;
      if (dist < 1.9) {
        chest.active = false;
        chest.mesh.visible = false;
        chest.respawnTimer = 15.0;
        this.progression.coins += chest.rewardCoins;
        playCollectSound();
        this.onChestCollect(chest.rewardCoins);
      }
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
    const wantsSprint = this.sprintToggled || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const isSprinting = forward > 0 && wantsSprint && this.energy > 2;

    if (isSprinting) {
      this.energy = Math.max(0, this.energy - 22 * delta);
      if (this.energy <= 2) this.sprintToggled = false;
    } else {
      this.energy = Math.min(derived.maxEnergy, this.energy + 14 * delta);
    }

    this.playerGroup.rotation.y = this.playerYaw;

    if (forward !== 0) {
      const speed = isSprinting ? 12.8 : forward < 0 ? 4.6 : 6.8;
      this.playerGroup.position.x -= Math.sin(this.playerYaw) * forward * speed * delta;
      this.playerGroup.position.z -= Math.cos(this.playerYaw) * forward * speed * delta;

      const r = Math.hypot(this.playerGroup.position.x, this.playerGroup.position.z);
      const maxR = ISLAND_RADIUS - 1.5;
      if (r > maxR) {
        this.playerGroup.position.x *= maxR / r;
        this.playerGroup.position.z *= maxR / r;
      }

      const playerRadius = 0.5;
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

      // Resolve AABB hitboxes for houses, fences, mills, trees, and props
      for (const b of this.boxColliders) {
        const closestX = Math.max(b.minX, Math.min(this.playerGroup.position.x, b.maxX));
        const closestZ = Math.max(b.minZ, Math.min(this.playerGroup.position.z, b.maxZ));
        const dx = this.playerGroup.position.x - closestX;
        const dz = this.playerGroup.position.z - closestZ;
        const distSq = dx * dx + dz * dz;
        if (distSq < playerRadius * playerRadius) {
          if (distSq > 0.00001) {
            const dist = Math.sqrt(distSq);
            this.playerGroup.position.x = closestX + (dx / dist) * playerRadius;
            this.playerGroup.position.z = closestZ + (dz / dist) * playerRadius;
          } else {
            // Inside box fallback: push out along shallowest edge
            const dLeft = Math.abs(this.playerGroup.position.x - b.minX);
            const dRight = Math.abs(b.maxX - this.playerGroup.position.x);
            const dTop = Math.abs(this.playerGroup.position.z - b.minZ);
            const dBot = Math.abs(b.maxZ - this.playerGroup.position.z);
            const m = Math.min(dLeft, dRight, dTop, dBot);
            if (m === dLeft) this.playerGroup.position.x = b.minX - playerRadius;
            else if (m === dRight) this.playerGroup.position.x = b.maxX + playerRadius;
            else if (m === dTop) this.playerGroup.position.z = b.minZ - playerRadius;
            else this.playerGroup.position.z = b.maxZ + playerRadius;
          }
        }
      }
    }

    // Limb animation (Idle, Walk, Q-Sprint, Combat Punch)
    if (this.playerModel && this.bones) {
      this.playerModel.position.y = 0;

      if (this.attackSwingTimer > 0) {
        const t = this.attackSwingTimer / 0.24;
        const punchAngle = Math.sin(t * Math.PI) * 1.65;
        const activeArm = this.punchHand === 0 ? this.bones.rightArm : this.bones.leftArm;
        const activeAxis = this.punchHand === 0 ? this.bones.rightArmSwingAxis : this.bones.leftArmSwingAxis;
        const activeDown = this.punchHand === 0 ? this.bones.rightArmDown : this.bones.leftArmDown;
        if (activeArm) {
          const punchQ = new THREE.Quaternion().setFromAxisAngle(activeAxis, punchAngle);
          activeArm.bone.quaternion.copy(activeArm.rest).multiply(activeDown).multiply(punchQ);
        }
        if (this.bones.spine) {
          const twist = (this.punchHand === 0 ? 1 : -1) * Math.sin(t * Math.PI) * 0.35;
          const twistQ = new THREE.Quaternion().setFromAxisAngle(this.bones.spineTwistAxis, twist);
          this.bones.spine.bone.quaternion.copy(this.bones.spine.rest).multiply(twistQ);
        }
      } else if (isMoving) {
        const freq = isSprinting ? 14.5 : 8.5;
        const dir = forward < 0 ? -1 : 1;
        const swing = Math.sin(elapsed * freq) * dir;
        const legAmp = isSprinting ? 0.85 : 0.48;
        const armAmp = isSprinting ? 0.92 : 0.45;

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
          const kneeQ = new THREE.Quaternion().setFromAxisAngle(this.bones.leftKneeAxis, Math.max(0, swing) * (isSprinting ? 0.9 : 0.6));
          this.bones.leftLeg.bone.quaternion.copy(this.bones.leftLeg.rest).multiply(kneeQ);
        }
        if (this.bones.rightLeg) {
          const kneeQ = new THREE.Quaternion().setFromAxisAngle(this.bones.rightKneeAxis, Math.max(0, -swing) * (isSprinting ? 0.9 : 0.6));
          this.bones.rightLeg.bone.quaternion.copy(this.bones.rightLeg.rest).multiply(kneeQ);
        }
        if (this.bones.spine) {
          const leanQ = new THREE.Quaternion().setFromAxisAngle(this.bones.spineAxis, isSprinting ? -0.26 : -0.07);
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

    const distToNpc = Math.hypot(
      this.playerGroup.position.x - QUEST_NPC_POS.x,
      this.playerGroup.position.z - QUEST_NPC_POS.z
    );
    const nearNpc = distToNpc < 4.2;
    if (nearNpc !== this.wasNearQuestNpc) {
      this.wasNearQuestNpc = nearNpc;
      this.onNearQuestNpc(nearNpc);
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
    ctx.arc(cx, cy, (ISLAND_RADIUS - 4.0) * scale, 0, Math.PI * 2);
    ctx.fill();

    // Raised center mound
    ctx.fillStyle = '#5fb052';
    ctx.beginPath();
    ctx.arc(cx, cy, 11 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Treasure chests (gold squares)
    ctx.fillStyle = '#f59e0b';
    for (const c of this.chests) {
      if (!c.active) continue;
      ctx.fillRect(cx + c.x * scale - 2, cy + c.z * scale - 2, 4, 4);
    }

    // Enemy NPCs (red dots)
    ctx.fillStyle = '#ef4444';
    for (const e of this.enemies) {
      if (!e.alive) continue;
      ctx.beginPath();
      ctx.arc(cx + e.group.position.x * scale, cy + e.group.position.z * scale, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Quest NPC (cyan/yellow dot)
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(cx + QUEST_NPC_POS.x * scale, cy + QUEST_NPC_POS.z * scale, 3.5, 0, Math.PI * 2);
    ctx.fill();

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
    this._updateWorldAndEnemies(delta);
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
