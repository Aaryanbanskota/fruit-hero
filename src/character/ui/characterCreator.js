import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ASSET_CATALOG, getAssetById, normalizeHex, createDefaultCharacterConfig } from '../catalog/assetCatalog.js';
import {
  BODY_PROPORTION_LIMITS,
  BODY_PRESETS,
  COLORABLE_BODY_PARTS,
  SKIN_TONE_PALETTE,
  VIBRANT_COLOR_PALETTE,
  clampBodyProportions,
} from '../catalog/bodyParts.js';
import { ProceduralCharacter } from '../engine/proceduralCharacter.js';
import { CharacterAnimationController } from '../engine/animationController.js';
import {
  QUALITY_PRESETS,
  detectRecommendedQuality,
  applyQualityToRenderer,
} from '../engine/qualityManager.js';
import {
  getActiveCharacter,
  loadLocalPresets,
  saveCharacterPreset,
  deleteCharacterPreset,
  setActiveCharacterId,
  randomizeCharacterConfig,
  getRecentColors,
  pushRecentColor,
} from '../storage/characterStore.js';

const TABS = [
  { id: 'body', label: 'Body', icon: '🧍' },
  { id: 'skin', label: 'Skin', icon: '🎨' },
  { id: 'face', label: 'Face', icon: '😊' },
  { id: 'hair', label: 'Hair', icon: '💇' },
  { id: 'clothing', label: 'Cloth', icon: '👕' },
  { id: 'accessories', label: 'Gear', icon: '👑' },
  { id: 'animation', label: 'Anim', icon: '🏃' },
];

export class CharacterCreatorUI {
  constructor(rootEl, options = {}) {
    this.rootEl = rootEl;
    this.onBack = options.onBack || (() => {});
    this.onFinish = options.onFinish || (() => {});
    this.onCharacterChanged = options.onCharacterChanged || (() => {});

    this.activeTab = 'body';
    this.selectedBodyPart = 'head';
    this.selectedClothingSub = 'shirt';
    this.selectedAccCat = 'All';
    this.quality = detectRecommendedQuality();

    this.config = structuredClone(getActiveCharacter());
    this.undoStack = [];
    this.redoStack = [];

    this.isOpen = false;
    this.disposed = false;
    this.clock = new THREE.Clock();
    this.animFrameId = null;
    this.fpsFrames = 0;
    this.fpsTimer = 0;

    this._buildDOM();
    this.renderLeftPanel();
    this.renderRightPanel();
  }

  _buildDOM() {
    this.rootEl.innerHTML = `
      <div class="cc-topbar">
        <div class="cc-topbar-left">
          <button id="cc-btn-back" class="cc-btn" type="button">&larr; Back</button>
          <span class="cc-brand">Character Studio</span>
        </div>
        <div class="cc-topbar-right">
          <button id="cc-btn-undo" class="cc-btn" type="button" disabled>Undo</button>
          <button id="cc-btn-redo" class="cc-btn" type="button" disabled>Redo</button>
        </div>
      </div>
      <div class="cc-layout">
        <aside class="cc-left">
          <div id="cc-tabs" class="cc-tabs"></div>
          <div id="cc-left-body" class="cc-left-body"></div>
        </aside>
        <main class="cc-center">
          <div id="cc-canvas-host" class="cc-canvas-host"></div>
          <div class="cc-stage-overlay-top">
            <span id="cc-fps-badge" class="cc-fps-badge">60 FPS</span>
            <select id="cc-quality-select" class="cc-quality-select" title="Graphics Quality">
              <option value="LOW">Quality: Low</option>
              <option value="MEDIUM">Quality: Medium</option>
              <option value="HIGH">Quality: High</option>
            </select>
          </div>
          <div class="cc-camera-bar">
            <button id="cc-cam-zoom-out" class="cc-cam-btn" type="button">Zoom -</button>
            <button id="cc-cam-reset" class="cc-cam-btn" type="button">Reset Camera</button>
            <button id="cc-cam-zoom-in" class="cc-cam-btn" type="button">Zoom +</button>
          </div>
        </main>
        <aside id="cc-right-panel" class="cc-right"></aside>
      </div>
    `;

    this.tabsEl = this.rootEl.querySelector('#cc-tabs');
    this.leftBodyEl = this.rootEl.querySelector('#cc-left-body');
    this.rightEl = this.rootEl.querySelector('#cc-right-panel');
    this.canvasHost = this.rootEl.querySelector('#cc-canvas-host');
    this.fpsBadge = this.rootEl.querySelector('#cc-fps-badge');
    this.qualitySelect = this.rootEl.querySelector('#cc-quality-select');
    this.undoBtn = this.rootEl.querySelector('#cc-btn-undo');
    this.redoBtn = this.rootEl.querySelector('#cc-btn-redo');

    this.qualitySelect.value = this.quality;
    this.qualitySelect.addEventListener('change', () => {
      this.quality = this.qualitySelect.value;
      if (this.renderer) {
        applyQualityToRenderer(this.renderer, this.quality, this.keyLight);
      }
      this.character?.setQuality(this.quality);
    });

    this.rootEl.querySelector('#cc-btn-back').addEventListener('click', () => {
      this.close();
      this.onBack(this.config);
    });

    this.undoBtn.addEventListener('click', () => this.undo());
    this.redoBtn.addEventListener('click', () => this.redo());

    this.rootEl.querySelector('#cc-cam-zoom-in').addEventListener('click', () => this._zoomCamera(-0.55));
    this.rootEl.querySelector('#cc-cam-zoom-out').addEventListener('click', () => this._zoomCamera(0.55));
    this.rootEl.querySelector('#cc-cam-reset').addEventListener('click', () => this._resetCamera());

    this._renderTabs();
  }

