import * as THREE from 'three';
import { loadCharacterModel } from './avatarPreview.js';
import { ProceduralCharacter } from './character/engine/proceduralCharacter.js';
import { CharacterAnimationController } from './character/engine/animationController.js';
import { detectRecommendedQuality } from './character/engine/qualityManager.js';
import { resourceCache } from './character/engine/resourceCache.js';
import { preloadPirateAssets, instantiateProp } from './pirateAssets.js';
import { ENEMY_ARCHETYPES } from './rpgSystem.js';
import {
  playClickSound,
  playCollectSound,
  playDeathSound,
  playLevelUpSound,
  playRespawnSound,
  playPunchSound,
  playHitSound,
  playSwordSlashSound,
  playDashSound,
  playJumpSound,
  playFlameSkillSound,
  playExplosionSound,
} from './sound.js';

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
    this.onDamageDealt = options.onDamageDealt || (() => {});
    this.onReady = options.onReady || (() => {});

    this.disposed = false;
    this.isReady = false;
    this.clock = new THREE.Clock();
    this.animFrameId = null;

    this.keys = new Set();
    this.touchMove = { forward: 0, turn: 0 };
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
    this.jumpsRemaining = 5;
    this.doubleJumpSpinTimer = 0;

    this.isDead = false;
    this.deathTimer = 0;
    this.combatSelected = false;
    this.attackCooldown = 0;
    this.attackSwingTimer = 0;
    this.comboStep = 0;
    this.comboResetTimer = 0;
    this.zCooldown = 0;
    this.xCooldown = 0;
    this.portalDashCooldown = 0;
    this.portalDashMaxCd = 2.5;
    this.selectedFruitId = 'rocket';
    this.smashRing = null;
    this.smashAnimTimer = 0;
    this.playerHitTimer = 0;
    this.punchHand = 0;
    this.cameraShakeTimer = 0;
    this.cameraShakeIntensity = 0;
    this.vfxEffects = [];
    this.projectiles = [];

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
    this._tmpNormal = new THREE.Vector3();
    this.lastGroundX = Infinity;
    this.lastGroundZ = Infinity;
    this.cachedGroundY = 0.5;

    this.questNpcGroup = null;
    this.questMarker = null;
    this.npcs = []; // { id, type, name, group, x, z, radius }
    this.landmarks = { shops: [], ports: [], mills: [], ships: [] };
    this.homePoint = null;
    this.boats = [];
    this.activeBoat = null;
    this.activePortal = null;
    this.oceanTex = null;
    this.jungleIslandCenter = { x: 480, z: -260, radius: 140 };
    this.marineFortCenter = { x: -460, z: -280, radius: 145 };
    this.nearNpc = null;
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

    const quality = detectRecommendedQuality();
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({
      antialias: quality !== 'LOW',
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'LOW' ? 1.0 : 1.25));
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

  _getGroundHeight(x, z, force = false, maxStepY = Infinity) {
    if (this.groundMeshes.length === 0) return 0.5;
    if (!force && Math.abs(x - this.lastGroundX) < 0.05 && Math.abs(z - this.lastGroundZ) < 0.05) {
      return this.cachedGroundY;
    }
    this.rayOrigin.set(x, 220, z);
    this.groundRaycaster.set(this.rayOrigin, this.rayDown);
    const hits = this.groundRaycaster.intersectObjects(this.groundMeshes, false);
    let y = this.waterY;
    const checkSlope = Number.isFinite(maxStepY);
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (h.point.y > maxStepY) continue;
      if (checkSlope && h.face) {
        this._tmpNormal.copy(h.face.normal).transformDirection(h.object.matrixWorld);
        if (Math.abs(this._tmpNormal.y) < 0.45) continue;
      }
      y = h.point.y;
      break;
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
    const tex = resourceCache.getTexture('ocean_anime_sea_v2', () => {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, '#0284c7');
      grad.addColorStop(0.5, '#0369a1');
      grad.addColorStop(1, '#0284c7');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);

      // Stylized anime ocean swells & foam highlights
      ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
      for (let y = 12; y < 256; y += 36) {
        ctx.beginPath();
        ctx.ellipse((y * 2) % 256, y, 46, 10, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (let y = 24; y < 256; y += 44) {
        const x = (y * 3) % 200 + 20;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + 24, y - 7, x + 48, y);
        ctx.stroke();
      }
      const t = new THREE.CanvasTexture(canvas);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(95, 95);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    });
    this.oceanTex = tex;
    const ocean = new THREE.Mesh(
      new THREE.CircleGeometry(1400, 48),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -0.6;
    this.scene.add(ocean);
  }

  _setupMarineFortGlb(marineScene) {
    if (!marineScene) return;
    marineScene.position.set(0, 0, 0);
    marineScene.scale.setScalar(1);
    marineScene.rotation.set(0, 0, 0);
    marineScene.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(marineScene);
    const size = new THREE.Vector3();
    box.getSize(size);
    const maxHoriz = Math.max(size.x, size.z) || 1;
    const uniformScale = 290 / maxHoriz;
    marineScene.scale.setScalar(uniformScale);
    marineScene.updateMatrixWorld(true);

    const scaledBox = new THREE.Box3().setFromObject(marineScene);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);

    marineScene.position.set(
      this.marineFortCenter.x - center.x,
      -scaledBox.min.y - 1.2,
      this.marineFortCenter.z - center.z
    );
    marineScene.updateMatrixWorld(true);

    marineScene.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = false;
        obj.receiveShadow = false;
        obj.frustumCulled = true;
        this.groundMeshes.push(obj);
      }
    });

    this.marineFortRoot = marineScene;
    this.scene.add(marineScene);
  }

  _setupJungleGlb(jungleScene) {
    if (!jungleScene) return;
    jungleScene.position.set(0, 0, 0);
    jungleScene.scale.setScalar(1);
    jungleScene.rotation.set(0, 0, 0);
    jungleScene.updateMatrixWorld(true);

    // Preserve original proportions and orientation; scale uniformly to island size
    const box = new THREE.Box3().setFromObject(jungleScene);
    const size = new THREE.Vector3();
    box.getSize(size);
    const maxHoriz = Math.max(size.x, size.z) || 1;
    const uniformScale = 280 / maxHoriz;
    jungleScene.scale.setScalar(uniformScale);
    jungleScene.updateMatrixWorld(true);

    const scaledBox = new THREE.Box3().setFromObject(jungleScene);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);

    // Position at Jungle Island coordinates, preserving original orientation
    jungleScene.position.set(
      this.jungleIslandCenter.x - center.x,
      -scaledBox.min.y - 1.2,
      this.jungleIslandCenter.z - center.z
    );
    jungleScene.updateMatrixWorld(true);

    jungleScene.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = false;
        obj.receiveShadow = false;
        obj.frustumCulled = true;
        this.groundMeshes.push(obj);
      }
    });

    this.jungleRoot = jungleScene;
    this.scene.add(jungleScene);
  }

  _setupCustomIsland(islandScene) {
    if (!islandScene) return;
    islandScene.position.set(0, 0, 0);
    islandScene.scale.setScalar(1);
    islandScene.updateMatrixWorld(true);
    const island = islandScene;
    this.islandRoot = island;
    const box = new THREE.Box3().setFromObject(island);
    const size = new THREE.Vector3();
    box.getSize(size);
    const maxSpan = Math.max(size.x, size.z) || 1;
    // Scale island up to 560m so buildings and doors match the 2.2m character scale
    const scale = 560 / maxSpan;
    island.scale.setScalar(scale);

    island.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(island);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);
    island.position.set(-center.x, -scaledBox.min.y - 0.8, -center.z);
    island.updateMatrixWorld(true);

    // Exclude cube/cylinder road props; structures/fences/trees/rocks get hitboxes
    const obstaclePrefixes = ['house', 'mill', 'fence', 'tree', 'mast', 'shops', 'rock', 'stone', 'boulder'];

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

      // Detect Quest marker / pad & landmarks inside the island GLB
      if (name.startsWith('quests') && !name.includes('material')) {
        const qb = new THREE.Box3().setFromObject(obj);
        const qc = new THREE.Vector3();
        qb.getCenter(qc);
        QUEST_NPC_POS.x = qc.x;
        QUEST_NPC_POS.z = qc.z;
      }
      if (!name.includes('material')) {
        if (obj.parent && (obj.parent.name || '').toLowerCase() === 'shops') {
          const b = new THREE.Box3().setFromObject(obj);
          const c = new THREE.Vector3();
          b.getCenter(c);
          if (!this.landmarks.shops.some((s) => Math.hypot(s.x - c.x, s.z - c.z) < 8)) {
            this.landmarks.shops.push({ x: c.x, z: c.z });
          }
        } else if (name.startsWith('port') || name.includes('bridge')) {
          const b = new THREE.Box3().setFromObject(obj);
          const c = new THREE.Vector3();
          b.getCenter(c);
          this.landmarks.ports.push({ x: c.x, z: c.z });
        } else if (name.startsWith('mill')) {
          const b = new THREE.Box3().setFromObject(obj);
          const c = new THREE.Vector3();
          b.getCenter(c);
          this.landmarks.mills.push({ x: c.x, z: c.z });
        } else if (name.startsWith('mast') || name.includes('ship') || name.includes('wreck')) {
          const b = new THREE.Box3().setFromObject(obj);
          const c = new THREE.Vector3();
          b.getCenter(c);
          this.landmarks.ships.push({ x: c.x, z: c.z });
        }
      }

      const isObstacle = obstaclePrefixes.some((p) => name.startsWith(p))
        || name.includes('rock') || name.includes('stone') || name.includes('cliff') || name.includes('boulder');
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
    this.cachedGroundY = spawnPt.y;
    this.lastGroundX = spawnPt.x;
    this.lastGroundZ = spawnPt.z;
    this.isGrounded = true;
  }

  async _loadAllWorldAssets() {
    try {
      const isProcedural = Boolean(this.avatar && this.avatar.body && this.avatar.colors);
      const [playerResult, assets] = await Promise.all([
        isProcedural ? Promise.resolve(null) : loadCharacterModel(this.avatar),
        preloadPirateAssets(),
      ]);
      if (this.disposed) return;

      if (isProcedural) {
        this.proceduralPlayer = new ProceduralCharacter(this.avatar, detectRecommendedQuality());
        this.playerModel = this.proceduralPlayer.root;
        this.playerModel.rotation.y = Math.PI;
        this.playerGroup.add(this.playerModel);
        this.playerAnimCtrl = new CharacterAnimationController(this.proceduralPlayer.rig);
        this.playerAnimCtrl.setState('idle');
      } else {
        this.playerModel = playerResult.model;
        this.playerModel.rotation.y = Math.PI;
        this.playerGroup.add(this.playerModel);
        this.playerGroup.updateMatrixWorld(true);
        this.bones = this._setupRigBones(this.playerModel);
        this._applyIdlePose(0);
      }

      this._setupCustomIsland(assets.island);
      this._setupJungleGlb(assets.jungle);
      this._setupMarineFortGlb(assets.marineFort);
      this._spawnHiddenChests(assets);

      await Promise.all([
        this._spawnQuestNpc(),
        this._spawnTownNpcs(),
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

  _createNpcSignSprite(title, symbol = '?', accentColor = '#facc15') {
    const key = `npc_sign_${title}_${symbol}_${accentColor}`;
    const tex = resourceCache.getTexture(key, () => {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 148;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, 256, 148);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.beginPath();
      ctx.arc(128, 46, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.fillStyle = accentColor;
      ctx.font = '900 44px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(symbol, 128, 48);

      ctx.fillStyle = accentColor;
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 5;
      ctx.font = '900 26px sans-serif';
      ctx.strokeText(title, 128, 114);
      ctx.fillText(title, 128, 114);

      const t = new THREE.CanvasTexture(canvas);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    });
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(2.0, 1.15, 1);
    sprite.position.y = 3.15;
    return sprite;
  }

  _createEnemyNameSprite(name, level, color = '#f87171') {
    const label = `${name} [Lv ${level}]`;
    const key = `enemy_name_${label}_${color}`;
    const tex = resourceCache.getTexture(key, () => {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 56;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, 256, 56);
      ctx.font = '900 23px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 5;
      ctx.strokeText(label, 128, 28);
      ctx.fillStyle = color;
      ctx.fillText(label, 128, 28);
      const t = new THREE.CanvasTexture(canvas);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    });
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(2.2, 0.48, 1);
    sprite.position.y = 2.92;
    return sprite;
  }

  async _spawnQuestNpc() {
    const npcProc = new ProceduralCharacter({
      name: 'Quest Giver',
      face: { eyes: 'eyes_anime', eyeColor: '#0284C7', mouth: 'mouth_smile', mouthColor: '#7F1D1D' },
      hair: { style: 'hair_pirate', color: '#1E293B' },
      clothing: {
        shirt: 'shirt_pirate_coat',
        shirtColor: '#0284C7',
        shirtAccent: '#FACC15',
        pants: 'pants_pirate',
        pantsColor: '#0F172A',
        pantsAccent: '#38BDF8',
        shoes: 'shoes_captain_boots',
        shoesColor: '#0F172A',
        shoesAccent: '#FACC15',
      },
      accessories: [{ id: 'acc_captain_cap', color: '#F8FAFC' }],
    }, this.quality);
    if (this.disposed) {
      npcProc.dispose();
      return;
    }

    // Place Quest NPC in open space in front of the quest marker toward spawn, never inside a rock/obstacle
    const dirX = SPAWN_POINT.x - QUEST_NPC_POS.x;
    const dirZ = SPAWN_POINT.z - QUEST_NPC_POS.z;
    const dirLen = Math.hypot(dirX, dirZ) || 1;
    const openX = QUEST_NPC_POS.x + (dirX / dirLen) * 3.8;
    const openZ = QUEST_NPC_POS.z + (dirZ / dirLen) * 3.8;
    const pt = this._findSafeLandPoint(openX, openZ, true);
    QUEST_NPC_POS.x = pt.x;
    QUEST_NPC_POS.z = pt.z;

    const group = new THREE.Group();
    group.position.set(pt.x, pt.y, pt.z);
    group.rotation.y = Math.atan2(SPAWN_POINT.x - pt.x, SPAWN_POINT.z - pt.z);
    group.add(npcProc.root);
    this.questNpcProc = npcProc;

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

    const marker = this._createNpcSignSprite('Village Chief', '?', '#facc15');
    group.add(marker);

    this.scene.add(group);
    this.questNpcGroup = group;
    this.questMarker = marker;
    this.npcs.push({ id: 'village_chief', type: 'quest', name: 'Village Chief', group, x: pt.x, z: pt.z });
    this.colliders.push({ x: pt.x, z: pt.z, radius: 0.65 });
  }

  _findMarineInteriorPoint(tx, tz) {
    const targets = this.marineFortRoot ? [this.marineFortRoot] : this.groundMeshes;
    const offsets = [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8], [14, 14], [-14, -14]];
    for (const [ox, oz] of offsets) {
      const x = tx + ox;
      const z = tz + oz;
      this.rayOrigin.set(x, 220, z);
      this.groundRaycaster.set(this.rayOrigin, this.rayDown);
      const hits = this.groundRaycaster.intersectObjects(targets, true);
      for (let i = hits.length - 1; i >= 0; i--) {
        const h = hits[i];
        if (h.point.y > this.waterY + 0.5 && h.point.y < this.waterY + 9.5) {
          return { x, y: h.point.y, z };
        }
      }
    }
    return { x: tx, y: this.waterY + 2.0, z: tz };
  }

  async _spawnTownNpcs() {
    const pickLandmark = (list, idx, fallback) => (list && list[idx] ? list[idx] : fallback);
    const s0 = pickLandmark(this.landmarks.shops, 0, { x: -16, z: 14 });
    const s1 = pickLandmark(this.landmarks.shops, 1, { x: 16, z: 14 });
    const p0 = pickLandmark(this.landmarks.ports, 0, { x: 0, z: 54 });
    const ship0 = pickLandmark(this.landmarks.ships, 0, pickLandmark(this.landmarks.mills, 0, { x: -30, z: -38 }));

    const towardPlaza = (pt, dist = 4.2) => {
      const dx = SPAWN_POINT.x - pt.x;
      const dz = SPAWN_POINT.z - pt.z;
      const len = Math.hypot(dx, dz) || 1;
      return { x: pt.x + (dx / len) * dist, z: pt.z + (dz / len) * dist };
    };

    const specs = [
      { id: 'sword_dealer', type: 'sword', name: 'Sword Dealer', symbol: '?', color: '#38bdf8', pos: towardPlaza(s0, 4.2), shirt: 'shirt_jacket_denim', shirtColor: '#0369A1', acc: [{ id: 'acc_cutlass', color: '#E2E8F0' }] },
      { id: 'fruit_trader', type: 'fruit', name: 'Fruit Trader', symbol: '?', color: '#22c55e', pos: towardPlaza(s1, 4.2), shirt: 'shirt_pirate_coat', shirtColor: '#15803D', acc: [{ id: 'acc_cool_shades', color: '#111827' }] },
      { id: 'boat_dealer', type: 'boat', name: 'Boat Dealer', symbol: '?', color: '#38bdf8', pos: towardPlaza(p0, 6.0), shirt: 'shirt_tshirt_pirate', shirtColor: '#0284C7', acc: [{ id: 'acc_captain_cap', color: '#F8FAFC' }] },
      { id: 'home_point', type: 'home', name: 'Home Point', symbol: '?', color: '#c084fc', pos: towardPlaza(ship0, 4.8), shirt: 'shirt_hoodie', shirtColor: '#7C3AED', acc: [{ id: 'acc_gold_crown', color: '#FBBF24' }] },
    ];

    for (const sp of specs) {
      const npcProc = new ProceduralCharacter({
        name: sp.name,
        face: { eyes: 'eyes_anime', eyeColor: sp.color, mouth: 'mouth_smile', mouthColor: '#7F1D1D' },
        hair: { style: 'hair_short', color: '#1E293B' },
        clothing: { shirt: sp.shirt, shirtColor: sp.shirtColor, shirtAccent: '#FACC15', pants: 'pants_normal', pantsColor: '#0F172A', pantsAccent: '#475569', shoes: 'shoes_boots', shoesColor: '#451A03', shoesAccent: '#FACC15' },
        accessories: sp.acc,
      }, this.quality);
      if (this.disposed) {
        npcProc.dispose();
        return;
      }
      const pt = this._findSafeLandPoint(sp.pos.x, sp.pos.z, true);
      const group = new THREE.Group();
      group.position.set(pt.x, pt.y, pt.z);
      group.rotation.y = Math.atan2(SPAWN_POINT.x - pt.x, SPAWN_POINT.z - pt.z);
      group.add(npcProc.root);
      group.add(this._createNpcSignSprite(sp.name, sp.symbol, sp.color));
      this.scene.add(group);
      this.npcs.push({ id: sp.id, type: sp.type, name: sp.name, group, procChar: npcProc, x: pt.x, z: pt.z });
      this.colliders.push({ x: pt.x, z: pt.z, radius: 0.65 });
    }
  }

  setHomePoint() {
    const p = this.playerGroup.position;
    this.homePoint = { x: p.x, y: p.y, z: p.z };
    try { localStorage.setItem('fruit_hero_home_point_v1', JSON.stringify(this.homePoint)); } catch {}
    this._spawnRingVfx(p.x, p.y, p.z, 0xc084fc, 3.2, 0.5);
  }

  spawnAndBoardBoat(boatSpec = { name: 'Sloop', color: '#92400E', speed: 22 }) {
    if (this.activeBoat) {
      this.scene.remove(this.activeBoat.mesh);
      resourceCache.disposeObject(this.activeBoat.mesh);
      this.activeBoat = null;
    }
    const unitBox = resourceCache.getUnitBox();
    const hullMat = resourceCache.createPartMaterial(boatSpec.color || '#92400E', this.quality);
    const sailMat = resourceCache.createPartMaterial('#F8FAFC', this.quality);
    const boat = new THREE.Group();
    const hull = new THREE.Mesh(unitBox, hullMat); hull.scale.set(2.4, 0.7, 5.2); hull.position.set(0, 0.25, 0); boat.add(hull);
    const mast = new THREE.Mesh(unitBox, hullMat); mast.scale.set(0.22, 4.0, 0.22); mast.position.set(0, 2.2, 0.2); boat.add(mast);
    const sail = new THREE.Mesh(unitBox, sailMat); sail.scale.set(2.2, 2.4, 0.12); sail.position.set(0, 2.6, 0.35); boat.add(sail);
    const bx = this.playerGroup.position.x;
    const bz = Math.max(66, this.playerGroup.position.z + 10);
    boat.position.set(bx, this.waterY + 0.1, bz);
    this.scene.add(boat);
    this.activeBoat = { mesh: boat, speed: boatSpec.speed || 22, name: boatSpec.name };
    this.playerGroup.position.set(bx, this.waterY + 0.65, bz);
    this.isGrounded = true;
    this.velocityY = 0;
  }

  disembarkBoat() {
    if (!this.activeBoat) return;
    this.scene.remove(this.activeBoat.mesh);
    resourceCache.disposeObject(this.activeBoat.mesh);
    this.activeBoat = null;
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

  _findIslandLandPoint(tx, tz, rootObj = null) {
    const targets = rootObj ? [rootObj] : this.groundMeshes;
    const offsets = [[0, 0], [10, 0], [-10, 0], [0, 10], [0, -10], [18, 18], [-18, -18], [18, -18], [-18, 18], [28, 0], [-28, 0]];
    for (const [ox, oz] of offsets) {
      const x = tx + ox;
      const z = tz + oz;
      this.rayOrigin.set(x, 220, z);
      this.groundRaycaster.set(this.rayOrigin, this.rayDown);
      const hits = this.groundRaycaster.intersectObjects(targets, true);
      for (const h of hits) {
        if (h.point.y > this.waterY + 0.5 && h.point.y < this.waterY + 32) {
          if (!h.face || Math.abs(h.face.normal.y) >= 0.6) {
            return { x, y: h.point.y, z };
          }
        }
      }
    }
    return { x: tx, y: this.waterY + 4.0, z: tz };
  }

  _findJungleLandPoint(tx, tz) {
    return this._findIslandLandPoint(tx, tz, this.jungleRoot);
  }

  _buildMonkeyModel() {
    const unitBox = resourceCache.getUnitBox();
    const brownMat = resourceCache.createPartMaterial('#4E3222', this.quality);
    const creamMat = resourceCache.createPartMaterial('#D6C89B', this.quality);
    const grp = new THREE.Group();

    const addPart = (mat, sx, sy, sz, x, y, z) => {
      const m = new THREE.Mesh(unitBox, mat);
      m.scale.set(sx, sy, sz);
      m.position.set(x, y, z);
      grp.add(m);
      return m;
    };

    // Legs with cream feet cuffs
    addPart(brownMat, 0.34, 0.72, 0.34, -0.2, 0.44, 0);
    addPart(creamMat, 0.35, 0.1, 0.36, -0.2, 0.06, 0);
    addPart(brownMat, 0.34, 0.72, 0.34, 0.2, 0.44, 0);
    addPart(creamMat, 0.35, 0.1, 0.36, 0.2, 0.06, 0);

    // Torso with cream belly patch
    addPart(brownMat, 0.82, 0.84, 0.42, 0, 1.24, 0);
    addPart(creamMat, 0.62, 0.64, 0.04, 0, 1.22, 0.21);

    // Arms with cream paw cuffs
    addPart(brownMat, 0.3, 0.78, 0.34, -0.58, 1.25, 0);
    addPart(creamMat, 0.31, 0.11, 0.35, -0.58, 0.84, 0);
    addPart(brownMat, 0.3, 0.78, 0.34, 0.58, 1.25, 0);
    addPart(creamMat, 0.31, 0.11, 0.35, 0.58, 0.84, 0);

    // Head + round ears
    addPart(brownMat, 0.64, 0.62, 0.6, 0, 1.98, 0);
    for (const side of [-1, 1]) {
      addPart(brownMat, 0.24, 0.24, 0.12, side * 0.42, 2.02, 0);
      addPart(creamMat, 0.15, 0.15, 0.13, side * 0.42, 2.02, 0.01);
    }

    // Monkey Face Texture (cream mask, black eyes/nose, cute smile, rosy cheeks)
    const faceTex = resourceCache.getTexture('monkey_face_tex_v1', () => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, 256, 256);
      ctx.fillStyle = '#D6C89B';
      ctx.beginPath(); ctx.arc(98, 86, 48, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(158, 86, 48, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(128, 162, 74, 58, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#111827';
      ctx.beginPath(); ctx.arc(104, 86, 10, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(152, 86, 10, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(128, 118, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#F4A6B8';
      ctx.beginPath(); ctx.arc(76, 152, 20, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(180, 152, 20, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#3E2723';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(128, 146, 36, 0.18 * Math.PI, 0.82 * Math.PI); ctx.stroke();
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    });
    const faceMat = new THREE.MeshBasicMaterial({ map: faceTex, transparent: true });
    const faceMesh = new THREE.Mesh(resourceCache.getGeometry('face_plane_1', () => new THREE.PlaneGeometry(1, 1)), faceMat);
    faceMesh.scale.set(0.58, 0.56, 1);
    faceMesh.position.set(0, 1.98, 0.31);
    grp.add(faceMesh);

    return grp;
  }

  async _createEnemy(arch, tx, tz) {
    const isMonkey = arch.type === 'gorilla';
    const isMarineLt = arch.type === 'marine_lt';
    const isViceAdmiral = arch.type === 'vice_admiral';
    let procChar = null;
    let modelRoot = null;
    if (isMonkey) {
      modelRoot = this._buildMonkeyModel();
    } else if (isMarineLt) {
      procChar = new ProceduralCharacter({
        name: arch.name,
        colors: { skinTone: '#F5CD30', head: '#F5CD30', torso: '#F8FAFC', leftArm: '#F8FAFC', rightArm: '#F8FAFC', leftHand: '#F5CD30', rightHand: '#F5CD30', leftLeg: '#1E3A8A', rightLeg: '#1E3A8A', leftFoot: '#1E293B', rightFoot: '#1E293B' },
        face: { eyes: 'eyes_serious', eyeColor: '#0F172A', mouth: 'mouth_serious', mouthColor: '#1E293B' },
        hair: { style: 'hair_spiky', color: '#0F172A' },
        clothing: { shirt: 'shirt_pirate_coat', shirtColor: '#F8FAFC', shirtAccent: '#38BDF8', pants: 'pants_normal', pantsColor: '#1E3A8A', pantsAccent: '#F8FAFC', shoes: 'shoes_boots', shoesColor: '#1E293B', shoesAccent: '#38BDF8' },
        accessories: [{ id: 'acc_katana', color: '#E2E8F0' }],
      }, this.quality);
      modelRoot = procChar.root;
    } else if (isViceAdmiral) {
      procChar = new ProceduralCharacter({
        name: arch.name,
        body: { overallScale: 1.08, torsoWidth: 1.15 },
        colors: { skinTone: '#E8BE96', head: '#E8BE96', torso: '#E8BE96', leftArm: '#F8FAFC', rightArm: '#F8FAFC', leftHand: '#E8BE96', rightHand: '#E8BE96', leftLeg: '#1E293B', rightLeg: '#1E293B', leftFoot: '#7F1D1D', rightFoot: '#7F1D1D' },
        face: { eyes: 'eyes_angry', eyeColor: '#1E293B', mouth: 'mouth_angry', mouthColor: '#7F1D1D' },
        hair: { style: 'hair_spiky', color: '#1E1B4B' },
        clothing: { shirt: 'shirt_pirate_coat', shirtColor: '#F8FAFC', shirtAccent: '#DC2626', pants: 'pants_pirate', pantsColor: '#0F172A', pantsAccent: '#FACC15', shoes: 'shoes_captain_boots', shoesColor: '#7F1D1D', shoesAccent: '#FACC15' },
        accessories: [{ id: 'acc_katana', color: '#FACC15' }],
      }, this.quality);
      modelRoot = procChar.root;
    } else {
      const isRaider = arch.type === 'raider';
      procChar = new ProceduralCharacter({
        name: arch.name,
        face: { eyes: 'eyes_angry', eyeColor: arch.tint, mouth: 'mouth_angry', mouthColor: '#7F1D1D' },
        hair: { style: isRaider ? 'hair_pirate' : 'hair_messy', color: '#1E293B' },
        clothing: {
          shirt: isRaider ? 'shirt_pirate_coat' : 'shirt_tshirt_pirate',
          shirtColor: arch.tint,
          shirtAccent: '#FACC15',
          pants: 'pants_pirate',
          pantsColor: '#1E293B',
          pantsAccent: arch.tint,
          shoes: 'shoes_boots',
          shoesColor: '#451A03',
          shoesAccent: '#FACC15',
        },
        accessories: isRaider
          ? [{ id: 'acc_bandana_mask', color: '#1E293B' }, { id: 'acc_cutlass', color: '#E2E8F0' }]
          : [{ id: 'acc_bandana_mask', color: arch.tint }],
      }, this.quality);
      modelRoot = procChar.root;
    }
    if (this.disposed) {
      procChar?.dispose();
      return;
    }

    const pt = isMonkey
      ? this._findJungleLandPoint(tx, tz)
      : (isMarineLt || isViceAdmiral)
        ? this._findMarineInteriorPoint(tx, tz)
        : this._findSafeLandPoint(tx, tz, true);
    const group = new THREE.Group();
    group.position.set(pt.x, pt.y, pt.z);
    group.add(modelRoot);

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

    const nameSprite = this._createEnemyNameSprite(
      arch.name,
      Math.max(1, arch.minLevel || 1),
      arch.type === 'vice_admiral' ? '#facc15' : arch.type === 'marine_lt' ? '#38bdf8' : arch.type === 'raider' ? '#c084fc' : '#fca5a5'
    );
    group.add(nameSprite);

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
      procChar,
      bones: null,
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

  _spawnRingVfx(x, y, z, color = 0xffffff, maxScale = 3.5, duration = 0.35) {
    const geo = new THREE.RingGeometry(0.45, 0.85, 24);
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y + 0.12, z);
    this.scene.add(mesh);
    this.vfxEffects.push({ mesh, age: 0, duration, maxScale, isRing: true });
  }

  _spawnSlashArcVfx(x, y, z, yaw, color = 0x38bdf8, scale = 1.6) {
    const geo = new THREE.TorusGeometry(0.95 * scale, 0.09 * scale, 8, 20, Math.PI * 0.85);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y + 1.1, z);
    mesh.rotation.y = yaw + Math.PI / 2;
    mesh.rotation.x = Math.PI / 2 + (this.comboStep % 2 === 0 ? 0.35 : -0.35);
    this.scene.add(mesh);
    this.vfxEffects.push({ mesh, age: 0, duration: 0.2, maxScale: 1.45, isRing: false });
  }

  _spawnProjectile(x, y, z, dirX, dirZ, speed, radius, color, dmg, isFire = false) {
    const geo = isFire ? new THREE.SphereGeometry(radius, 12, 10) : new THREE.TorusGeometry(radius * 1.4, radius * 0.28, 8, 16, Math.PI);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    if (!isFire) {
      mesh.rotation.y = Math.atan2(dirX, dirZ) + Math.PI / 2;
      mesh.rotation.x = Math.PI / 2;
    }
    this.scene.add(mesh);
    this.projectiles.push({
      mesh,
      vx: dirX * speed,
      vz: dirZ * speed,
      age: 0,
      maxAge: 1.15,
      radius: radius * 2.2,
      dmg,
      isFire,
      hitIds: new Set(),
    });
  }

  _spawnDamagePopup(worldPos, amount, isCrit = false) {
    if (!this.container) return;
    const proj = worldPos.clone();
    proj.y += 2.2;
    proj.project(this.camera);
    if (proj.z > 1) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const sx = (proj.x * 0.5 + 0.5) * w;
    const sy = (-proj.y * 0.5 + 0.5) * h;
    const el = document.createElement('div');
    el.textContent = isCrit ? `CRIT -${amount}!` : `-${amount}`;
    el.style.cssText = `position:fixed;left:${sx}px;top:${sy}px;transform:translate(-50%,-50%);font-weight:900;font-size:${isCrit ? '20px' : '16px'};color:${isCrit ? '#facc15' : '#ffffff'};text-shadow:0 2px 6px rgba(0,0,0,0.85);pointer-events:none;z-index:200;transition:transform 0.55s ease-out, opacity 0.55s ease-out;`;
    document.body.appendChild(el);
    requestAnimationFrame(() => {
      el.style.transform = 'translate(-50%, -44px) scale(1.15)';
      el.style.opacity = '0';
    });
    setTimeout(() => el.remove(), 580);
  }

  _damageEnemiesInRadius(cx, cz, radius, dmg, knockback = 2.4) {
    let hitAny = false;
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      const dx = enemy.group.position.x - cx;
      const dz = enemy.group.position.z - cz;
      const dy = Math.abs(enemy.group.position.y - this.playerGroup.position.y);
      const dist = Math.hypot(dx, dz);
      if (dist <= radius && dy < 3.2) {
        hitAny = true;
        const isCrit = Math.random() < 0.2;
        const finalDmg = isCrit ? Math.round(dmg * 1.45) : dmg;
        enemy.hp = Math.max(0, enemy.hp - finalDmg);
        enemy.hitTimer = 0.22;
        const ratio = enemy.hp / enemy.maxHp;
        enemy.barFill.scale.x = Math.max(0.01, ratio);
        enemy.barFill.position.x = -0.57 * (1 - ratio);

        // Knockback away from player
        if (knockback > 0) {
          const kx = enemy.group.position.x - this.playerGroup.position.x;
          const kz = enemy.group.position.z - this.playerGroup.position.z;
          const kLen = Math.hypot(kx, kz) || 1;
          enemy.group.position.x += (kx / kLen) * knockback * 0.45;
          enemy.group.position.z += (kz / kLen) * knockback * 0.45;
        }

        this._spawnDamagePopup(enemy.group.position, finalDmg, isCrit);
        this.onDamageDealt(finalDmg);

        if (enemy.hp <= 0) {
          enemy.alive = false;
          enemy.respawnTimer = 6.0;
          enemy.group.visible = false;
          this.onEnemyDefeat(enemy.type, enemy.name);
        }
      }
    }
    if (hitAny) {
      playHitSound(knockback >= 3.5);
    }
    return hitAny;
  }

  performAttack() {
    if (!this.isReady || this.isDead || !this.combatSelected || this.attackCooldown > 0) return;
    const weapon = this.progression.selectedWeapon || 'combat';
    this.attackCooldown = weapon === 'sword' ? 0.32 : 0.28;
    this.attackSwingTimer = 0.24;
    this.punchHand = 1 - this.punchHand;
    this.comboResetTimer = 1.4;
    const isFinisher = this.comboStep === 3;

    const fwdX = -Math.sin(this.playerYaw);
    const fwdZ = -Math.cos(this.playerYaw);
    const hitX = this.playerGroup.position.x + fwdX * 1.45;
    const hitZ = this.playerGroup.position.z + fwdZ * 1.45;

    if (weapon === 'sword') {
      playSwordSlashSound();
      this._spawnSlashArcVfx(hitX, this.playerGroup.position.y, hitZ, this.playerYaw, 0x38bdf8, isFinisher ? 2.1 : 1.5);
    } else if (weapon === 'fruit') {
      playFlameSkillSound();
      this._spawnSlashArcVfx(hitX, this.playerGroup.position.y, hitZ, this.playerYaw, 0xf97316, isFinisher ? 2.0 : 1.45);
    } else {
      playPunchSound(this.comboStep);
      this._spawnSlashArcVfx(hitX, this.playerGroup.position.y, hitZ, this.playerYaw, isFinisher ? 0xfacc15 : 0xe2e8f0, isFinisher ? 1.8 : 1.25);
    }

    const baseDmg = this.progression.getDerived().attackDamage;
    const dmg = isFinisher ? Math.round(baseDmg * 1.35) : baseDmg;
    this._damageEnemiesInRadius(hitX, hitZ, 3.3, dmg, isFinisher ? 4.2 : 2.0);
    if (isFinisher) {
      this._spawnRingVfx(hitX, this.playerGroup.position.y, hitZ, 0xfacc15, 2.8, 0.25);
    }
    this.comboStep = (this.comboStep + 1) % 4;
  }

  performSkillZ() {
    if (!this.isReady || this.isDead || !this.combatSelected || this.zCooldown > 0) return;
    if (this.energy < 15) return;
    const weapon = this.progression.selectedWeapon || 'combat';
    this.zCooldown = 2.4;
    this.energy -= 15;
    this.attackSwingTimer = 0.3;

    const fwdX = -Math.sin(this.playerYaw);
    const fwdZ = -Math.cos(this.playerYaw);

    if (weapon === 'fruit') {
      if (this.selectedFruitId === 'portal') {
        this.zCooldown = 0.2;
        this.performPortalDash();
        return;
      }
      // Rocket / Flame Fruit Z: Launch a single explosive rocket projectile
      playFlameSkillSound();
      const dmg = Math.round(this.progression.getDerived().fruitDamage * 1.65);
      this._spawnProjectile(
        this.playerGroup.position.x + fwdX * 1.2,
        this.playerGroup.position.y + 1.2,
        this.playerGroup.position.z + fwdZ * 1.2,
        fwdX,
        fwdZ,
        30,
        0.55,
        0xf97316,
        dmg,
        true
      );
      this._spawnRingVfx(this.playerGroup.position.x + fwdX * 1.2, this.playerGroup.position.y + 0.6, this.playerGroup.position.z + fwdZ * 1.2, 0xf97316, 1.8, 0.25);
      return;
    }

    if (weapon === 'sword') {
      // Cutlass: Air Slash projectile
      playSwordSlashSound();
      const dmg = Math.round(this.progression.getDerived().swordDamage * 1.7);
      this._spawnProjectile(
        this.playerGroup.position.x + fwdX * 1.4,
        this.playerGroup.position.y + 1.15,
        this.playerGroup.position.z + fwdZ * 1.4,
        fwdX,
        fwdZ,
        32,
        0.7,
        0x38bdf8,
        dmg,
        false
      );
      return;
    }

    // Combat: Quick Tackle
    playDashSound();
    this._spawnRingVfx(this.playerGroup.position.x, this.playerGroup.position.y, this.playerGroup.position.z, 0x38bdf8, 3.0, 0.28);
    this.playerGroup.position.x += fwdX * 4.6;
    this.playerGroup.position.z += fwdZ * 4.6;
    this._spawnRingVfx(this.playerGroup.position.x, this.playerGroup.position.y, this.playerGroup.position.z, 0xfacc15, 3.8, 0.32);
    const dmg = Math.round(this.progression.getDerived().attackDamage * 1.65);
    this._damageEnemiesInRadius(this.playerGroup.position.x, this.playerGroup.position.z, 3.6, dmg, 4.0);
  }

  performSkillX() {
    if (!this.isReady || this.isDead || !this.combatSelected || this.xCooldown > 0) return;
    if (this.energy < 25) return;
    const weapon = this.progression.selectedWeapon || 'combat';
    this.xCooldown = 4.2;
    this.energy -= 25;
    this.smashAnimTimer = 0.5;
    this.cameraShakeTimer = 0.28;
    this.cameraShakeIntensity = 0.26;

    if (this.smashRing) {
      this.smashRing.visible = true;
      this.smashRing.scale.setScalar(1);
    }

    if (weapon === 'fruit') {
      if (this.selectedFruitId === 'portal') {
        // Portal Fruit X: Parallel Escape (dimensional blink + blue rift AoE)
        const dmg = Math.round(this.progression.getDerived().fruitDamage * 1.8);
        this._spawnRingVfx(this.playerGroup.position.x, this.playerGroup.position.y, this.playerGroup.position.z, 0x38bdf8, 5.2, 0.4);
        this._damageEnemiesInRadius(this.playerGroup.position.x, this.playerGroup.position.z, 5.2, dmg, 4.5);
        this.playerGroup.position.x += Math.sin(this.playerYaw) * 6.0;
        this.playerGroup.position.z += Math.cos(this.playerYaw) * 6.0;
        this.lastGroundX = Infinity;
        playDashSound();
        return;
      }
      // Rocket Fruit X: Explosive Rocket Blast
      playFlameSkillSound();
      playExplosionSound();
      this._spawnRingVfx(this.playerGroup.position.x, this.playerGroup.position.y, this.playerGroup.position.z, 0xf97316, 7.5, 0.48);
      this._spawnRingVfx(this.playerGroup.position.x, this.playerGroup.position.y + 0.6, this.playerGroup.position.z, 0xfacc15, 5.5, 0.42);
      const dmg = Math.round(this.progression.getDerived().fruitDamage * 2.5);
      this._damageEnemiesInRadius(this.playerGroup.position.x, this.playerGroup.position.z, 6.2, dmg, 5.5);
    } else if (weapon === 'sword') {
      playSwordSlashSound();
      this.doubleJumpSpinTimer = 0.45;
      this._spawnRingVfx(this.playerGroup.position.x, this.playerGroup.position.y + 0.7, this.playerGroup.position.z, 0x38bdf8, 6.5, 0.38);
      const dmg = Math.round(this.progression.getDerived().swordDamage * 2.35);
      this._damageEnemiesInRadius(this.playerGroup.position.x, this.playerGroup.position.z, 5.5, dmg, 4.8);
    } else {
      playExplosionSound();
      this._spawnRingVfx(this.playerGroup.position.x, this.playerGroup.position.y, this.playerGroup.position.z, 0xf97316, 6.2, 0.42);
      const dmg = Math.round(this.progression.getDerived().attackDamage * 2.4);
      this._damageEnemiesInRadius(this.playerGroup.position.x, this.playerGroup.position.z, 5.4, dmg, 5.2);
    }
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
    if (this.activeBoat) {
      this.disembarkBoat();
    }
    const isSkyJump = !this.isGrounded;
    this.velocityY = isSkyJump ? 9.8 : 9.0;
    this.isGrounded = false;
    this.jumpsRemaining -= 1;
    if (isSkyJump) {
      this.doubleJumpSpinTimer = 0.38;
      this._spawnRingVfx(this.playerGroup.position.x, this.playerGroup.position.y, this.playerGroup.position.z, 0xe0f2fe, 2.4, 0.28);
      playJumpSound(true);
    } else {
      playJumpSound(false);
    }
  }

  _triggerQSprint() {
    if (!this.isReady || this.isDead) return;
    const energyCost = 20;
    if (this.sprintCharges > 0 && this.energy >= energyCost) {
      this.sprintCharges -= 1;
      this.energy -= energyCost;
      this.sprintBurstTimer = 0.65;
      this._spawnRingVfx(this.playerGroup.position.x, this.playerGroup.position.y + 0.5, this.playerGroup.position.z, 0x38bdf8, 2.8, 0.28);
      playDashSound();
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
        if (this.npcs.length > 0) {
          const rect = this.renderer.domElement.getBoundingClientRect();
          const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          this.groundRaycaster.setFromCamera({ x: ndcX, y: ndcY }, this.camera);
          for (const npc of this.npcs) {
            const hits = this.groundRaycaster.intersectObject(npc.group, true);
            if (hits.length > 0 && hits[0].distance < 24) {
              this.nearNpc = npc;
              window.dispatchEvent(new CustomEvent('fruit-hero-open-npc', { detail: npc }));
              this.isDragging = false;
              return;
            }
          }
        }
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

  _getPortalVortexTexture() {
    return resourceCache.getTexture('portal_vortex_glow_v1', () => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, 256, 256);

      // Outer electric blue-indigo glow
      const outer = ctx.createRadialGradient(128, 128, 36, 128, 128, 124);
      outer.addColorStop(0, 'rgba(0, 0, 0, 1)');
      outer.addColorStop(0.32, 'rgba(29, 78, 216, 0.95)');
      outer.addColorStop(0.56, 'rgba(96, 165, 250, 0.95)');
      outer.addColorStop(0.75, 'rgba(129, 140, 248, 0.55)');
      outer.addColorStop(1, 'rgba(59, 130, 246, 0)');
      ctx.fillStyle = outer;
      ctx.fillRect(0, 0, 256, 256);

      // Black oval vortex core
      ctx.fillStyle = '#02040a';
      ctx.beginPath();
      ctx.ellipse(128, 128, 38, 56, 0, 0, Math.PI * 2);
      ctx.fill();

      // Sparkle particles around portal
      ctx.fillStyle = 'rgba(224, 242, 254, 0.9)';
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        const r = 74 + (i % 4) * 11;
        const sx = 128 + Math.cos(a) * r;
        const sy = 128 + Math.sin(a) * r;
        ctx.beginPath();
        ctx.arc(sx, sy, (i % 3) + 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    });
  }

  performPortalDash() {
    if (!this.isReady || this.isDead || this.portalDashCooldown > 0) return false;
    this.portalDashCooldown = this.portalDashMaxCd;

    const fwdX = -Math.sin(this.playerYaw);
    const fwdZ = -Math.cos(this.playerYaw);

    // Spawn brief glowing portal flash at origin
    const tex = this._getPortalVortexTexture();
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    sprite.scale.set(2.4, 3.0, 1);
    sprite.position.set(this.playerGroup.position.x + fwdX * 1.4, this.playerGroup.position.y + 1.35, this.playerGroup.position.z + fwdZ * 1.4);
    this.scene.add(sprite);
    this.vfxEffects.push({ mesh: sprite, age: 0, duration: 0.45, maxScale: 1.25, isRing: false });

    // Dash forward without entering world warp
    this.playerGroup.position.x += fwdX * 12;
    this.playerGroup.position.z += fwdZ * 12;
    this.lastGroundX = Infinity;
    playDashSound();
    return true;
  }

  spawnWorldPortal(destKey) {
    if (this.activePortal) {
      this.scene.remove(this.activePortal.mesh);
      resourceCache.disposeObject(this.activePortal.mesh);
      this.activePortal = null;
    }
    const destinations = {
      starter: { name: 'Starter Pirate Island', x: SPAWN_POINT.x, z: SPAWN_POINT.z },
      jungle: { name: 'Jungle Island', x: this.jungleIslandCenter.x, z: this.jungleIslandCenter.z },
      marine: { name: 'Marine Fort', x: this.marineFortCenter.x, z: this.marineFortCenter.z },
    };
    const dest = destinations[destKey] || destinations.starter;

    const fwdX = -Math.sin(this.playerYaw);
    const fwdZ = -Math.cos(this.playerYaw);
    const px = this.playerGroup.position.x + fwdX * 4.0;
    const pz = this.playerGroup.position.z + fwdZ * 4.0;
    const py = this.playerGroup.position.y + 1.85;

    const grp = new THREE.Group();
    grp.position.set(px, py, pz);
    grp.rotation.y = this.playerYaw;

    const tex = this._getPortalVortexTexture();
    const core = new THREE.Mesh(
      new THREE.CircleGeometry(1.55, 32),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false })
    );
    grp.add(core);

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.55, 0.1, 10, 32),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    grp.add(outerRing);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.22, 0.06, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0x818cf8 })
    );
    grp.add(innerRing);

    const unitBox = resourceCache.getUnitBox();
    const sparkMat = resourceCache.createPartMaterial('#e0f2fe', this.quality);
    const sparks = new THREE.Group();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const orb = new THREE.Mesh(unitBox, sparkMat);
      orb.scale.setScalar(0.14);
      orb.position.set(Math.cos(a) * 1.85, Math.sin(a) * 2.1, (i % 2 === 0 ? 0.15 : -0.15));
      sparks.add(orb);
    }
    grp.add(sparks);

    const groundRing = new THREE.Mesh(
      new THREE.RingGeometry(1.2, 1.9, 28),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
    );
    groundRing.rotation.x = -Math.PI / 2;
    groundRing.position.y = -1.78;
    grp.add(groundRing);

    const label = this._createNpcSignSprite(dest.name, 'WARP', '#60a5fa');
    label.position.y = 2.65;
    grp.add(label);

    this.scene.add(grp);
    this.activePortal = {
      mesh: grp,
      core,
      outerRing,
      innerRing,
      sparks,
      x: px,
      z: pz,
      ttl: 60.0,
      dest,
    };
    playDashSound();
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
    if (this.portalDashCooldown > 0) this.portalDashCooldown = Math.max(0, this.portalDashCooldown - delta);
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
      if (this.playerAnimCtrl) {
        this.playerAnimCtrl.setState('death');
        this.playerAnimCtrl.update(delta);
      } else if (this.playerModel) {
        this.playerModel.rotation.x = THREE.MathUtils.lerp(this.playerModel.rotation.x, Math.PI / 2, 0.25);
      }
      if (this.deathTimer <= 0) {
        this.isDead = false;
        this.health = derived.maxHealth;
        this.energy = derived.maxEnergy;
        this.velocityY = 0;
        this.isGrounded = true;
        this.jumpsRemaining = 5;
        const hpTarget = this.homePoint || (() => {
          try { const s = localStorage.getItem('fruit_hero_home_point_v1'); return s ? JSON.parse(s) : null; } catch { return null; }
        })() || SPAWN_POINT;
        const spawnY = this._getGroundHeight(hpTarget.x, hpTarget.z, true);
        this.playerGroup.position.set(hpTarget.x, spawnY, hpTarget.z);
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

    if (Math.abs(this.touchMove.forward) > 0.12) forward = this.touchMove.forward;
    if (Math.abs(this.touchMove.turn) > 0.12) turn = -this.touchMove.turn;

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
    if (this.activeBoat) {
      if (moveForward !== 0) {
        const boatSpeed = this.activeBoat.speed * (moveForward < 0 ? 0.5 : 1);
        this.playerGroup.position.x -= Math.sin(this.playerYaw) * moveForward * boatSpeed * delta;
        this.playerGroup.position.z -= Math.cos(this.playerYaw) * moveForward * boatSpeed * delta;
      }
      const r = Math.hypot(this.playerGroup.position.x, this.playerGroup.position.z);
      if (r > 980) {
        this.playerGroup.position.x *= 980 / r;
        this.playerGroup.position.z *= 980 / r;
      }
      this.activeBoat.mesh.position.set(this.playerGroup.position.x, this.waterY + 0.1, this.playerGroup.position.z);
      this.activeBoat.mesh.rotation.y = this.playerYaw;
      this.playerGroup.position.y = this.waterY + 0.65;
      if (this.playerAnimCtrl) {
        this.playerAnimCtrl.setState('sit');
        this.playerAnimCtrl.update(delta);
      }
      this._emitStats();
      return;
    }

    if (moveForward !== 0) {
      const speed = isSprinting ? 17.5 : moveForward < 0 ? 5.2 : 8.5;
      this.playerGroup.position.x -= Math.sin(this.playerYaw) * moveForward * speed * delta;
      this.playerGroup.position.z -= Math.cos(this.playerYaw) * moveForward * speed * delta;

      const r = Math.hypot(this.playerGroup.position.x, this.playerGroup.position.z);
      const maxR = 980;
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
    if (this.playerAnimCtrl) {
      if (this.doubleJumpSpinTimer > 0) {
        this.doubleJumpSpinTimer -= delta;
        const p = Math.max(0, this.doubleJumpSpinTimer / 0.45);
        this.playerModel.rotation.x = (1 - p) * Math.PI * 2;
      } else {
        this.playerModel.rotation.x = 0;
        this.playerModel.rotation.z = 0;
      }

      const weapon = this.progression.selectedWeapon || 'combat';
      const inWater = this.playerGroup.position.y <= this.waterY + 0.35;
      if (this.playerHitTimer > 0) {
        this.playerAnimCtrl.setState('take_damage');
      } else if (this.attackSwingTimer > 0) {
        this.playerAnimCtrl.setState(weapon === 'sword' ? 'sword_attack' : 'punch');
      } else if (!this.isGrounded && !inWater) {
        this.playerAnimCtrl.setState(this.velocityY > 0.5 ? 'jump' : 'fall');
      } else if (inWater && isMoving) {
        this.playerAnimCtrl.setState('swim');
      } else if (isSprinting) {
        this.playerAnimCtrl.setState('run');
      } else if (isMoving) {
        this.playerAnimCtrl.setState('walk');
      } else {
        this.playerAnimCtrl.setState('idle');
      }
      this.playerAnimCtrl.update(delta);
    } else if (this.playerModel && this.bones) {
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

    const groundY = this._getGroundHeight(
      this.playerGroup.position.x,
      this.playerGroup.position.z,
      false,
      this.isGrounded ? this.playerGroup.position.y + 0.65 : Infinity
    );

    if (!this.isGrounded) {
      this.velocityY -= 22 * delta;
      this.playerGroup.position.y += this.velocityY * delta;
      if (this.playerGroup.position.y <= groundY) {
        this.playerGroup.position.y = groundY;
        this.velocityY = 0;
        this.isGrounded = true;
        this.jumpsRemaining = 5;
      }
    } else if (groundY < this.playerGroup.position.y - 0.65) {
      // Walked off a ledge: fall smoothly instead of snapping
      this.isGrounded = false;
      this.velocityY = 0;
    } else {
      this.playerGroup.position.y = groundY;
      this.jumpsRemaining = 5;
    }

    let closestNpc = null;
    let closestDist = 4.6;
    for (const npc of this.npcs) {
      const d = Math.hypot(this.playerGroup.position.x - npc.x, this.playerGroup.position.z - npc.z);
      if (d < closestDist) {
        closestDist = d;
        closestNpc = npc;
      }
    }
    if (closestNpc !== this.nearNpc) {
      this.nearNpc = closestNpc;
      this.wasNearQuestNpc = Boolean(closestNpc && closestNpc.type === 'quest');
      this.onNearQuestNpc(Boolean(closestNpc));
      window.dispatchEvent(new CustomEvent('fruit-hero-npc-near', { detail: closestNpc }));
    }

    this._emitStats();
  }

  _stepVfxAndProjectiles(delta) {
    if (this.comboResetTimer > 0) {
      this.comboResetTimer -= delta;
      if (this.comboResetTimer <= 0) this.comboStep = 0;
    }
    if (this.cameraShakeTimer > 0) {
      this.cameraShakeTimer = Math.max(0, this.cameraShakeTimer - delta);
    }

    for (let i = this.vfxEffects.length - 1; i >= 0; i--) {
      const fx = this.vfxEffects[i];
      fx.age += delta;
      const t = Math.min(1, fx.age / fx.duration);
      const s = 1 + (fx.maxScale - 1) * t;
      fx.mesh.scale.setScalar(s);
      fx.mesh.material.opacity = Math.max(0, 0.9 * (1 - t));
      if (fx.age >= fx.duration) {
        this.scene.remove(fx.mesh);
        fx.mesh.geometry.dispose();
        fx.mesh.material.dispose();
        this.vfxEffects.splice(i, 1);
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.age += delta;
      pr.mesh.position.x += pr.vx * delta;
      pr.mesh.position.z += pr.vz * delta;
      if (pr.isFire) pr.mesh.rotation.y += 10 * delta;

      for (const enemy of this.enemies) {
        if (!enemy.alive || pr.hitIds.has(enemy)) continue;
        const dist = Math.hypot(enemy.group.position.x - pr.mesh.position.x, enemy.group.position.z - pr.mesh.position.z);
        if (dist <= pr.radius + 1.1) {
          pr.hitIds.add(enemy);
          this._damageEnemiesInRadius(pr.mesh.position.x, pr.mesh.position.z, pr.radius + 1.2, pr.dmg, 3.6);
          if (pr.isFire) {
            this._spawnRingVfx(pr.mesh.position.x, pr.mesh.position.y - 0.5, pr.mesh.position.z, 0xf97316, 3.2, 0.3);
            playExplosionSound();
          }
        }
      }

      if (pr.age >= pr.maxAge) {
        this.scene.remove(pr.mesh);
        pr.mesh.geometry.dispose();
        pr.mesh.material.dispose();
        this.projectiles.splice(i, 1);
      }
    }
  }

  _updateCamera() {
    this._stepVfxAndProjectiles(0.016);
    const shakeX = this.cameraShakeTimer > 0 ? (Math.random() - 0.5) * this.cameraShakeIntensity : 0;
    const shakeY = this.cameraShakeTimer > 0 ? (Math.random() - 0.5) * this.cameraShakeIntensity : 0;
    const target = new THREE.Vector3(
      this.playerGroup.position.x + shakeX,
      this.playerGroup.position.y + 1.55 + shakeY,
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
    const pxW = this.playerGroup.position.x;
    const pzW = this.playerGroup.position.z;
    const scale = (w * 0.44) / 210;

    const toMapX = (wx) => cx + (wx - pxW) * scale;
    const toMapY = (wz) => cy + (wz - pzW) * scale;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#458b3c';
    ctx.beginPath();
    ctx.arc(toMapX(0), toMapY(0), 140 * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#15803d';
    ctx.beginPath();
    ctx.arc(toMapX(this.jungleIslandCenter.x), toMapY(this.jungleIslandCenter.z), this.jungleIslandCenter.radius * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.arc(toMapX(this.marineFortCenter.x), toMapY(this.marineFortCenter.z), this.marineFortCenter.radius * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f59e0b';
    for (const c of this.chests) {
      if (!c.active) continue;
      ctx.fillRect(toMapX(c.x) - 2, toMapY(c.z) - 2, 4, 4);
    }

    ctx.fillStyle = '#ef4444';
    for (const e of this.enemies) {
      if (!e.alive) continue;
      ctx.beginPath();
      ctx.arc(toMapX(e.group.position.x), toMapY(e.group.position.z), 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    const npcColors = { quest: '#facc15', sword: '#22c55e', fruit: '#22c55e', boat: '#38bdf8', home: '#c084fc' };
    for (const npc of this.npcs) {
      ctx.fillStyle = npcColors[npc.type] || '#facc15';
      ctx.beginPath();
      ctx.arc(toMapX(npc.x), toMapY(npc.z), 3.6, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-this.playerYaw);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(4, 4);
    ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _animate() {
    if (this.disposed) return;
    this.animFrameId = requestAnimationFrame(() => this._animate());
    if (document.visibilityState === 'hidden') return;

    const delta = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;
    if (this.activePortal) {
      this.activePortal.ttl -= delta;
      const pulse = 1 + Math.sin(elapsed * 5) * 0.05;
      this.activePortal.core.scale.set(pulse, pulse * 1.25, 1);
      this.activePortal.core.rotation.z -= delta * 1.6;
      this.activePortal.outerRing.rotation.z += delta * 2.2;
      this.activePortal.innerRing.rotation.z -= delta * 3.0;
      this.activePortal.sparks.rotation.z += delta * 1.8;

      const distToPortal = Math.hypot(
        this.playerGroup.position.x - this.activePortal.x,
        this.playerGroup.position.z - this.activePortal.z
      );
      if (distToPortal < 2.0) {
        const dest = this.activePortal.dest;
        this.scene.remove(this.activePortal.mesh);
        resourceCache.disposeObject(this.activePortal.mesh);
        this.activePortal = null;
        if (this.activeBoat) this.disembarkBoat();

        let pt;
        if (dest.x === this.jungleIslandCenter.x) {
          pt = this._findIslandLandPoint(dest.x, dest.z, this.jungleRoot);
        } else if (dest.x === this.marineFortCenter.x) {
          pt = this._findIslandLandPoint(dest.x, dest.z, this.marineFortRoot);
        } else {
          pt = this._findSafeLandPoint(dest.x, dest.z, true);
        }
        this.playerGroup.position.set(pt.x, pt.y + 0.4, pt.z);
        this.lastGroundX = Infinity;
        this._spawnRingVfx(pt.x, pt.y, pt.z, 0x38bdf8, 3.6, 0.45);
        playDashSound();
      } else if (this.activePortal.ttl <= 0) {
        this.scene.remove(this.activePortal.mesh);
        resourceCache.disposeObject(this.activePortal.mesh);
        this.activePortal = null;
      }
    }

    if (this.oceanTex) {
      this.oceanTex.offset.x += delta * 0.022;
      this.oceanTex.offset.y += delta * 0.012;
    }
    const px = this.playerGroup.position.x;
    const pz = this.playerGroup.position.z;
    if (this.jungleRoot) {
      this.jungleRoot.visible = Math.hypot(px - this.jungleIslandCenter.x, pz - this.jungleIslandCenter.z) < 520;
    }
    if (this.marineFortRoot) {
      this.marineFortRoot.visible = Math.hypot(px - this.marineFortCenter.x, pz - this.marineFortCenter.z) < 520;
    }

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
    if (this.islandRoot && this.islandRoot.parent === this.scene) {
      this.scene.remove(this.islandRoot);
    }
    if (this.jungleRoot && this.jungleRoot.parent === this.scene) {
      this.scene.remove(this.jungleRoot);
    }
    if (this.marineFortRoot && this.marineFortRoot.parent === this.scene) {
      this.scene.remove(this.marineFortRoot);
    }
    this.proceduralPlayer?.dispose();
    this.questNpcProc?.dispose();
    for (const npc of this.npcs) {
      npc.procChar?.dispose();
    }
    for (const enemy of this.enemies) {
      enemy.procChar?.dispose();
    }
    resourceCache.disposeObject(this.scene);
    this.enemies = [];
    this.chests = [];
    this.groundMeshes = [];
    this.renderer.forceContextLoss?.();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
