import * as THREE from 'three';
import { loadCharacterModel } from './avatarPreview.js';
import { preloadPirateAssets, instantiateProp } from './pirateAssets.js';
import { ENEMY_ARCHETYPES } from './rpgSystem.js';
import { playClickSound, playCollectSound, playDeathSound, playLevelUpSound, playRespawnSound } from './sound.js';

const ISLAND_RADIUS = 200;
export const SPAWN_POINT = { x: 0, y: 0, z: 6 };
const QUEST_NPC_POS = { x: 0, z: -10 };
const RENDER_DISTANCE = 150;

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
    this.onLevelUp = options.onLevelUp || (() => {});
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
    this.cameraDist = 7.0;

    this.playerGroup = new THREE.Group();
    this.playerModel = null;
    this.bones = null;
    this.velocityY = 0;
    this.isGrounded = true;
    this.jumpsRemaining = 2;
    this.doubleJumpSpinTimer = 0;

    this.isDead = false;
    this.deathTimer = 0;
    this.combatSelected = false;
    this.attackCooldown = 0;
    this.attackSwingTimer = 0;
    this.zCooldown = 0;
    this.xCooldown = 0;
    this.smashRing = null;
    this.smashAnimTimer = 0;
    this.playerHitTimer = 0;
    this.punchHand = 0;

    // 2-charge Q sprint burst system (uses 20 Energy per burst)
    this.sprintCharges = 2;
    this.sprintBurstTimer = 0;
    this.sprintRechargeTimer = 0;

    this.wasNearQuestNpc = false;

    const derived = this.progression.getDerived();
    this.health = derived.maxHealth;
    this.energy = derived.maxEnergy;

    this.chests = [];
    this.colliders = [];
    this.boxColliders = [];
    this.houseBoxes = [];
    this.cullableProps = [];
    this.enemies = [];
    this.groundMeshes = [];
    this.waterY = -0.5;
    this.groundRaycaster = new THREE.Raycaster();
    this.rayOrigin = new THREE.Vector3();
    this.rayDown = new THREE.Vector3(0, -1, 0);
    this.lastGroundX = Infinity;
    this.lastGroundZ = Infinity;
    this.cachedGroundY = 0.5;

    this.questNpcGroup = null;
    this.questMarker = null;
    this.levelUpRing = null;
    this.levelUpAnimTimer = 0;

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
    this.scene.fog = new THREE.FogExp2(0x88c8f2, 0.0035);

    this.camera = new THREE.PerspectiveCamera(58, w / h, 0.1, 520);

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
    sun.position.set(60, 90, 45);
    this.scene.add(sun);

    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.65, 16),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3 })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.02;
    this.playerGroup.add(shadowDisc);

    // 3D Level-up golden ring effect
    this.levelUpRing = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.45, 28),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0 })
    );
    this.levelUpRing.rotation.x = -Math.PI / 2;
    this.levelUpRing.position.y = 0.15;
    this.levelUpRing.visible = false;
    this.playerGroup.add(this.playerGroup ? this.levelUpRing : this.levelUpRing);

    this.smashRing = new THREE.Mesh(
      new THREE.RingGeometry(1.2, 2.0, 28),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0 })
    );
    this.smashRing.rotation.x = -Math.PI / 2;
    this.smashRing.position.y = 0.18;
    this.smashRing.visible = false;
    this.playerGroup.add(this.smashRing);

    this.scene.add(this.playerGroup);
    this.playerGroup.position.set(SPAWN_POINT.x, 0.5, SPAWN_POINT.z);
  }

  _getGroundHeight(x, z, force = false) {
    if (this.groundMeshes.length === 0) return 0.5;
    if (!force && Math.abs(x - this.lastGroundX) < 0.05 && Math.abs(z - this.lastGroundZ) < 0.05) {
      return this.cachedGroundY;
    }
    this.rayOrigin.set(x, 100, z);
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

  _isInsideBoxCollider(x, z, margin = 0.8) {
    for (const b of this.boxColliders) {
      if (x >= b.minX - margin && x <= b.maxX + margin && z >= b.minZ - margin && z <= b.maxZ + margin) {
        return true;
      }
    }
    return false;
  }

  /**
   * Finds a guaranteed on-land point (above water) and optionally outside obstacles.
   */
  _findSafeLandPoint(targetX, targetZ, avoidObstacles = true) {
    for (let step = 0; step <= 16; step++) {
      const t = 1 - step * 0.06;
      const x = targetX * t;
      const z = targetZ * t;
      this.rayOrigin.set(x, 100, z);
      this.groundRaycaster.set(this.rayOrigin, this.rayDown);
      const hits = this.groundRaycaster.intersectObjects(this.groundMeshes, false);
      if (hits.length > 0 && hits[0].point.y > this.waterY + 0.35) {
        if (!avoidObstacles || !this._isInsideBoxCollider(x, z, 0.9)) {
          return { x, y: hits[0].point.y, z };
        }
      }
    }
    const fallbackY = this._getGroundHeight(0, 0, true);
    return { x: 0, y: fallbackY, z: 0 };
  }

  _buildOceanBackdrop() {
    const ocean = new THREE.Mesh(
      new THREE.CircleGeometry(650, 36),
      new THREE.MeshBasicMaterial({ color: 0x0b5d7a })
    );
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -0.6;
    this.scene.add(ocean);
  }

  _setupCustomIsland(islandScene) {
    if (!islandScene) return;
    const island = islandScene.clone(true);
    const box = new THREE.Box3().setFromObject(island);
    const size = new THREE.Vector3();
    box.getSize(size);
    const maxSpan = Math.max(size.x, size.z) || 1;
    // Scale island up to 420m so houses are ~7-8m tall compared to the 2.2m character
    const scale = 420 / maxSpan;
    island.scale.setScalar(scale);

    island.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(island);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);
    island.position.set(-center.x, -scaledBox.min.y - 0.8, -center.z);
    island.updateMatrixWorld(true);

    // Exclude cube/cylinder road props; only true structures/fences/trees get hitboxes
    const obstaclePrefixes = ['house', 'mill', 'fence', 'tree', 'mast', 'shops'];

    island.traverse((obj) => {
      const name = (obj.name || '').toLowerCase();

      if (obj.isMesh) {
        obj.castShadow = false;
        obj.receiveShadow = false;
        if (name.includes('water')) {
          this.waterY = new THREE.Box3().setFromObject(obj).max.y;
          return;
        }
        if (name.startsWith('island') || name.startsWith('port')) {
          this.groundMeshes.push(obj);
          return;
        }
      }

      // Detect Quest marker / pad inside the island GLB
      if (name.startsWith('quests') && !name.includes('material')) {
        const qb = new THREE.Box3().setFromObject(obj);
        const qc = new THREE.Vector3();
        qb.getCenter(qc);
        QUEST_NPC_POS.x = qc.x;
        QUEST_NPC_POS.z = qc.z;
      }

      const isObstacle = obstaclePrefixes.some((p) => name.startsWith(p));
      if (isObstacle && !name.includes('material')) {
        const b = new THREE.Box3().setFromObject(obj);
        const w = b.max.x - b.min.x;
        const d = b.max.z - b.min.z;
        const h = b.max.y - b.min.y;
        // Shrink AABB slightly (0.35m inset) so roads and walkways stay completely clear
        const inset = 0.35;
        if (h > 0.6 && w > 0.8 && d > 0.8 && w < 60 && d < 60) {
          const collider = {
            minX: b.min.x + inset,
            maxX: b.max.x - inset,
            minZ: b.min.z + inset,
            maxZ: b.max.z - inset,
            maxY: b.max.y,
          };
          if (collider.minX < collider.maxX && collider.minZ < collider.maxZ) {
            this.boxColliders.push(collider);
            if (name.startsWith('house')) {
              this.houseBoxes.push(collider);
            }
          }
        }
      }
    });

    this.scene.add(island);

    const spawnPt = this._findSafeLandPoint(SPAWN_POINT.x, SPAWN_POINT.z, true);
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
      this._spawnHiddenChests(assets);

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

  _spawnHiddenChests(assets) {
    // Hide chests behind houses on solid land
    const candidates = [];
    for (const h of this.houseBoxes.slice(0, 6)) {
      const cx = (h.minX + h.maxX) / 2;
      const cz = h.minZ - 2.2;
      candidates.push([cx, cz, Math.PI]);
    }
    if (candidates.length === 0) {
      candidates.push([-24, -18, 0.4], [24, -18, -0.4], [-36, 16, 1.2], [36, 16, -1.2]);
    }

    candidates.forEach(([tx, tz, rotY]) => {
      const pt = this._findSafeLandPoint(tx, tz, false);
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
        rewardCoins: 75,
      });
    });
  }

  _createQuestSignSprite() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 160);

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

    const pt = this._findSafeLandPoint(QUEST_NPC_POS.x, QUEST_NPC_POS.z, false);
    QUEST_NPC_POS.x = pt.x;
    QUEST_NPC_POS.z = pt.z;

    const group = new THREE.Group();
    group.position.set(pt.x, pt.y, pt.z);
    group.rotation.y = Math.atan2(SPAWN_POINT.x - pt.x, SPAWN_POINT.z - pt.z);
    group.add(model);
    group.updateMatrixWorld(true);
    const bones = this._setupRigBones(model);
    if (bones.leftArm) bones.leftArm.bone.quaternion.copy(bones.leftArm.rest).multiply(bones.leftArmDown);
    if (bones.rightArm) bones.rightArm.bone.quaternion.copy(bones.rightArm.rest).multiply(bones.rightArmDown);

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
    this.colliders.push({ x: pt.x, z: pt.z, radius: 0.65 });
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

    const pt = this._findSafeLandPoint(tx, tz, true);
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
      hitTimer: 0,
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

  triggerLevelUpEffect(newLevel) {
    this.levelUpAnimTimer = 1.25;
    if (this.levelUpRing) {
      this.levelUpRing.visible = true;
      this.levelUpRing.scale.setScalar(1);
    }
    playLevelUpSound();
    this.onLevelUp(newLevel);
  }

  _damageEnemiesInRadius(cx, cz, radius, dmg) {
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      const dx = enemy.group.position.x - cx;
      const dz = enemy.group.position.z - cz;
      const dy = Math.abs(enemy.group.position.y - this.playerGroup.position.y);
      if (Math.hypot(dx, dz) <= radius && dy < 2.6) {
        enemy.hp = Math.max(0, enemy.hp - dmg);
        enemy.hitTimer = 0.22;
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

  performAttack() {
    if (!this.isReady || this.isDead || !this.combatSelected || this.attackCooldown > 0) return;
    this.attackCooldown = 0.34;
    this.attackSwingTimer = 0.24;
    this.punchHand = 1 - this.punchHand;
    playClickSound();

    const hitX = this.playerGroup.position.x - Math.sin(this.playerYaw) * 1.1;
    const hitZ = this.playerGroup.position.z - Math.cos(this.playerYaw) * 1.1;
    const dmg = this.progression.getDerived().attackDamage;
    this._damageEnemiesInRadius(hitX, hitZ, 3.05, dmg);
  }

  performSkillZ() {
    if (!this.isReady || this.isDead || !this.combatSelected || this.zCooldown > 0) return;
    if (this.progression.combatMastery < 1 || this.energy < 15) return;
    this.zCooldown = 2.5;
    this.energy -= 15;
    this.attackSwingTimer = 0.28;
    playClickSound();

    // Quick Tackle forward dash
    this.playerGroup.position.x -= Math.sin(this.playerYaw) * 4.2;
    this.playerGroup.position.z -= Math.cos(this.playerYaw) * 4.2;
    const dmg = Math.round(this.progression.getDerived().attackDamage * 1.6);
    this._damageEnemiesInRadius(this.playerGroup.position.x, this.playerGroup.position.z, 3.4, dmg);
  }

  performSkillX() {
    if (!this.isReady || this.isDead || !this.combatSelected || this.xCooldown > 0) return;
    if (this.progression.combatMastery < 20 || this.energy < 25) return;
    this.xCooldown = 4.5;
    this.energy -= 25;
    this.smashAnimTimer = 0.5;
    if (this.smashRing) {
      this.smashRing.visible = true;
      this.smashRing.scale.setScalar(1);
    }
    playClickSound();

    const dmg = Math.round(this.progression.getDerived().attackDamage * 2.4);
    this._damageEnemiesInRadius(this.playerGroup.position.x, this.playerGroup.position.z, 5.2, dmg);
  }

  respawn() {
    if (this.isDead) return;
    this.isDead = true;
    this.deathTimer = 0.55;
    this.health = 0;
    playDeathSound();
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
      combatMastery: this.progression.combatMastery,
    });
  }

  _triggerJump() {
    if (!this.isReady || this.isDead || this.jumpsRemaining <= 0) return;
    const isSecondJump = !this.isGrounded && this.jumpsRemaining === 1;
    this.velocityY = isSecondJump ? 9.6 : 8.8;
    this.isGrounded = false;
    this.jumpsRemaining -= 1;
    if (isSecondJump) {
      this.doubleJumpSpinTimer = 0.45;
      playClickSound();
    }
  }

  _triggerQSprint() {
    if (!this.isReady || this.isDead) return;
    const energyCost = 20;
    if (this.sprintCharges > 0 && this.energy >= energyCost) {
      this.sprintCharges -= 1;
      this.energy -= energyCost;
      this.sprintBurstTimer = 0.65;
      playClickSound();
    }
  }

  _bindEvents() {
    this._onKeyDown = (e) => {
      if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
        return;
      }
      if (!e.repeat) {
        if (e.code === 'Space') this._triggerJump();
        if (e.code === 'KeyQ') this._triggerQSprint();
        if (e.code === 'KeyF') this.performAttack();
        if (e.code === 'KeyZ') this.performSkillZ();
        if (e.code === 'KeyX') this.performSkillX();
      }
      this.keys.add(e.code);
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
          enemy.group.position.set(enemy.spawnX, this._getGroundHeight(enemy.spawnX, enemy.spawnZ, true), enemy.spawnZ);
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

      if (enemy.hitTimer > 0) {
        enemy.hitTimer -= delta;
        enemy.group.rotation.z = Math.sin(enemy.hitTimer * 35) * 0.16;
      } else {
        enemy.group.rotation.z = 0;
      }

      if (enemy.attackTimer > 0) enemy.attackTimer -= delta;

      if (!this.isDead && dist < 8.5 && Math.abs(this.playerGroup.position.y - enemy.group.position.y) < 3.0) {
        enemy.group.rotation.y = Math.atan2(dx, dz);
        if (dist > 1.8) {
          const moveSpeed = 3.5 * delta;
          enemy.group.position.x += (dx / dist) * moveSpeed;
          enemy.group.position.z += (dz / dist) * moveSpeed;
          enemy.group.position.y = this._getGroundHeight(enemy.group.position.x, enemy.group.position.z, true);
        }

        if (dist <= 2.2 && enemy.attackTimer <= 0) {
          enemy.attackTimer = 1.1;
          this.playerHitTimer = 0.25;
          const mitigated = Math.max(1, enemy.damage - Math.floor(derived.defense * 0.25));
          this.health = Math.max(0, this.health - mitigated);
          if (this.health <= 0) {
            this.respawn();
          }
        }
      }
    }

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
      if (dist < 2.1) {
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
    if (this.zCooldown > 0) this.zCooldown -= delta;
    if (this.xCooldown > 0) this.xCooldown -= delta;
    if (this.playerHitTimer > 0) this.playerHitTimer -= delta;

    if (this.smashAnimTimer > 0 && this.smashRing) {
      this.smashAnimTimer -= delta;
      const sp = 1 - this.smashAnimTimer / 0.5;
      this.smashRing.scale.setScalar(1 + sp * 3.5);
      this.smashRing.material.opacity = Math.max(0, 1 - sp);
      if (this.smashAnimTimer <= 0) this.smashRing.visible = false;
    }

    // Level-up 3D ring animation
    if (this.levelUpAnimTimer > 0 && this.levelUpRing) {
      this.levelUpAnimTimer -= delta;
      const p = 1 - this.levelUpAnimTimer / 1.25;
      this.levelUpRing.scale.setScalar(1 + p * 3.2);
      this.levelUpRing.material.opacity = Math.max(0, 1 - p);
      if (this.levelUpAnimTimer <= 0) {
        this.levelUpRing.visible = false;
      }
    }

    // Q Sprint burst timer & 2-charge recharge
    if (this.sprintBurstTimer > 0) {
      this.sprintBurstTimer -= delta;
    }
    if (this.sprintCharges < 2) {
      this.sprintRechargeTimer += delta;
      if (this.sprintRechargeTimer >= 2.2) {
        this.sprintRechargeTimer = 0;
        this.sprintCharges += 1;
      }
    }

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
        this.jumpsRemaining = 2;
        const spawnY = this._getGroundHeight(SPAWN_POINT.x, SPAWN_POINT.z, true);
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
    const isSprinting = this.sprintBurstTimer > 0 && forward >= 0;

    if (!isSprinting) {
      this.energy = Math.min(derived.maxEnergy, this.energy + 12 * delta);
    }

    this.playerGroup.rotation.y = this.playerYaw;

    // Normal movement is Run (8.5); Q Sprint burst boosts to 17.5
    const moveForward = isSprinting && forward === 0 ? 1 : forward;
    if (moveForward !== 0) {
      const speed = isSprinting ? 17.5 : moveForward < 0 ? 5.2 : 8.5;
      this.playerGroup.position.x -= Math.sin(this.playerYaw) * moveForward * speed * delta;
      this.playerGroup.position.z -= Math.cos(this.playerYaw) * moveForward * speed * delta;

      const r = Math.hypot(this.playerGroup.position.x, this.playerGroup.position.z);
      const maxR = ISLAND_RADIUS - 2;
      if (r > maxR) {
        this.playerGroup.position.x *= maxR / r;
        this.playerGroup.position.z *= maxR / r;
      }

      const playerRadius = 0.42;
      const py = this.playerGroup.position.y;
      for (const b of this.boxColliders) {
        // Allow jumping over fences and low obstacles!
        if (py >= b.maxY - 0.15) continue;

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

    // Limb & body animations (Double jump flip, Hit flinch, Combat punch, Q Sprint, Run, Idle)
    if (this.playerModel && this.bones) {
      this.playerModel.position.y = 0;

      if (this.doubleJumpSpinTimer > 0) {
        this.doubleJumpSpinTimer -= delta;
        const p = Math.max(0, this.doubleJumpSpinTimer / 0.45);
        this.playerModel.rotation.x = (1 - p) * Math.PI * 2;
      } else if (this.playerHitTimer > 0) {
        this.playerModel.rotation.x = -0.18;
        this.playerModel.rotation.z = Math.sin(this.playerHitTimer * 40) * 0.14;
      } else {
        this.playerModel.rotation.x = 0;
        this.playerModel.rotation.z = 0;
      }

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
      } else if (isMoving || isSprinting) {
        const freq = isSprinting ? 16.5 : 10.5;
        const dir = moveForward < 0 ? -1 : 1;
        const swing = Math.sin(elapsed * freq) * dir;
        const legAmp = isSprinting ? 0.92 : 0.62;
        const armAmp = isSprinting ? 1.0 : 0.62;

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
          const kneeQ = new THREE.Quaternion().setFromAxisAngle(this.bones.leftKneeAxis, Math.max(0, swing) * (isSprinting ? 1.05 : 0.72));
          this.bones.leftLeg.bone.quaternion.copy(this.bones.leftLeg.rest).multiply(kneeQ);
        }
        if (this.bones.rightLeg) {
          const kneeQ = new THREE.Quaternion().setFromAxisAngle(this.bones.rightKneeAxis, Math.max(0, -swing) * (isSprinting ? 1.05 : 0.72));
          this.bones.rightLeg.bone.quaternion.copy(this.bones.rightLeg.rest).multiply(kneeQ);
        }
        if (this.bones.spine) {
          const leanQ = new THREE.Quaternion().setFromAxisAngle(this.bones.spineAxis, isSprinting ? -0.32 : -0.12);
          this.bones.spine.bone.quaternion.copy(this.bones.spine.rest).multiply(leanQ);
        }
      } else {
        this._applyIdlePose(elapsed);
      }
    }

    const groundY = this._getGroundHeight(this.playerGroup.position.x, this.playerGroup.position.z);

    if (!this.isGrounded) {
      this.velocityY -= 22 * delta;
      this.playerGroup.position.y += this.velocityY * delta;
      if (this.playerGroup.position.y <= groundY) {
        this.playerGroup.position.y = groundY;
        this.velocityY = 0;
        this.isGrounded = true;
        this.jumpsRemaining = 2;
      }
    } else {
      this.playerGroup.position.y = groundY;
      this.jumpsRemaining = 2;
    }

    const distToNpc = Math.hypot(
      this.playerGroup.position.x - QUEST_NPC_POS.x,
      this.playerGroup.position.z - QUEST_NPC_POS.z
    );
    const nearNpc = distToNpc < 4.5;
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

    ctx.fillStyle = '#458b3c';
    ctx.beginPath();
    ctx.arc(cx, cy, ISLAND_RADIUS * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f59e0b';
    for (const c of this.chests) {
      if (!c.active) continue;
      ctx.fillRect(cx + c.x * scale - 2, cy + c.z * scale - 2, 4, 4);
    }

    ctx.fillStyle = '#ef4444';
    for (const e of this.enemies) {
      if (!e.alive) continue;
      ctx.beginPath();
      ctx.arc(cx + e.group.position.x * scale, cy + e.group.position.z * scale, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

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