  _init3DStage() {
    const w = this.canvasHost.clientWidth || 640;
    const h = this.canvasHost.clientHeight || 540;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 60);
    this.camera.position.set(1.2, 1.45, 3.8);

    this.renderer = new THREE.WebGLRenderer({ antialias: this.quality !== 'LOW', alpha: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.canvasHost.appendChild(this.renderer.domElement);

    const ambient = new THREE.AmbientLight(0xffffff, 1.15);
    this.scene.add(ambient);

    this.keyLight = new THREE.DirectionalLight(0xfff6e5, 2.0);
    this.keyLight.position.set(3, 5, 4);
    this.scene.add(this.keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.85);
    rimLight.position.set(-3, 3, -3);
    this.scene.add(rimLight);

    const floorDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1.15, 36),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.18 })
    );
    floorDisc.rotation.x = -Math.PI / 2;
    floorDisc.position.y = 0.004;
    this.scene.add(floorDisc);

    applyQualityToRenderer(this.renderer, this.quality, this.keyLight);

    this.character = new ProceduralCharacter(this.config, this.quality);
    this.scene.add(this.character.root);
    this.animCtrl = new CharacterAnimationController(this.character.rig);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enablePan = false;
    this.controls.enableZoom = true;
    this.controls.minDistance = 2.0;
    this.controls.maxDistance = 6.5;
    this.controls.target.set(0, 1.1, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.update();

    this._onResize = () => {
      if (!this.isOpen || this.disposed) return;
      const cw = this.canvasHost.clientWidth;
      const ch = this.canvasHost.clientHeight;
      if (!cw || !ch) return;
      this.camera.aspect = cw / ch;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(cw, ch);
    };
    window.addEventListener('resize', this._onResize);
  }

  _zoomCamera(deltaDist) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const nextLen = Math.min(6.5, Math.max(2.0, offset.length() + deltaDist));
    offset.setLength(nextLen);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
  }

  _resetCamera() {
    this.camera.position.set(1.2, 1.45, 3.8);
    this.controls.target.set(0, 1.1, 0);
    this.controls.update();
  }

  _dispose3DStage() {
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    if (this._onResize) {
      window.removeEventListener('resize', this._onResize);
      this._onResize = null;
    }
    this.character?.dispose();
    this.character = null;
    this.animCtrl = null;
    this.controls?.dispose();
    this.controls = null;
    if (this.renderer) {
      this.renderer.forceContextLoss?.();
      this.renderer.dispose();
      if (this.renderer.domElement.parentNode === this.canvasHost) {
        this.canvasHost.removeChild(this.renderer.domElement);
      }
      this.renderer = null;
    }
    this.scene = null;
    this.camera = null;
    this.keyLight = null;
  }

  open(initialConfig = null) {
    if (initialConfig) {
      this.config = structuredClone(initialConfig);
      this.undoStack = [];
      this.redoStack = [];
      this._syncHistoryButtons();
    }
    this.isOpen = true;
    this.rootEl.classList.remove('hidden');
    if (!this.renderer) {
      this._init3DStage();
    } else {
      this.character?.applyFullConfig(this.config);
    }
    this.renderLeftPanel();
    this.renderRightPanel();
    requestAnimationFrame(() => this._onResize?.());
    this.clock.getDelta();
    this._startLoop();
  }

  close() {
    this.isOpen = false;
    this.rootEl.classList.add('hidden');
    this._dispose3DStage();
  }

  _startLoop() {
    if (this.animFrameId) cancelAnimationFrame(this.animFrameId);
    const tick = () => {
      if (!this.isOpen || this.disposed) return;
      this.animFrameId = requestAnimationFrame(tick);
      if (document.visibilityState === 'hidden') return;

      const delta = this.clock.getDelta();
      this.animCtrl.update(delta);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);

      this.fpsFrames++;
      this.fpsTimer += delta;
      if (this.fpsTimer >= 0.5) {
        const fps = Math.round(this.fpsFrames / this.fpsTimer);
        this.fpsBadge.textContent = `${fps} FPS`;
        this.fpsFrames = 0;
        this.fpsTimer = 0;
      }
    };
    tick();
  }

  _commitChange(mutator, updateFn) {
    this.undoStack.push(structuredClone(this.config));
    if (this.undoStack.length > 40) this.undoStack.shift();
    this.redoStack = [];
    mutator(this.config);
    if (this.character) {
      updateFn();
    }
    this._syncHistoryButtons();
    this.renderRightPanel();
    this.onCharacterChanged(this.config);
  }

  _syncHistoryButtons() {
    this.undoBtn.disabled = this.undoStack.length === 0;
    this.redoBtn.disabled = this.redoStack.length === 0;
  }

  undo() {
    if (this.undoStack.length === 0) return;
    this.redoStack.push(structuredClone(this.config));
    this.config = this.undoStack.pop();
    this.character.applyFullConfig(this.config);
    this._syncHistoryButtons();
    this.renderLeftPanel();
    this.renderRightPanel();
  }

  redo() {
    if (this.redoStack.length === 0) return;
    this.undoStack.push(structuredClone(this.config));
    this.config = this.redoStack.pop();
    this.character.applyFullConfig(this.config);
    this._syncHistoryButtons();
    this.renderLeftPanel();
    this.renderRightPanel();
  }

  _renderTabs() {
    this.tabsEl.innerHTML = '';
    for (const t of TABS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cc-tab-btn ${t.id === this.activeTab ? 'active' : ''}`;
      btn.innerHTML = `<span class="cc-tab-icon">${t.icon}</span><span>${t.label}</span>`;
      btn.addEventListener('click', () => {
        this.activeTab = t.id;
        this._renderTabs();
        this.renderLeftPanel();
      });
      this.tabsEl.appendChild(btn);
    }
  }

  _createColorControl(label, currentHex, palette, onColorChange) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `<div class="cc-section-title">${label}</div>`;

    const bar = document.createElement('div');
    bar.className = 'cc-color-bar';
    const picker = document.createElement('input');
    picker.type = 'color';
    picker.className = 'cc-color-input';
    picker.value = currentHex;

    const hexInput = document.createElement('input');
    hexInput.type = 'text';
    hexInput.className = 'cc-hex-input';
    hexInput.maxLength = 7;
    hexInput.value = currentHex;

    picker.addEventListener('input', () => {
      hexInput.value = picker.value.toUpperCase();
      onColorChange(picker.value.toUpperCase(), false);
    });
    picker.addEventListener('change', () => {
      pushRecentColor(picker.value.toUpperCase());
    });
    hexInput.addEventListener('change', () => {
      const norm = normalizeHex(hexInput.value, currentHex);
      hexInput.value = norm;
      picker.value = norm;
      pushRecentColor(norm);
      onColorChange(norm, true);
    });

    bar.appendChild(picker);
    bar.appendChild(hexInput);
    wrap.appendChild(bar);

    if (palette && palette.length > 0) {
      const grid = document.createElement('div');
      grid.className = 'cc-swatch-grid';
      grid.style.marginTop = '8px';
      for (const entry of palette) {
        const hex = typeof entry === 'string' ? entry : entry.hex;
        const sw = document.createElement('button');
        sw.type = 'button';
        sw.className = 'cc-swatch';
        sw.style.background = hex;
        sw.title = typeof entry === 'string' ? hex : entry.name;
        sw.addEventListener('click', () => {
          picker.value = hex;
          hexInput.value = hex;
          pushRecentColor(hex);
          onColorChange(hex, true);
        });
        grid.appendChild(sw);
      }
      wrap.appendChild(grid);
    }

    return wrap;
  }

  renderLeftPanel() {
    const body = this.leftBodyEl;
    body.innerHTML = '';

    if (this.activeTab === 'body') {
      const presetTitle = document.createElement('div');
      presetTitle.className = 'cc-section-title';
      presetTitle.textContent = 'Body Presets';
      body.appendChild(presetTitle);

      const presetRow = document.createElement('div');
      presetRow.className = 'cc-pill-row';
      for (const preset of BODY_PRESETS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'cc-pill-btn';
        b.textContent = preset.name;
        b.addEventListener('click', () => {
          this._commitChange(
            (cfg) => { cfg.body = { ...preset.values }; },
            () => this.character.updateBody(this.config.body)
          );
          this.renderLeftPanel();
        });
        presetRow.appendChild(b);
      }
      body.appendChild(presetRow);

      const sliderTitle = document.createElement('div');
      sliderTitle.className = 'cc-section-title';
      sliderTitle.textContent = 'Proportions';
      body.appendChild(sliderTitle);

      for (const [key, spec] of Object.entries(BODY_PROPORTION_LIMITS)) {
        const val = this.config.body[key] ?? spec.default;
        const row = document.createElement('div');
        row.className = 'cc-slider-row';
        row.innerHTML = `
          <div class="cc-slider-head">
            <span>${spec.label}</span>
            <span class="cc-slider-val">${val.toFixed(2)}x</span>
          </div>
          <input class="cc-range" type="range" min="${spec.min}" max="${spec.max}" step="${spec.step}" value="${val}" />
        `;
        const range = row.querySelector('input');
        const valEl = row.querySelector('.cc-slider-val');
        range.addEventListener('input', () => {
          const v = parseFloat(range.value);
          this.config.body = clampBodyProportions({ ...this.config.body, [key]: v });
          valEl.textContent = `${this.config.body[key].toFixed(2)}x`;
          this.character?.updateBody(this.config.body);
        });
        range.addEventListener('change', () => {
          const v = parseFloat(range.value);
          this._commitChange(
            (cfg) => { cfg.body = clampBodyProportions({ ...cfg.body, [key]: v }); },
            () => this.character?.updateBody(this.config.body)
          );
        });
        body.appendChild(row);
      }
    } else if (this.activeTab === 'skin') {
      // Unified skin tone
      body.appendChild(
        this._createColorControl('Unified Skin Tone (Head, Neck, Hands, Arms)', this.config.colors.skinTone, SKIN_TONE_PALETTE, (hex) => {
          this._commitChange(
            (cfg) => {
              cfg.colors.skinTone = hex;
              cfg.colors.head = hex;
              cfg.colors.leftArm = hex;
              cfg.colors.rightArm = hex;
              cfg.colors.leftHand = hex;
              cfg.colors.rightHand = hex;
            },
            () => this.character.updateColors(this.config.colors)
          );
        })
      );

      // Individual part selector
      const partTitle = document.createElement('div');
      partTitle.className = 'cc-section-title';
      partTitle.textContent = 'Individual Body Part';
      body.appendChild(partTitle);

      const partRow = document.createElement('div');
      partRow.className = 'cc-pill-row';
      for (const part of COLORABLE_BODY_PARTS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `cc-pill-btn ${part.key === this.selectedBodyPart ? 'active' : ''}`;
        btn.textContent = part.label;
        btn.addEventListener('click', () => {
          this.selectedBodyPart = part.key;
          this.renderLeftPanel();
        });
        partRow.appendChild(btn);
      }
      body.appendChild(partRow);

      const partColor = this.config.colors[this.selectedBodyPart] || '#F3C6A5';
      body.appendChild(
        this._createColorControl(`Color: ${this.selectedBodyPart}`, partColor, VIBRANT_COLOR_PALETTE, (hex) => {
          this._commitChange(
            (cfg) => { cfg.colors[this.selectedBodyPart] = hex; },
            () => this.character.updateColors(this.config.colors)
          );
        })
      );

      const recent = getRecentColors();
      if (recent.length > 0) {
        const recTitle = document.createElement('div');
        recTitle.className = 'cc-section-title';
        recTitle.textContent = 'Recently Used Colors';
        body.appendChild(recTitle);

        const recGrid = document.createElement('div');
        recGrid.className = 'cc-swatch-grid';
        for (const hex of recent) {
          const sw = document.createElement('button');
          sw.type = 'button';
          sw.className = 'cc-swatch';
          sw.style.background = hex;
          sw.addEventListener('click', () => {
            this._commitChange(
              (cfg) => { cfg.colors[this.selectedBodyPart] = hex; },
              () => this.character.updateColors(this.config.colors)
            );
            this.renderLeftPanel();
          });
          recGrid.appendChild(sw);
        }
        body.appendChild(recGrid);
      }

      const actRow = document.createElement('div');
      actRow.className = 'cc-btn-row';
      const applyAllBtn = document.createElement('button');
      applyAllBtn.type = 'button';
      applyAllBtn.className = 'cc-btn';
      applyAllBtn.textContent = 'Apply to All Parts';
      applyAllBtn.addEventListener('click', () => {
        const col = this.config.colors[this.selectedBodyPart];
        this._commitChange(
          (cfg) => {
            for (const p of COLORABLE_BODY_PARTS) cfg.colors[p.key] = col;
          },
          () => this.character.updateColors(this.config.colors)
        );
      });

      const randColBtn = document.createElement('button');
      randColBtn.type = 'button';
      randColBtn.className = 'cc-btn';
      randColBtn.textContent = 'Randomize Colors';
      randColBtn.addEventListener('click', () => {
        this._commitChange(
          (cfg) => {
            for (const p of COLORABLE_BODY_PARTS) {
              cfg.colors[p.key] = VIBRANT_COLOR_PALETTE[Math.floor(Math.random() * VIBRANT_COLOR_PALETTE.length)];
            }
          },
          () => this.character.updateColors(this.config.colors)
        );
        this.renderLeftPanel();
      });

      actRow.appendChild(applyAllBtn);
      actRow.appendChild(randColBtn);
      body.appendChild(actRow);
    } else if (this.activeTab === 'face') {
      body.appendChild(this._renderItemSection('Eye Style', ASSET_CATALOG.eyes, this.config.face.eyes, (item) => {
        this._commitChange(
          (cfg) => { cfg.face.eyes = item.id; },
          () => this.character.updateFace(this.config.face)
        );
        this.renderLeftPanel();
      }));
      body.appendChild(
        this._createColorControl('Eye Color', this.config.face.eyeColor, VIBRANT_COLOR_PALETTE, (hex) => {
          this._commitChange(
            (cfg) => { cfg.face.eyeColor = hex; },
            () => this.character.updateFace(this.config.face)
          );
        })
      );
      body.appendChild(this._renderItemSection('Mouth Style', ASSET_CATALOG.mouths, this.config.face.mouth, (item) => {
        this._commitChange(
          (cfg) => { cfg.face.mouth = item.id; },
          () => this.character.updateFace(this.config.face)
        );
        this.renderLeftPanel();
      }));
      body.appendChild(
        this._createColorControl('Mouth Color', this.config.face.mouthColor, ['#7F1D1D', '#1E293B', '#BE123C', '#9A3412', '#F43F5E', '#000000'], (hex) => {
          this._commitChange(
            (cfg) => { cfg.face.mouthColor = hex; },
            () => this.character.updateFace(this.config.face)
          );
        })
      );
    } else if (this.activeTab === 'hair') {
      body.appendChild(this._renderItemSection('Hairstyle', ASSET_CATALOG.hair, this.config.hair.style, (item) => {
        this._commitChange(
          (cfg) => { cfg.hair.style = item.id; },
          () => this.character.updateHair(this.config.hair)
        );
        this.renderLeftPanel();
      }));
      body.appendChild(
        this._createColorControl('Hair Color', this.config.hair.color, VIBRANT_COLOR_PALETTE, (hex) => {
          this._commitChange(
            (cfg) => { cfg.hair.color = hex; },
            () => this.character.updateHair(this.config.hair)
          );
        })
      );

      const hairSliders = [
        { key: 'scale', label: 'Hair Size', min: 0.8, max: 1.3, step: 0.01 },
        { key: 'offsetY', label: 'Vertical Position', min: -0.12, max: 0.12, step: 0.01 },
        { key: 'offsetZ', label: 'Forward/Back Offset', min: -0.12, max: 0.12, step: 0.01 },
        { key: 'rotationY', label: 'Rotation Angle', min: -0.5, max: 0.5, step: 0.02 },
      ];
      for (const s of hairSliders) {
        const val = this.config.hair[s.key] ?? (s.key === 'scale' ? 1 : 0);
        const row = document.createElement('div');
        row.className = 'cc-slider-row';
        row.innerHTML = `
          <div class="cc-slider-head"><span>${s.label}</span><span class="cc-slider-val">${val.toFixed(2)}</span></div>
          <input class="cc-range" type="range" min="${s.min}" max="${s.max}" step="${s.step}" value="${val}" />
        `;
        const range = row.querySelector('input');
        const valEl = row.querySelector('.cc-slider-val');
        range.addEventListener('input', () => {
          const v = parseFloat(range.value);
          valEl.textContent = v.toFixed(2);
          this.config.hair[s.key] = v;
          this.character.updateHair(this.config.hair);
        });
        range.addEventListener('change', () => {
          const v = parseFloat(range.value);
          this._commitChange(
            (cfg) => { cfg.hair[s.key] = v; },
            () => this.character.updateHair(this.config.hair)
          );
        });
        body.appendChild(row);
      }
    } else if (this.activeTab === 'clothing') {
      const subRow = document.createElement('div');
      subRow.className = 'cc-pill-row';
      for (const sub of [
        { id: 'shirt', label: 'Upper Body' },
        { id: 'pants', label: 'Lower Body' },
        { id: 'shoes', label: 'Footwear' },
      ]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `cc-pill-btn ${this.selectedClothingSub === sub.id ? 'active' : ''}`;
        b.textContent = sub.label;
        b.addEventListener('click', () => {
          this.selectedClothingSub = sub.id;
          this.renderLeftPanel();
        });
        subRow.appendChild(b);
      }
      body.appendChild(subRow);

      const map = {
        shirt: { list: ASSET_CATALOG.shirts, colKey: 'shirtColor', accKey: 'shirtAccent', label: 'Upper Body' },
        pants: { list: ASSET_CATALOG.pants, colKey: 'pantsColor', accKey: 'pantsAccent', label: 'Lower Body' },
        shoes: { list: ASSET_CATALOG.shoes, colKey: 'shoesColor', accKey: 'shoesAccent', label: 'Footwear' },
      };
      const cur = map[this.selectedClothingSub];

      body.appendChild(this._renderItemSection(cur.label, cur.list, this.config.clothing[this.selectedClothingSub], (item) => {
        this._commitChange(
          (cfg) => {
            cfg.clothing[this.selectedClothingSub] = item.id;
            if (item.defaultColor && item.colorable) {
              cfg.clothing[cur.colKey] = item.defaultColor;
              cfg.clothing[cur.accKey] = item.accentColor || '#FFFFFF';
            }
          },
          () => this.character.updateClothing(this.config.clothing)
        );
        this.renderLeftPanel();
      }));

      body.appendChild(
        this._createColorControl('Primary Color', this.config.clothing[cur.colKey], VIBRANT_COLOR_PALETTE, (hex) => {
          this._commitChange(
            (cfg) => { cfg.clothing[cur.colKey] = hex; },
            () => this.character.updateClothing(this.config.clothing)
          );
        })
      );
      body.appendChild(
        this._createColorControl('Accent Color', this.config.clothing[cur.accKey], VIBRANT_COLOR_PALETTE, (hex) => {
          this._commitChange(
            (cfg) => { cfg.clothing[cur.accKey] = hex; },
            () => this.character.updateClothing(this.config.clothing)
          );
        })
      );
    } else if (this.activeTab === 'accessories') {
      const cats = ['All', ...new Set(ASSET_CATALOG.accessories.map((a) => a.category))];
      const catRow = document.createElement('div');
      catRow.className = 'cc-pill-row';
      for (const c of cats) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `cc-pill-btn ${this.selectedAccCat === c ? 'active' : ''}`;
        b.textContent = c;
        b.addEventListener('click', () => {
          this.selectedAccCat = c;
          this.renderLeftPanel();
        });
        catRow.appendChild(b);
      }
      body.appendChild(catRow);

      const filtered = this.selectedAccCat === 'All'
        ? ASSET_CATALOG.accessories
        : ASSET_CATALOG.accessories.filter((a) => a.category === this.selectedAccCat);

      const equippedIds = new Set(this.config.accessories.map((a) => a.id));
      const grid = document.createElement('div');
      grid.className = 'cc-item-grid';
      for (const item of filtered) {
        const isEq = equippedIds.has(item.id);
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `cc-item-card ${isEq ? 'selected' : ''}`;
        card.innerHTML = `
          <span class="cc-item-name">${item.name}</span>
          <span class="cc-item-meta">
            <span class="cc-rarity-dot cc-rarity-${item.rarity}"></span>
            <span>${item.category} • ${isEq ? 'Equipped' : item.attachment}</span>
          </span>
        `;
        card.addEventListener('click', () => {
          this._commitChange(
            (cfg) => {
              const idx = cfg.accessories.findIndex((a) => a.id === item.id);
              if (idx >= 0) {
                cfg.accessories.splice(idx, 1);
              } else {
                // Prevent incompatible slot overlap
                cfg.accessories = cfg.accessories.filter((a) => {
                  const meta = getAssetById(a.id);
                  return !meta || !item.slotGroup || meta.slotGroup !== item.slotGroup;
                });
                cfg.accessories.push({ id: item.id, color: item.defaultColor });
              }
            },
            () => this.character.updateAccessories(this.config.accessories)
          );
          this.renderLeftPanel();
        });
        grid.appendChild(card);
      }
      body.appendChild(grid);

      // Color customization for equipped accessories
      if (this.config.accessories.length > 0) {
        const lastAcc = this.config.accessories[this.config.accessories.length - 1];
        const meta = getAssetById(lastAcc.id);
        if (meta?.colorable) {
          body.appendChild(
            this._createColorControl(`Color: ${meta.name}`, lastAcc.color, VIBRANT_COLOR_PALETTE, (hex) => {
              this._commitChange(
                (cfg) => {
                  const found = cfg.accessories.find((a) => a.id === lastAcc.id);
                  if (found) found.color = hex;
                },
                () => this.character.updateAccessories(this.config.accessories)
              );
            })
          );
        }
      }
    } else if (this.activeTab === 'animation') {
      for (const cat of ['Basic', 'Combat', 'Fun']) {
        const list = ASSET_CATALOG.animations.filter((a) => a.category === cat);
        body.appendChild(this._renderItemSection(`${cat} Animations`, list, this.animCtrl.state, (item) => {
          this.animCtrl.setState(item.id, true);
          this.renderLeftPanel();
        }));
      }
    }
  }

  _renderItemSection(title, items, selectedId, onSelect) {
    const wrap = document.createElement('div');
    const h = document.createElement('div');
    h.className = 'cc-section-title';
    h.textContent = title;
    wrap.appendChild(h);

    const grid = document.createElement('div');
    grid.className = 'cc-item-grid';
    for (const item of items) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `cc-item-card ${item.id === selectedId ? 'selected' : ''}`;
      card.innerHTML = `
        <span class="cc-item-name">${item.name}</span>
        <span class="cc-item-meta">
          <span class="cc-rarity-dot cc-rarity-${item.rarity || 'common'}"></span>
          <span>${item.rarity || 'common'}</span>
        </span>
      `;
      card.addEventListener('click', () => onSelect(item));
      grid.appendChild(card);
    }
    wrap.appendChild(grid);
    return wrap;
  }

  renderRightPanel() {
    const presets = loadLocalPresets();
    const el = this.rightEl;
    el.innerHTML = `
      <div>
        <div class="cc-section-title">Character Name</div>
        <input id="cc-char-name" class="cc-input" type="text" maxlength="28" value="${this.config.name.replace(/"/g, '&quot;')}" />
      </div>
      <div>
        <div class="cc-section-title">Saved Presets (${presets.length})</div>
        <select id="cc-preset-select" class="cc-select"></select>
        <div class="cc-btn-row" style="margin-top:6px;">
          <button id="cc-btn-new-preset" class="cc-btn" type="button">+ New Slot</button>
          <button id="cc-btn-del-preset" class="cc-btn cc-btn-danger" type="button">Delete</button>
        </div>
      </div>
      <div>
        <div class="cc-section-title">Equipped Items</div>
        <div id="cc-equipped-list" class="cc-equipped-list"></div>
      </div>
      <div class="cc-btn-row">
        <button id="cc-btn-random" class="cc-btn" type="button">Randomize</button>
        <button id="cc-btn-reset" class="cc-btn" type="button">Reset Default</button>
      </div>
      <button id="cc-btn-save" class="cc-btn cc-btn-primary" type="button">Save Character</button>
      <button id="cc-btn-finish" class="cc-btn cc-btn-success" type="button">Finish &amp; Enter Game</button>
    `;

    const nameInput = el.querySelector('#cc-char-name');
    nameInput.addEventListener('input', () => {
      this.config.name = nameInput.value.trim() || 'Pirate Hero';
    });

    const presetSel = el.querySelector('#cc-preset-select');
    for (const p of presets) {
      const opt = document.createElement('option');
      opt.value = p.characterId;
      opt.textContent = p.name;
      if (p.characterId === this.config.characterId) opt.selected = true;
      presetSel.appendChild(opt);
    }
    presetSel.addEventListener('change', () => {
      const chosen = presets.find((p) => p.characterId === presetSel.value);
      if (chosen) {
        setActiveCharacterId(chosen.characterId);
        this.config = structuredClone(chosen);
        this.character.applyFullConfig(this.config);
        this.renderLeftPanel();
        this.renderRightPanel();
        this.onCharacterChanged(this.config);
      }
    });

    el.querySelector('#cc-btn-new-preset').addEventListener('click', async () => {
      const newId = 'character_' + Date.now().toString(36);
      const next = createDefaultCharacterConfig(newId, `Pirate #${presets.length + 1}`);
      await saveCharacterPreset(next);
      this.config = structuredClone(next);
      this.character.applyFullConfig(this.config);
      this.renderLeftPanel();
      this.renderRightPanel();
      this._showToast('Created new character slot!');
    });

    el.querySelector('#cc-btn-del-preset').addEventListener('click', async () => {
      const remaining = await deleteCharacterPreset(this.config.characterId);
      this.config = structuredClone(remaining[0]);
      this.character.applyFullConfig(this.config);
      this.renderLeftPanel();
      this.renderRightPanel();
      this._showToast('Deleted preset.');
    });

    const eqList = el.querySelector('#cc-equipped-list');
    const addChip = (label, onRemove) => {
      const row = document.createElement('div');
      row.className = 'cc-equipped-chip';
      row.innerHTML = `<span>${label}</span>`;
      if (onRemove) {
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'cc-equipped-remove';
        rm.textContent = '×';
        rm.title = 'Remove';
        rm.addEventListener('click', onRemove);
        row.appendChild(rm);
      }
      eqList.appendChild(row);
    };

    const hairMeta = getAssetById(this.config.hair.style);
    if (hairMeta && hairMeta.id !== 'hair_bald') {
      addChip(`Hair: ${hairMeta.name}`, () => {
        this._commitChange((c) => { c.hair.style = 'hair_bald'; }, () => this.character.updateHair(this.config.hair));
        this.renderLeftPanel();
      });
    }
    for (const slot of ['shirt', 'pants', 'shoes']) {
      const meta = getAssetById(this.config.clothing[slot]);
      if (meta && !meta.id.endsWith('_none')) {
        addChip(meta.name, () => {
          this._commitChange((c) => { c.clothing[slot] = `${slot}_none`; }, () => this.character.updateClothing(this.config.clothing));
          this.renderLeftPanel();
        });
      }
    }
    for (const acc of this.config.accessories) {
      const meta = getAssetById(acc.id);
      if (meta) {
        addChip(meta.name, () => {
          this._commitChange(
            (c) => { c.accessories = c.accessories.filter((a) => a.id !== acc.id); },
            () => this.character.updateAccessories(this.config.accessories)
          );
          this.renderLeftPanel();
        });
      }
    }

    el.querySelector('#cc-btn-random').addEventListener('click', () => {
      const rand = randomizeCharacterConfig(this.config.characterId, this.config.name);
      this._commitChange(
        () => { this.config = rand; },
        () => this.character.applyFullConfig(this.config)
      );
      this.renderLeftPanel();
    });

    el.querySelector('#cc-btn-reset').addEventListener('click', () => {
      const def = createDefaultCharacterConfig(this.config.characterId, this.config.name);
      this._commitChange(
        () => { this.config = def; },
        () => this.character.applyFullConfig(this.config)
      );
      this.renderLeftPanel();
    });

    el.querySelector('#cc-btn-save').addEventListener('click', async () => {
      this.config = await saveCharacterPreset(this.config);
      this.onCharacterChanged(this.config);
      this._showToast('Character saved!');
    });

    el.querySelector('#cc-btn-finish').addEventListener('click', async () => {
      this.config = await saveCharacterPreset(this.config);
      this.onCharacterChanged(this.config);
      this.close();
      this.onFinish(this.config);
    });
  }

  _showToast(msg) {
    const t = document.createElement('div');
    t.className = 'cc-toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2200);
  }

  dispose() {
    this.disposed = true;
    this.close();
  }
}
