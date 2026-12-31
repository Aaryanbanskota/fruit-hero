import {
  AVATARS,
  PUBLIC_SERVERS,
  ServerChannel,
  createPrivateServer,
  findServerByCode,
  getRandomPublicServer,
  getSelectedAvatar,
  loadCustomServers,
  setSelectedAvatar,
} from './serverManager.js';
import { AvatarPreviewStage } from './avatarPreview.js';
import { IslandWorld } from './islandWorld.js';
import { PlayerProgression, QUEST_TEMPLATES } from './rpgSystem.js';
import { playClickSound } from './sound.js';
import { CharacterCreatorUI } from './character/ui/characterCreator.js';
import { getActiveCharacter, syncFromSupabase } from './character/storage/characterStore.js';

const state = {
  screen: 'landing',
  avatar: getActiveCharacter(),
  pendingServer: null,
  activeServer: null,
  role: 'thief',
  createdServer: null,
  previewStage: null,
  islandWorld: null,
  serverChannel: null,
  progression: new PlayerProgression(),
  nearQuestNpc: false,
};

// DOM references
const screens = {
  landing: document.getElementById('screen-landing'),
  role: document.getElementById('screen-role'),
  island: document.getElementById('screen-island'),
};

const landingAvatarName = document.getElementById('landing-avatar-name');
const landingActions = document.getElementById('landing-actions');
const landingServerBox = document.getElementById('landing-server-box');
const inlineTabJoin = document.getElementById('inline-tab-join');
const inlineTabCreate = document.getElementById('inline-tab-create');
const inlinePanelJoin = document.getElementById('inline-panel-join');
const inlinePanelCreate = document.getElementById('inline-panel-create');
const inlineFormJoin = document.getElementById('inline-form-join');
const inlineInputCode = document.getElementById('inline-input-code');
const inlineJoinError = document.getElementById('inline-join-error');
const inlineServerList = document.getElementById('inline-server-list');
const inlineFormCreate = document.getElementById('inline-form-create');
const inlineInputName = document.getElementById('inline-input-name');
const inlineCreatedResult = document.getElementById('inline-created-result');
const inlineCreatedCode = document.getElementById('inline-created-code');
const inlineCreatedMeta = document.getElementById('inline-created-meta');
const inlineBtnCopy = document.getElementById('inline-btn-copy');
const inlineBtnEnter = document.getElementById('inline-btn-enter');

const roleServerBadge = document.getElementById('role-server-badge');
const modalHomeConfirm = document.getElementById('modal-home-confirm');

// Server modal elements
const modalServer = document.getElementById('modal-server');
const tabJoinServer = document.getElementById('tab-join-server');
const tabCreateServer = document.getElementById('tab-create-server');
const panelJoinServer = document.getElementById('panel-join-server');
const panelCreateServer = document.getElementById('panel-create-server');
const formJoinCode = document.getElementById('form-join-code');
const inputServerCode = document.getElementById('input-server-code');
const joinCodeError = document.getElementById('join-code-error');
const serverListEl = document.getElementById('server-list');

const formCreateServer = document.getElementById('form-create-server');
const inputServerName = document.getElementById('input-server-name');
const createdResultEl = document.getElementById('created-server-result');
const createdCodeEl = document.getElementById('created-server-code');
const createdMetaEl = document.getElementById('created-server-meta');
const btnCopyCode = document.getElementById('btn-copy-code');
const btnEnterCreatedServer = document.getElementById('btn-enter-created-server');

// Avatar modal elements
const modalAvatar = document.getElementById('modal-avatar');
const avatarGrid = document.getElementById('avatar-grid');

// Island HUD elements
const hudServerPill = document.getElementById('hud-server-pill');
const hudChatPanel = document.getElementById('hud-chat-panel');
const chatMessagesEl = document.getElementById('chat-messages');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const hudLevelVal = document.getElementById('hud-level-val');
const hudRoleTag = document.getElementById('hud-role-tag');
const hudXpFill = document.getElementById('hud-xp-fill');
const hudHealthFill = document.getElementById('hud-health-fill');
const hudEnergyFill = document.getElementById('hud-energy-fill');
const hudFruitCount = document.getElementById('hud-fruit-count');
const modalGameMenu = document.getElementById('modal-game-menu');

function showScreen(name) {
  state.screen = name;
  Object.entries(screens).forEach(([key, el]) => {
    el.classList.toggle('active', key === name);
  });

  if (name === 'landing') {
    if (!state.previewStage) {
      state.previewStage = new AvatarPreviewStage(
        document.getElementById('avatar-preview-container'),
        state.avatar
      );
    } else {
      state.previewStage.setVisible(true);
    }
  } else if (state.previewStage) {
    if (name === 'island') {
      state.previewStage.dispose();
      state.previewStage = null;
    } else {
      state.previewStage.setVisible(false);
    }
  }

  if (name !== 'island' && state.islandWorld) {
    state.islandWorld.dispose();
    state.islandWorld = null;
  }

  if (name !== 'island' && state.serverChannel) {
    state.serverChannel.send({
      type: 'system',
      text: `${state.avatar.name} left the server.`,
    });
    state.serverChannel.close();
    state.serverChannel = null;
  }
}

function openModal(el) {
  el.classList.remove('hidden');
}

function closeModal(el) {
  el.classList.add('hidden');
}

function closeAllModals() {
  closeModal(modalServer);
  closeModal(modalAvatar);
  closeModal(modalGameMenu);
  closeModal(modalHomeConfirm);
  closeModal(document.getElementById('modal-player-menu'));
  closeModal(document.getElementById('modal-stats'));
  closeModal(document.getElementById('modal-quest'));
  closeModal(document.getElementById('modal-inventory'));
}

let activeInvTab = 'backpack';

function renderInventoryModal() {
  const filterVal = document.getElementById('inv-category-filter').value;
  const query = document.getElementById('inv-search-input').value.trim().toLowerCase();
  const grid = document.getElementById('inv-grid');
  grid.innerHTML = '';

  const tabItems = state.progression.inventory.filter((it) => it.tab === activeInvTab);
  const allOpt = document.querySelector('#inv-category-filter option[value="all"]');
  if (allOpt) allOpt.textContent = `All (${state.progression.inventory.length})`;

  const filtered = tabItems.filter((it) => {
    const matchCat = filterVal === 'all' || it.category === filterVal;
    const matchQuery = !query || it.name.toLowerCase().includes(query) || it.badge.toLowerCase().includes(query);
    return matchCat && matchQuery;
  });

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.style.cssText = 'grid-column:1/-1;text-align:center;color:#9ca3af;padding:40px 0;font-weight:700;';
    empty.textContent = 'No items found in this tab.';
    grid.appendChild(empty);
    return;
  }

  filtered.forEach((item) => {
    const card = document.createElement('button');
    card.type = 'button';
    const isEquipped = state.progression.equippedItemId === item.id;
    card.className = `inv-item-card rarity-${item.rarity}${isEquipped ? ' equipped' : ''}`;

    const badge = document.createElement('span');
    badge.className = 'inv-item-badge';
    badge.textContent = isEquipped ? 'Equipped' : item.badge;

    const cat = document.createElement('span');
    cat.className = 'inv-item-cat';
    cat.textContent = item.category;

    const icon = document.createElement('span');
    icon.className = 'inv-item-icon';
    icon.innerHTML = SVG_ICONS[item.iconKey] || SVG_ICONS.sword;

    const bottom = document.createElement('div');
    bottom.className = 'inv-item-bottom';
    const qty = document.createElement('span');
    qty.textContent = item.qty > 1 ? String(item.qty) : '';
    const name = document.createElement('span');
    name.textContent = item.name;
    bottom.appendChild(qty);
    bottom.appendChild(name);

    card.appendChild(badge);
    card.appendChild(cat);
    card.appendChild(icon);
    card.appendChild(bottom);

    card.addEventListener('click', () => {
      state.progression.equippedItemId = item.id;
      if (['Combat', 'Fruit', 'Sword'].includes(item.category)) {
        state.progression.selectedWeapon = item.category.toLowerCase();
      }
      if (item.category === 'Combat') {
        toggleCombat(true);
      }
      appendChatMessage('system', `Equipped ${item.name} (${item.category})!`);
      renderInventoryModal();
    });

    grid.appendChild(card);
  });
}

function updateQuestBoxUI() {
  const box = document.getElementById('hud-quest-box');
  const q = state.progression.activeQuest;
  if (!q) {
    box.classList.add('hidden');
    return;
  }
  box.classList.remove('hidden');
  document.getElementById('quest-box-title').textContent = q.title;
  document.getElementById('quest-box-target-name').textContent = q.targetName;
  document.getElementById('quest-box-target').textContent = `${q.progress}/${q.requiredCount}`;
  const pct = Math.min(100, Math.round((q.progress / Math.max(1, q.requiredCount)) * 100));
  document.getElementById('quest-box-fill').style.width = `${pct}%`;
  document.getElementById('quest-reward-cash').textContent = `$${q.rewardCoins}`;
  document.getElementById('quest-reward-xp').textContent = `${q.rewardXp} exp`;
}

document.getElementById('btn-quest-collapse')?.addEventListener('click', () => {
  document.getElementById('fq-body')?.classList.toggle('collapsed');
});

let comboDamageTotal = 0;
let comboDamageTimer = null;
function showComboDamage(amount) {
  const el = document.getElementById('hud-damage-counter');
  const valEl = document.getElementById('hud-damage-val');
  if (!el || !valEl) return;
  comboDamageTotal += amount;
  valEl.textContent = comboDamageTotal;
  el.classList.remove('hidden');
  clearTimeout(comboDamageTimer);
  comboDamageTimer = setTimeout(() => {
    comboDamageTotal = 0;
    el.classList.add('hidden');
  }, 1600);
}

const SVG_ICONS = {
  fist: '<svg class="stat-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 11V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2"/><path d="M14 10V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v6"/><path d="M10 10.5V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/></svg>',
  shield: '<svg class="stat-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l7 4v6c0 5-3.5 9-7 10-3.5-1-7-5-7-10V6l7-4z"/></svg>',
  sword: '<svg class="stat-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5"/><line x1="13" y1="19" x2="19" y2="13"/><line x1="16" y1="16" x2="20" y2="20"/></svg>',
  gun: '<svg class="stat-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 8h15l2 3H8l-2 7H3l1-7H3V8z"/></svg>',
  flame: '<svg class="stat-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2c1.5 3 4 4.5 4 8a4 4 0 1 1-8 0c0-2 1-3.5 2-5 0 2 1 3 2 3z"/></svg>',
  rocket: '<svg class="stat-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/></svg>',
  coat: '<svg class="stat-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 4l4 2 4 4-2 3-2-1v8H8v-8l-2 1-2-3 4-4 4-2z"/></svg>',
  key: '<svg class="stat-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="7.5" cy="15.5" r="4.5"/><path d="M21 2l-9.6 9.6"/><path d="M15.5 7.5l3 3"/></svg>',
  coin: '<svg class="stat-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v10"/><path d="M14.5 9.5a2.5 2.5 0 0 0-5 0c0 2 5 2 5 4.5a2.5 2.5 0 0 1-5 0"/></svg>',
  lock: '<svg class="stat-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  arrow: '<svg class="stat-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>',
};

function renderStatsModal() {
  const p = state.progression;
  const derived = p.getDerived();
  document.getElementById('stats-points-val').textContent = String(p.statPoints);
  document.getElementById('stats-derived-summary').textContent =
    `Max Health: ${derived.maxHealth} • Max Energy: ${derived.maxEnergy} • Defense: ${derived.defense} • Attack DMG: ${derived.attackDamage}`;

  const rows = [
    { key: 'melee', iconKey: 'fist', name: 'Melee', color: '#f87171', desc: 'Increases Melee damage, Energy & Health' },
    { key: 'defense', iconKey: 'shield', name: 'Defense', color: '#60a5fa', desc: 'Increases Health, Defense & Energy' },
    { key: 'sword', iconKey: 'sword', name: 'Sword', color: '#4ade80', desc: 'Increases Sword damage' },
    { key: 'gun', iconKey: 'gun', name: 'Gun', color: '#fbbf24', desc: 'Increases Gun damage' },
    { key: 'fruit', iconKey: 'flame', name: 'Fruit', color: '#c084fc', desc: 'Increases Fruit damage & Energy' },
  ];

  const list = document.getElementById('stats-list');
  list.innerHTML = '';
  rows.forEach((r) => {
    const row = document.createElement('div');
    row.className = 'blox-stat-row';

    const left = document.createElement('div');
    left.className = 'blox-stat-left';

    const icon = document.createElement('span');
    icon.className = 'blox-stat-icon';
    icon.style.color = r.color;
    icon.innerHTML = SVG_ICONS[r.iconKey] || '';

    const textWrap = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'blox-stat-name';
    title.style.color = r.color;
    title.textContent = r.name;

    const sub = document.createElement('div');
    sub.className = 'blox-stat-desc';
    sub.textContent = r.desc;

    textWrap.appendChild(title);
    textWrap.appendChild(sub);
    left.appendChild(icon);
    left.appendChild(textWrap);

    const right = document.createElement('div');
    right.className = 'blox-stat-right';

    const lv = document.createElement('span');
    lv.className = 'blox-stat-lv';
    lv.textContent = `Lv. ${p.stats[r.key]}`;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'blox-plus-btn';
    btn.textContent = '+1';
    btn.disabled = p.statPoints <= 0;
    btn.addEventListener('click', () => {
      if (p.allocateStat(r.key)) {
        if (state.islandWorld) state.islandWorld.syncDerivedCaps();
        renderStatsModal();
      }
    });

    right.appendChild(lv);
    right.appendChild(btn);
    row.appendChild(left);
    row.appendChild(right);
    list.appendChild(row);
  });
}

function openQuestModal() {
  const list = document.getElementById('quest-list');
  const dialogueText = document.getElementById('fnpc-dialogue-text');
  list.innerHTML = '';

  const available = QUEST_TEMPLATES.find((q) => state.progression.level >= q.minLevel && (!state.progression.activeQuest || state.progression.activeQuest.id !== q.id)) || QUEST_TEMPLATES[0];
  if (dialogueText && available) {
    dialogueText.innerHTML = `Hey there! There are some ${available.targetName.toLowerCase()} bullying us, can you help us? I will give you <span class="fnpc-cash">$${available.rewardCoins}</span> and <span class="fnpc-xp">${available.rewardXp} exp</span>`;
  }

  QUEST_TEMPLATES.forEach((q) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fnpc-choice-btn';

    const isActive = state.progression.activeQuest && state.progression.activeQuest.id === q.id;
    const locked = state.progression.level < q.minLevel;
    btn.disabled = isActive || locked;
    const iconSvg = isActive || !locked
      ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'
      : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="2.2"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
    const labelText = isActive
      ? `${q.title} (Active)`
      : locked
        ? `${q.title} (Lv ${q.minLevel}+)`
        : `Accept Quest: ${q.title}`;
    btn.innerHTML = `${iconSvg}<span>${labelText}</span>`;

    btn.addEventListener('click', () => {
      state.progression.acceptQuest(q.id);
      updateQuestBoxUI();
      closeModal(document.getElementById('modal-quest'));
      appendChatMessage('system', `Accepted Quest: ${q.title} (Defeat ${q.requiredCount}x ${q.targetName})`);
    });

    list.appendChild(btn);
  });

  const nevermind = document.createElement('button');
  nevermind.type = 'button';
  nevermind.className = 'fnpc-choice-btn';
  nevermind.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg><span>Nevermind</span>';
  nevermind.addEventListener('click', () => closeModal(document.getElementById('modal-quest')));
  list.appendChild(nevermind);

  openModal(document.getElementById('modal-quest'));
}

let toastAlternateIdx = 0;

function spawnRewardToast(lines) {
  const feed = document.getElementById('reward-feed');
  if (!feed) return;
  const dirClass = toastAlternateIdx % 2 === 0 ? 'dir-right' : 'dir-left';
  toastAlternateIdx += 1;

  const box = document.createElement('div');
  box.className = `reward-toast ${dirClass}`;
  lines.forEach(({ cls, text }) => {
    const line = document.createElement('div');
    line.className = cls;
    line.textContent = text;
    box.appendChild(line);
  });

  feed.appendChild(box);
  setTimeout(() => {
    if (box.parentNode === feed) feed.removeChild(box);
  }, 1900);
}

function showLevelUpSequence(startLevel, count, prefix = 'LEVEL UP!') {
  const steps = Math.min(20, Math.max(1, count));
  const start = Math.max(1, startLevel - steps + 1);
  for (let i = 0; i < steps; i++) {
    const lv = start + i;
    setTimeout(() => {
      spawnRewardToast([{ cls: 'rt-level', text: `${prefix} (${lv.toLocaleString()})` }]);
    }, i * 160);
  }
}

function showLevelUpBanner(newLevel) {
  const banner = document.getElementById('hud-levelup-banner');
  document.getElementById('levelup-sub').textContent = `Level ${newLevel.toLocaleString()}`;
  banner.classList.remove('hidden');
  banner.style.animation = 'none';
  void banner.offsetWidth;
  banner.style.animation = '';
  clearTimeout(showLevelUpBanner._t);
  showLevelUpBanner._t = setTimeout(() => banner.classList.add('hidden'), 1400);
}

function goToRoleSelection(server) {
  state.pendingServer = server;
  const label = server.isPublic
    ? `Public Server: ${server.name} (${server.players}/${server.maxPlayers})`
    : `Private Server: ${server.name} • Code: ${server.code} (Max ${server.maxPlayers})`;
  roleServerBadge.textContent = label;
  closeAllModals();
  showScreen('role');
}

function enterIsland(role) {
  state.role = role;
  state.activeServer = state.pendingServer || getRandomPublicServer();
  showScreen('island');

  const srv = state.activeServer;
  hudServerPill.textContent = srv.isPublic
    ? `${srv.name} (${srv.players}/${srv.maxPlayers})`
    : `${srv.name} • Code: ${srv.code} (${srv.players}/${srv.maxPlayers})`;

  chatMessagesEl.innerHTML = '';

  appendChatMessage('system', `Joined ${srv.name} as ${role.toUpperCase()}!`);
  if (!srv.isPublic) {
    appendChatMessage('system', `Share code "${srv.code}" so friends can join (max ${srv.maxPlayers} players).`);
  }

  state.serverChannel = new ServerChannel(srv.code, (msg) => {
    if (msg.type === 'chat') {
      appendChatMessage('player', msg.text, msg.sender);
    } else if (msg.type === 'system') {
      appendChatMessage('system', msg.text);
    }
  });
  state.serverChannel.send({
    type: 'system',
    text: `${state.avatar.name} (${role}) joined the island.`,
  });

  const loadingOverlay = document.getElementById('island-loading-overlay');
  loadingOverlay.classList.remove('hidden');

  const host = document.getElementById('island-canvas-container');
  const minimap = document.getElementById('hud-minimap');
  state.nearQuestNpc = false;
  document.getElementById('btn-npc-interact').classList.add('hidden');
  updateQuestBoxUI();

  state.islandWorld = new IslandWorld(host, minimap, {
    avatar: state.avatar,
    role,
    progression: state.progression,
    onReady: () => {
      loadingOverlay.classList.add('hidden');
    },
    onDamageDealt: (dmg) => {
      showComboDamage(dmg);
    },
    onNearQuestNpc: (isNear) => {
      state.nearQuestNpc = isNear;
      document.getElementById('btn-npc-interact').classList.toggle('hidden', !isNear);
    },
    onLevelUp: (newLevel) => {
      showLevelUpBanner(newLevel);
    },
    onEnemyDefeat: (enemyType, enemyName) => {
      const res = state.progression.recordEnemyDefeat(enemyType);
      appendChatMessage('system', `Defeated ${enemyName}!`);
      const toastLines = [];
      if (res && res.earnedCoins > 0) {
        toastLines.push({ cls: 'rt-money', text: `Earned $${res.earnedCoins.toLocaleString()}` });
      }
      if (res && res.masteryGained > 0) {
        toastLines.push({
          cls: 'rt-mastery',
          text: `<Combat> MASTERY LEVEL UP! (${state.progression.combatMastery})`,
        });
      }
      if (res && res.earnedXp > 0) {
        toastLines.push({ cls: 'rt-exp', text: `Earned ${res.earnedXp.toLocaleString()} Exp.` });
      }
      if (toastLines.length) spawnRewardToast(toastLines);

      if (res && res.completed) {
        appendChatMessage(
          'system',
          `Quest Complete: ${res.quest.title}! +${res.quest.rewardXp} XP, +$${res.quest.rewardCoins} Coins!`
        );
      }
      if (res && res.levelsGained > 0) {
        appendChatMessage(
          'system',
          `LEVEL UP! You are now Level ${state.progression.level} (+${res.levelsGained * 3} Stat Points)!`
        );
        showLevelUpSequence(state.progression.level, res.levelsGained, 'LEVEL UP!');
        if (state.islandWorld) state.islandWorld.triggerLevelUpEffect(state.progression.level);
      }
      updateQuestBoxUI();
      if (state.islandWorld) state.islandWorld.syncDerivedCaps();
    },
    onChestCollect: (coins) => {
      appendChatMessage('system', `Opened Treasure Chest! +$${coins} Coins!`);
    },
    onStatsChange: ({ health, maxHealth, energy, maxEnergy, level, xp, xpToNext, coins, fragments, combatMastery }) => {
      hudHealthFill.style.width = `${Math.max(0, Math.min(100, (health / maxHealth) * 100))}%`;
      hudEnergyFill.style.width = `${Math.max(0, Math.min(100, (energy / maxEnergy) * 100))}%`;
      document.getElementById('hud-health-label').textContent = `Health ${Math.round(health)}/${maxHealth}`;
      document.getElementById('hud-energy-label').textContent = `Energy ${Math.round(energy)}/${maxEnergy}`;
      hudLevelVal.textContent = String(level);
      hudXpFill.style.width = `${Math.max(0, Math.min(100, (xp / xpToNext) * 100))}%`;
      document.getElementById('hud-xp-text').textContent = `${xp.toLocaleString()} / ${xpToNext.toLocaleString()}`;
      document.getElementById('hud-coins-val').textContent = coins.toLocaleString();
      document.getElementById('hud-frag-val').textContent = (fragments || 0).toLocaleString();
      if (combatSelected) renderSkillPanel();
    },
  });
}

function appendChatMessage(kind, text, sender = '') {
  const row = document.createElement('div');
  row.className = `chat-msg ${kind}`;
  if (kind === 'system') {
    row.textContent = text;
  } else {
    const strong = document.createElement('strong');
    strong.textContent = `${sender}: `;
    row.appendChild(strong);
    row.appendChild(document.createTextNode(text));
  }
  chatMessagesEl.appendChild(row);
  chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
}

function setServerTab(tab) {
  const isJoin = tab === 'join';
  tabJoinServer.classList.toggle('active', isJoin);
  tabCreateServer.classList.toggle('active', !isJoin);
  panelJoinServer.classList.toggle('active', isJoin);
  panelCreateServer.classList.toggle('active', !isJoin);
  joinCodeError.classList.add('hidden');
}

function setInlineServerTab(tab) {
  const isJoin = tab === 'join';
  inlineTabJoin.classList.toggle('active', isJoin);
  inlineTabCreate.classList.toggle('active', !isJoin);
  inlinePanelJoin.classList.toggle('active', isJoin);
  inlinePanelCreate.classList.toggle('active', !isJoin);
  inlineJoinError.classList.add('hidden');
}

function renderServerListInto(container) {
  const custom = loadCustomServers();
  const all = [...custom, ...PUBLIC_SERVERS];
  container.innerHTML = '';

  all.forEach((srv) => {
    const row = document.createElement('div');
    row.className = 'server-row';

    const info = document.createElement('div');
    info.className = 'server-row-info';

    const title = document.createElement('div');
    title.className = 'server-row-name';
    title.textContent = srv.name;

    const meta = document.createElement('div');
    meta.className = 'server-row-meta';
    meta.textContent = `${srv.isPublic ? 'Public' : 'Private'} • Code: ${srv.code} • ${srv.players}/${srv.maxPlayers} players`;

    info.appendChild(title);
    info.appendChild(meta);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-secondary';
    btn.textContent = 'Join';
    btn.addEventListener('click', () => goToRoleSelection(srv));

    row.appendChild(info);
    row.appendChild(btn);
    container.appendChild(row);
  });
}

function renderServerList() {
  renderServerListInto(serverListEl);
  renderServerListInto(inlineServerList);
}

function renderAvatarGrid() {
  avatarGrid.innerHTML = '';
  AVATARS.forEach((av) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `avatar-option ${av.id === state.avatar.id ? 'selected' : ''}`;

    const swatch = document.createElement('div');
    swatch.className = 'avatar-swatch';
    swatch.style.background = av.tint || '#8b7355';

    const name = document.createElement('div');
    name.className = 'avatar-option-name';
    name.textContent = av.name;

    const sub = document.createElement('div');
    sub.className = 'avatar-option-sub';
    sub.textContent = `${av.subtitle} (${av.badge})`;

    btn.appendChild(swatch);
    btn.appendChild(name);
    btn.appendChild(sub);

    btn.addEventListener('click', () => {
      state.avatar = setSelectedAvatar(av.id);
      landingAvatarName.textContent = state.avatar.name;
      if (state.previewStage) {
        state.previewStage.setAvatar(state.avatar);
      }
      renderAvatarGrid();
      closeModal(modalAvatar);
    });

    avatarGrid.appendChild(btn);
  });
}

// =========================================================
// Event Listeners
// =========================================================
// Global instant click sound for all buttons
document.addEventListener('click', (e) => {
  if (e.target && e.target.closest('button')) {
    playClickSound();
  }
});

document.getElementById('btn-play').addEventListener('click', () => {
  goToRoleSelection(getRandomPublicServer());
});

document.getElementById('btn-join-server').addEventListener('click', () => {
  landingActions.classList.add('hidden');
  landingServerBox.classList.remove('hidden');
  setInlineServerTab('join');
  renderServerList();
});

document.getElementById('btn-inline-server-back').addEventListener('click', () => {
  landingServerBox.classList.add('hidden');
  landingActions.classList.remove('hidden');
});

inlineTabJoin.addEventListener('click', () => setInlineServerTab('join'));
inlineTabCreate.addEventListener('click', () => setInlineServerTab('create'));

inlineFormJoin.addEventListener('submit', (e) => {
  e.preventDefault();
  const code = inlineInputCode.value.trim().toUpperCase();
  const found = findServerByCode(code);
  if (!found) {
    inlineJoinError.textContent = `No server found with code "${code}".`;
    inlineJoinError.classList.remove('hidden');
    return;
  }
  inlineJoinError.classList.add('hidden');
  inlineInputCode.value = '';
  goToRoleSelection(found);
});

inlineFormCreate.addEventListener('submit', (e) => {
  e.preventDefault();
  try {
    const server = createPrivateServer(inlineInputName.value);
    state.createdServer = server;
    inlineCreatedCode.textContent = server.code;
    inlineCreatedMeta.textContent = `${server.name} • Max ${server.maxPlayers} players`;
    inlineCreatedResult.classList.remove('hidden');
    inlineInputName.value = '';
    renderServerList();
  } catch (err) {
    alert(err.message);
  }
});

inlineBtnCopy.addEventListener('click', async () => {
  if (!state.createdServer) return;
  try {
    await navigator.clipboard.writeText(state.createdServer.code);
    inlineBtnCopy.textContent = 'Copied!';
    setTimeout(() => {
      inlineBtnCopy.textContent = 'Copy';
    }, 1500);
  } catch {
    inlineBtnCopy.textContent = state.createdServer.code;
  }
});

inlineBtnEnter.addEventListener('click', () => {
  if (state.createdServer) {
    goToRoleSelection(state.createdServer);
  }
});

const characterCreator = new CharacterCreatorUI(
  document.getElementById('screen-creator'),
  {
    onCharacterChanged: (cfg) => {
      state.avatar = cfg;
      landingAvatarName.textContent = cfg.name;
      if (state.previewStage) {
        state.previewStage.setAvatar(cfg);
      }
    },
    onBack: (cfg) => {
      state.avatar = cfg;
      landingAvatarName.textContent = cfg.name;
      if (state.previewStage) {
        state.previewStage.setAvatar(cfg);
        state.previewStage.setVisible(true);
      }
    },
    onFinish: (cfg) => {
      state.avatar = cfg;
      landingAvatarName.textContent = cfg.name;
      if (state.previewStage) {
        state.previewStage.setAvatar(cfg);
      }
      goToRoleSelection(getRandomPublicServer());
    },
  }
);

document.getElementById('btn-change-avatar').addEventListener('click', () => {
  state.previewStage?.setVisible(false);
  characterCreator.open(state.avatar);
});

document.getElementById('btn-role-back').addEventListener('click', () => {
  showScreen('landing');
});

document.querySelectorAll('.role-card').forEach((card) => {
  card.addEventListener('click', () => {
    enterIsland(card.dataset.role);
  });
});

tabJoinServer.addEventListener('click', () => setServerTab('join'));
tabCreateServer.addEventListener('click', () => setServerTab('create'));

formJoinCode.addEventListener('submit', (e) => {
  e.preventDefault();
  const code = inputServerCode.value.trim().toUpperCase();
  const found = findServerByCode(code);
  if (!found) {
    joinCodeError.textContent = `No server found with code "${code}". Check the code or create your own server.`;
    joinCodeError.classList.remove('hidden');
    return;
  }
  joinCodeError.classList.add('hidden');
  inputServerCode.value = '';
  goToRoleSelection(found);
});

formCreateServer.addEventListener('submit', (e) => {
  e.preventDefault();
  try {
    const server = createPrivateServer(inputServerName.value);
    state.createdServer = server;
    createdCodeEl.textContent = server.code;
    createdMetaEl.textContent = `Server: ${server.name} • Max Players: ${server.maxPlayers}`;
    createdResultEl.classList.remove('hidden');
    inputServerName.value = '';
    renderServerList();
  } catch (err) {
    alert(err.message);
  }
});

btnCopyCode.addEventListener('click', async () => {
  if (!state.createdServer) return;
  try {
    await navigator.clipboard.writeText(state.createdServer.code);
    btnCopyCode.textContent = 'Copied!';
    setTimeout(() => {
      btnCopyCode.textContent = 'Copy';
    }, 1500);
  } catch {
    btnCopyCode.textContent = state.createdServer.code;
  }
});

btnEnterCreatedServer.addEventListener('click', () => {
  if (state.createdServer) {
    goToRoleSelection(state.createdServer);
  }
});

// Modal close buttons
document.querySelectorAll('[data-close-modal]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = document.getElementById(btn.dataset.closeModal);
    if (target) closeModal(target);
  });
});

// Island HUD controls: Home opens the Home overlay (Home, Setting, Help, Profile, R/L/Esc)
const confirmModalTitle = document.getElementById('confirm-modal-title');
let pendingConfirmAction = null;

function openConfirmPrompt(title, onYes) {
  confirmModalTitle.textContent = title;
  pendingConfirmAction = onYes;
  openModal(modalHomeConfirm);
}

document.getElementById('btn-hud-home').addEventListener('click', openGameMenu);

document.getElementById('btn-confirm-yes').addEventListener('click', () => {
  closeModal(modalHomeConfirm);
  if (pendingConfirmAction) {
    const fn = pendingConfirmAction;
    pendingConfirmAction = null;
    fn();
  }
});

document.getElementById('btn-confirm-cancel').addEventListener('click', () => {
  pendingConfirmAction = null;
  closeModal(modalHomeConfirm);
});

document.getElementById('btn-hud-chat').addEventListener('click', () => {
  hudChatPanel.classList.toggle('hidden');
  if (!hudChatPanel.classList.contains('hidden')) {
    chatInput.focus();
  }
});

document.getElementById('btn-chat-close').addEventListener('click', () => {
  hudChatPanel.classList.add('hidden');
});

const ADMIN_STORAGE_KEY = 'fruit_hero_admin_power_v1';

function parseAdminAmount(raw) {
  const cleaned = (raw || '').trim().toLowerCase().replace(/,/g, '');
  const match = cleaned.match(/^(\d+(?:\.\d+)?)\s*(k|thousand|m|million|b|billion)?$/);
  if (!match) return null;
  const num = parseFloat(match[1]);
  const unit = match[2] || '';
  const multipliers = {
    '': 1,
    k: 1e3,
    thousand: 1e3,
    m: 1e6,
    million: 1e6,
    b: 1e9,
    billion: 1e9,
  };
  return Math.floor(num * (multipliers[unit] || 1));
}

function handleAdminCommand(text) {
  if (localStorage.getItem(ADMIN_STORAGE_KEY) !== 'true') {
    appendChatMessage('system', 'Admin Power is OFF. Enable it at /ac first.');
    return;
  }

  const parts = text.slice(1).trim().split(/\s+/);
  const cmd = (parts[0] || '').toLowerCase();
  const argStr = parts.slice(1).join(' ');

  if (cmd === 'level' || cmd === 'lv') {
    const val = parseAdminAmount(argStr);
    if (val === null || val < 0) {
      appendChatMessage('system', 'Usage: /level <number> (e.g. /level 3000)');
      return;
    }
    const prevLevel = state.progression.level;
    state.progression.level = val;
    state.progression.xp = 0;
    if (val > prevLevel) {
      state.progression.statPoints += (val - prevLevel) * 3;
      showLevelUpSequence(val, val - prevLevel, 'LEVEL UP!');
    }
    if (state.islandWorld) {
      state.islandWorld.syncDerivedCaps();
      state.islandWorld.triggerLevelUpEffect(val);
    }
    appendChatMessage('system', `[ADMIN] Level set to ${val.toLocaleString()}!`);
    return;
  }

  if (cmd === 'money' || cmd === 'coins' || cmd === 'beli') {
    const val = parseAdminAmount(argStr);
    if (val === null || val < 0) {
      appendChatMessage('system', 'Usage: /money <amount> (e.g. /money 48 million, /money 48M, /money 48000)');
      return;
    }
    state.progression.coins += val;
    if (state.islandWorld) state.islandWorld._emitStats();
    appendChatMessage('system', `[ADMIN] Added $${val.toLocaleString()} Coins!`);
    return;
  }

  if (cmd === 'frag' || cmd === 'f') {
    const val = parseAdminAmount(argStr);
    if (val === null || val < 0) {
      appendChatMessage('system', 'Usage: /frag <amount>');
      return;
    }
    state.progression.fragments += val;
    if (state.islandWorld) state.islandWorld._emitStats();
    appendChatMessage('system', `[ADMIN] Added F ${val.toLocaleString()}!`);
    return;
  }

  if (cmd === 'points' || cmd === 'statpoints') {
    const val = parseAdminAmount(argStr);
    if (val === null || val < 0) {
      appendChatMessage('system', 'Usage: /points <number>');
      return;
    }
    state.progression.statPoints += val;
    if (state.islandWorld) state.islandWorld._emitStats();
    appendChatMessage('system', `[ADMIN] Added ${val.toLocaleString()} Stat Points!`);
    return;
  }

  if (cmd === 'heal') {
    if (state.islandWorld) {
      const derived = state.progression.getDerived();
      state.islandWorld.health = derived.maxHealth;
      state.islandWorld.energy = derived.maxEnergy;
      state.islandWorld._emitStats();
    }
    appendChatMessage('system', '[ADMIN] Health & Energy restored!');
    return;
  }

  if (cmd === 'mastery') {
    let target = state.progression.selectedWeapon || 'combat';
    let numRaw = argStr;
    if (parts.length >= 2 && ['combat', 'fruit', 'sword'].includes(parts[1].toLowerCase())) {
      target = parts[1].toLowerCase();
      numRaw = parts.slice(2).join(' ');
    }
    const val = parseAdminAmount(numRaw);
    if (val === null || val < 1) {
      appendChatMessage('system', 'Usage: /mastery [combat|fruit|sword] <number> (e.g. /mastery 25 or /mastery fruit 50)');
      return;
    }
    const res = state.progression.setMastery(target, val);
    if (state.islandWorld) {
      state.islandWorld._emitStats();
      state.islandWorld.triggerLevelUpEffect(res.level);
    }
    spawnRewardToast([{ cls: 'rt-mastery', text: `<${res.key}> MASTERY LEVEL UP! (${res.level.toLocaleString()})` }]);
    appendChatMessage('system', `[ADMIN] ${res.key} Mastery set to ${res.level.toLocaleString()}!`);
    return;
  }

  if (cmd === 'kill') {
    const targetName = argStr.trim();
    const selfNames = ['', 'me', 'self', 'player 1', state.avatar.name.toLowerCase()];
    if (selfNames.includes(targetName.toLowerCase())) {
      if (state.islandWorld) state.islandWorld.respawn();
      appendChatMessage('system', `[ADMIN] Killed ${state.avatar.name}!`);
      return;
    }
    if (state.serverChannel) {
      state.serverChannel.send({ type: 'system', text: `[ADMIN] ${targetName} was eliminated by Admin.` });
    }
    if (state.islandWorld) {
      const matchEnemy = state.islandWorld.enemies.find(
        (e) => e.alive && e.name.toLowerCase().includes(targetName.toLowerCase())
      );
      if (matchEnemy) {
        matchEnemy.hp = 0;
        matchEnemy.alive = false;
        matchEnemy.respawnTimer = 6.0;
        matchEnemy.group.visible = false;
        state.islandWorld.onEnemyDefeat(matchEnemy.type, matchEnemy.name);
      }
    }
    appendChatMessage('system', `[ADMIN] Executed /kill on "${targetName}"!`);
    return;
  }

  if (cmd === 'ban') {
    const targetName = argStr.trim();
    if (!targetName) {
      appendChatMessage('system', 'Usage: /ban <username>');
      return;
    }
    const banned = JSON.parse(localStorage.getItem('fruit_hero_banned_users_v1') || '[]');
    if (!banned.includes(targetName.toLowerCase())) {
      banned.push(targetName.toLowerCase());
      localStorage.setItem('fruit_hero_banned_users_v1', JSON.stringify(banned));
    }
    if (state.serverChannel) {
      state.serverChannel.send({ type: 'system', text: `[ADMIN] ${targetName} has been banned from the server.` });
    }
    appendChatMessage('system', `[ADMIN] Banned "${targetName}"!`);
    if (targetName.toLowerCase() === state.avatar.name.toLowerCase() || targetName.toLowerCase() === 'me') {
      showScreen('landing');
    }
    return;
  }

  if (cmd === 'unban') {
    const targetName = argStr.trim().toLowerCase();
    const banned = JSON.parse(localStorage.getItem('fruit_hero_banned_users_v1') || '[]')
      .filter((u) => u !== targetName);
    localStorage.setItem('fruit_hero_banned_users_v1', JSON.stringify(banned));
    appendChatMessage('system', `[ADMIN] Unbanned "${argStr.trim()}"!`);
    return;
  }

  if (cmd === 'help') {
    appendChatMessage(
      'system',
      '[ADMIN] Commands: /level <n>, /money <amount>, /mastery [combat|fruit|sword] <n>, /kill <user>, /ban <user>, /unban <user>, /frag <n>, /points <n>, /heal'
    );
    return;
  }

  appendChatMessage('system', `Unknown command "/${cmd}". Type /help for admin commands.`);
}

chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = chatInput.value.trim();
  if (!text) return;
  if (text.startsWith('/')) {
    handleAdminCommand(text);
    chatInput.value = '';
    return;
  }
  const sender = `${state.avatar.name} (${state.role})`;
  appendChatMessage('player', text, sender);
  if (state.serverChannel) {
    state.serverChannel.send({ type: 'chat', sender, text });
  }
  chatInput.value = '';
});

document.getElementById('btn-hud-server').addEventListener('click', () => {
  setServerTab('join');
  renderServerList();
  openModal(modalServer);
});

const menuPlayerName = document.getElementById('menu-player-name');
const menuPlayerRole = document.getElementById('menu-player-role');
const menuInfoBox = document.getElementById('menu-info-box');

function openGameMenu() {
  menuPlayerName.textContent = `Player 1 • ${state.avatar.name}`;
  menuPlayerRole.textContent = `Role: ${state.role === 'police' ? 'Police' : 'Thief'} • LV ${hudLevelVal.textContent}`;
  menuInfoBox.classList.add('hidden');
  openModal(modalGameMenu);
}

document.getElementById('btn-hud-stats').addEventListener('click', () => {
  renderStatsModal();
  openModal(document.getElementById('modal-stats'));
});

document.getElementById('btn-stats-refund').addEventListener('click', () => {
  state.progression.refundStats();
  if (state.islandWorld) state.islandWorld.syncDerivedCaps();
  renderStatsModal();
});

document.getElementById('btn-hud-items').addEventListener('click', () => {
  renderInventoryModal();
  openModal(document.getElementById('modal-inventory'));
});

document.querySelectorAll('.inv-tab').forEach((tabBtn) => {
  tabBtn.addEventListener('click', () => {
    activeInvTab = tabBtn.dataset.invTab;
    document.querySelectorAll('.inv-tab').forEach((b) => b.classList.toggle('active', b === tabBtn));
    renderInventoryModal();
  });
});

document.getElementById('inv-category-filter').addEventListener('change', renderInventoryModal);
document.getElementById('inv-search-input').addEventListener('input', renderInventoryModal);

document.getElementById('btn-hud-shop').addEventListener('click', () => {
  appendChatMessage('system', 'Pirate Shop coming soon!');
});

document.getElementById('btn-hud-menu').addEventListener('click', () => {
  document.getElementById('blox-sub-buttons').classList.toggle('collapsed');
});

document.getElementById('btn-open-stats').addEventListener('click', () => {
  closeModal(document.getElementById('modal-player-menu'));
  renderStatsModal();
  openModal(document.getElementById('modal-stats'));
});

const WEAPON_SKILL_DEFS = {
  combat: {
    name: 'Combat',
    icon: '<img src="/Combat.webp" class="fsk-weapon-img" alt="Combat" />',
    masteryKey: 'combatMastery',
    skills: [
      { key: 'Z', name: 'Quick Tackle', mas: 1 },
      { key: 'X', name: 'Ground Smash', mas: 20 },
      { key: 'C', name: 'Meteor Rush', mas: 50 },
    ],
  },
  fruit: {
    name: 'Rocket Fruit',
    icon: '<img src="/Rocket_Fruit.webp" class="fsk-weapon-img" alt="Rocket Fruit" />',
    masteryKey: 'fruitMastery',
    skills: [
      { key: 'Z', name: 'Missile Fist', mas: 1 },
      { key: 'X', name: 'Rocket Blast', mas: 20 },
      { key: 'C', name: 'Air Crash', mas: 50 },
    ],
  },
  sword: {
    name: 'Cutlass',
    icon: '<img src="/Cutlass.webp" class="fsk-weapon-img" alt="Cutlass" />',
    masteryKey: 'combatMastery',
    skills: [
      { key: 'Z', name: 'Wind Slash', mas: 1 },
      { key: 'X', name: 'Crescent Wave', mas: 20 },
      { key: 'C', name: 'Pirate Finisher', mas: 50 },
    ],
  },
  gun: {
    name: 'Slingshot',
    icon: '<img src="/Slingshot.webp" class="fsk-weapon-img" alt="Slingshot" />',
    masteryKey: 'combatMastery',
    skills: [
      { key: 'Z', name: 'Rapid Pellet', mas: 1 },
      { key: 'X', name: 'Explosive Shot', mas: 20 },
      { key: 'C', name: 'Scatter Volley', mas: 50 },
    ],
  },
};

let combatSelected = false;
let activeWeaponKey = 'combat';

function renderSkillPanel() {
  const def = WEAPON_SKILL_DEFS[activeWeaponKey] || WEAPON_SKILL_DEFS.combat;
  const mastery = state.progression[def.masteryKey] || 1;
  const masEl = document.getElementById('ui-active-mastery');
  const fillEl = document.getElementById('ui-mastery-fill');
  const iconEl = document.getElementById('fsk-weapon-icon');
  const nameEl = document.getElementById('fsk-weapon-name');
  const rowsEl = document.getElementById('fsk-rows');
  if (masEl) masEl.textContent = mastery;
  if (fillEl) fillEl.style.width = `${Math.min(100, Math.max(8, (mastery % 25) * 4 || 40))}%`;
  if (iconEl) iconEl.innerHTML = def.icon;
  if (nameEl) nameEl.textContent = def.name;
  if (rowsEl) {
    rowsEl.innerHTML = def.skills
      .map((s) => {
        const unlocked = mastery >= s.mas;
        let cdPct = unlocked ? 100 : 0;
        if (s.key === 'Z' && WEAPON_SKILL_DEFS.fruit.name === 'PORTAL' && state.islandWorld) {
          const cd = state.islandWorld.portalDashCooldown || 0;
          const maxCd = state.islandWorld.portalDashMaxCd || 2.5;
          cdPct = cd > 0 ? Math.round((1 - cd / maxCd) * 100) : 100;
        }
        return `
          <div class="fsk-row ${unlocked ? '' : 'locked'}">
            <span class="fsk-mas-tag">Mas. ${s.mas}</span>
            <div class="fsk-row-main">
              <span>${s.name}</span>
              <span class="fsk-key">[${s.key}]</span>
            </div>
            <div class="fsk-underline">
              <div class="fsk-underline-cd" style="width:${cdPct}%"></div>
            </div>
          </div>
        `;
      })
      .join('');
  }
}

function selectWeaponSlot(weaponKey) {
  const slots = document.querySelectorAll('.figma-slot');
  if (combatSelected && activeWeaponKey === weaponKey) {
    combatSelected = false;
  } else {
    combatSelected = true;
    activeWeaponKey = weaponKey;
    state.progression.selectedWeapon = weaponKey;
  }
  slots.forEach((s) => {
    s.classList.toggle('active', combatSelected && s.dataset.weapon === activeWeaponKey);
  });
  document.getElementById('combat-skills-panel').classList.toggle('hidden', !combatSelected);
  if (combatSelected) renderSkillPanel();
  if (state.islandWorld) {
    state.islandWorld.setCombatSelected(combatSelected);
  }
}

function toggleCombat(forceValue) {
  if (typeof forceValue === 'boolean') {
    combatSelected = forceValue;
    document.querySelectorAll('.figma-slot').forEach((s) => {
      s.classList.toggle('active', combatSelected && s.dataset.weapon === activeWeaponKey);
    });
    document.getElementById('combat-skills-panel').classList.toggle('hidden', !combatSelected);
    if (combatSelected) renderSkillPanel();
    if (state.islandWorld) state.islandWorld.setCombatSelected(combatSelected);
    return;
  }
  selectWeaponSlot(activeWeaponKey);
}

document.querySelectorAll('.figma-slot').forEach((btn) => {
  btn.addEventListener('click', () => selectWeaponSlot(btn.dataset.weapon));
});

const SHOP_CATALOGS = {
  fruit: {
    title: 'New fruits in 0:01:13:32',
    notice: 'Purchased fruits will directly replace your current fruit.',
    items: [
      { id: 'rocket', name: 'Rocket', type: 'Natural', price: 5000, icon: '/Rocket_Fruit.webp', levels: '1, 20, 50, 75' },
      { id: 'portal', name: 'Portal', type: 'Natural', price: 15000, icon: '/Portal_Fruit.webp', levels: '1, 20, 50 (World Warp)' },
      { id: 'spin', name: 'Spin', type: 'Natural', price: 7500, icon: '/Rocket_Fruit.webp', levels: '1, 50, 90, 125' },
      { id: 'chop', name: 'Chop', type: 'Natural', price: 30000, icon: '/Rocket_Fruit.webp', levels: '1, 40, 80, 120' },
      { id: 'flame', name: 'Flame', type: 'Elemental', price: 250000, icon: '/Rocket_Fruit.webp', levels: '1, 25, 50, 100' },
    ],
  },
  sword: {
    title: 'Sword Dealer',
    notice: 'Purchased swords can be equipped in Slot 3.',
    items: [
      { id: 'cutlass', name: 'Cutlass', type: 'Sword', price: 1000, icon: '/Cutlass.webp', levels: '1, 20, 50' },
      { id: 'katana', name: 'Katana', type: 'Sword', price: 2500, icon: '/Cutlass.webp', levels: '1, 30, 60' },
      { id: 'triple_katana', name: 'Triple Katana', type: 'Sword', price: 10000, icon: '/Cutlass.webp', levels: '1, 40, 80' },
    ],
  },
  boat: {
    title: 'Boat Dealer',
    notice: 'Select a boat to spawn in the sea! Press Space to disembark.',
    items: [
      { id: 'dinghy', name: 'Dinghy', type: 'Vessel (18 m/s)', price: 0, icon: '/Slingshot.webp', levels: 'Free Starter Boat', speed: 18, color: '#92400E' },
      { id: 'sloop', name: 'Sloop', type: 'Vessel (24 m/s)', price: 500, icon: '/Slingshot.webp', levels: 'Fast Island Cruiser', speed: 24, color: '#78350F' },
      { id: 'brig', name: 'Pirate Brig', type: 'Vessel (30 m/s)', price: 2500, icon: '/Slingshot.webp', levels: 'Heavy Sea Warship', speed: 30, color: '#1E293B' },
    ],
  },
};

let shopTimerSeconds = 4412;
setInterval(() => {
  const modal = document.getElementById('modal-dealer-shop');
  if (!modal || modal.classList.contains('hidden')) return;
  const titleEl = document.getElementById('blox-shop-title');
  if (!titleEl || !titleEl.dataset.isFruit) return;
  shopTimerSeconds = Math.max(0, shopTimerSeconds - 1);
  const h = Math.floor(shopTimerSeconds / 3600);
  const m = Math.floor((shopTimerSeconds % 3600) / 60);
  const s = shopTimerSeconds % 60;
  titleEl.textContent = `New fruits in 0:${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}, 1000);

function openDealerShop(shopType) {
  const spec = SHOP_CATALOGS[shopType];
  if (!spec) return;
  const modal = document.getElementById('modal-dealer-shop');
  const titleEl = document.getElementById('blox-shop-title');
  const listEl = document.getElementById('blox-shop-list');
  const noticeEl = document.getElementById('blox-shop-notice');

  titleEl.textContent = spec.title;
  titleEl.dataset.isFruit = shopType === 'fruit' ? '1' : '';
  noticeEl.textContent = spec.notice;
  listEl.innerHTML = '';

  for (const item of spec.items) {
    const row = document.createElement('div');
    row.className = 'blox-shop-row';
    row.innerHTML = `
      <div class="blox-shop-icon-box"><img src="${item.icon}" alt="${item.name}" /></div>
      <div class="blox-shop-info">
        <div class="blox-shop-name">${item.name}</div>
        <div class="blox-shop-type">${item.type}</div>
        <div class="blox-shop-price">$${item.price.toLocaleString()}</div>
      </div>
      <div class="blox-shop-right">
        <div class="blox-shop-levels">Ability levels:<br/>${item.levels}</div>
        <div class="blox-shop-btns">
          <button class="blox-shop-btn btn-shop-buy" type="button">${shopType === 'boat' ? 'Spawn' : 'Buy'}</button>
          <button class="blox-shop-btn btn-shop-view" type="button">View</button>
        </div>
      </div>
    `;
    row.querySelector('.btn-shop-buy').addEventListener('click', () => {
      if (state.progression.coins < item.price) {
        appendChatMessage('system', `Not enough Beli! Need $${item.price.toLocaleString()} for ${item.name}.`);
        return;
      }
      state.progression.coins -= item.price;
      state.islandWorld?._emitStats();
      if (shopType === 'boat') {
        closeModal(modal);
        state.islandWorld?.spawnAndBoardBoat(item);
        appendChatMessage('system', `Spawned ${item.name}! Use WASD to sail across the sea (Space to disembark).`);
      } else if (shopType === 'fruit') {
        if (state.islandWorld) {
          state.islandWorld.selectedFruitId = item.id;
        }
        if (item.id === 'portal') {
          WEAPON_SKILL_DEFS.fruit.name = 'PORTAL';
          WEAPON_SKILL_DEFS.fruit.icon = '<img src="/Portal_Fruit.webp" class="fsk-weapon-img" alt="Portal Fruit" />';
          WEAPON_SKILL_DEFS.fruit.skills = [
            { key: 'Z', name: 'Portal Dash', mas: 1 },
            { key: 'X', name: 'Parallel Escape', mas: 50 },
            { key: 'C', name: 'World Warp', mas: 1 },
            { key: 'V', name: 'Dimensional Rift', mas: 300 },
            { key: 'F', name: 'Quantum Leap', mas: 100 },
          ];
          const slot2Img = document.querySelector('#btn-slot-fruit .fslot-img');
          if (slot2Img) slot2Img.src = '/Portal_Fruit.webp';
        } else {
          WEAPON_SKILL_DEFS.fruit.name = `${item.name} Fruit`;
          WEAPON_SKILL_DEFS.fruit.icon = '<img src="/Rocket_Fruit.webp" class="fsk-weapon-img" alt="Fruit" />';
          WEAPON_SKILL_DEFS.fruit.skills = [
            { key: 'Z', name: 'Missile Fist', mas: 1 },
            { key: 'X', name: 'Rocket Blast', mas: 20 },
            { key: 'C', name: 'Air Crash', mas: 50 },
          ];
          const slot2Img = document.querySelector('#btn-slot-fruit .fslot-img');
          if (slot2Img) slot2Img.src = '/Rocket_Fruit.webp';
        }
        selectWeaponSlot('fruit');
        closeModal(modal);
        appendChatMessage('system', `Equipped ${item.name} Fruit!${item.id === 'portal' ? ' Press C for World Warp!' : ''}`);
      } else if (shopType === 'sword') {
        WEAPON_SKILL_DEFS.sword.name = item.name;
        selectWeaponSlot('sword');
        closeModal(modal);
        appendChatMessage('system', `Equipped ${item.name}!`);
      }
    });
    row.querySelector('.btn-shop-view').addEventListener('click', () => {
      appendChatMessage('system', `[${item.name}] ${item.type} • Abilities: ${item.levels} • Cost: $${item.price.toLocaleString()}`);
    });
    listEl.appendChild(row);
  }
  openModal(modal);
}

document.getElementById('btn-blox-shop-exit')?.addEventListener('click', () => {
  closeModal(document.getElementById('modal-dealer-shop'));
});

document.getElementById('btn-warp-close')?.addEventListener('click', () => {
  closeModal(document.getElementById('modal-world-warp'));
});

document.querySelectorAll('.warp-dest-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const dest = btn.dataset.island;
    closeModal(document.getElementById('modal-world-warp'));
    state.islandWorld?.spawnWorldPortal(dest);
    appendChatMessage('system', `Opened World Warp portal to ${btn.textContent}! Walk through within 60s.`);
  });
});

window.addEventListener('keydown', (e) => {
  if (combatSelected && activeWeaponKey === 'fruit' && WEAPON_SKILL_DEFS.fruit.name === 'PORTAL') {
    if (e.code === 'KeyC') {
      e.preventDefault();
      openModal(document.getElementById('modal-world-warp'));
    } else if (e.code === 'KeyZ') {
      const ok = state.islandWorld?.performPortalDash();
      if (!ok && state.islandWorld?.portalDashCooldown > 0) {
        appendChatMessage('system', `Portal Dash reloading (${state.islandWorld.portalDashCooldown.toFixed(1)}s)`);
      }
    }
  }
});

function openHomePointDialogue() {
  const list = document.getElementById('quest-list');
  const nameTag = document.getElementById('fnpc-name-tag');
  const dialogueText = document.getElementById('fnpc-dialogue-text');
  if (nameTag) nameTag.textContent = 'Home Point';
  if (dialogueText) {
    dialogueText.innerHTML = 'Would you like to set your <span class="fnpc-xp">Home Point</span> here? Whenever you are defeated, you will respawn at this spot.';
  }
  list.innerHTML = '';

  const setBtn = document.createElement('button');
  setBtn.type = 'button';
  setBtn.className = 'fnpc-choice-btn';
  setBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="2.6"><polyline points="20 6 9 17 4 12"/></svg><span>Set Home Point</span>';
  setBtn.addEventListener('click', () => {
    state.islandWorld?.setHomePoint();
    closeModal(document.getElementById('modal-quest'));
    appendChatMessage('system', 'Home Point set! You will now respawn behind the Windmill.');
  });
  list.appendChild(setBtn);

  const nevermind = document.createElement('button');
  nevermind.type = 'button';
  nevermind.className = 'fnpc-choice-btn';
  nevermind.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2.6"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg><span>Nevermind</span>';
  nevermind.addEventListener('click', () => closeModal(document.getElementById('modal-quest')));
  list.appendChild(nevermind);

  openModal(document.getElementById('modal-quest'));
}

function handleNpcInteract(npc) {
  const target = npc || state.islandWorld?.nearNpc;
  if (!target) {
    openQuestModal();
    return;
  }
  if (target.type === 'quest') {
    document.getElementById('fnpc-name-tag').textContent = 'Village Chief';
    openQuestModal();
  } else if (target.type === 'fruit' || target.type === 'sword' || target.type === 'boat') {
    openDealerShop(target.type);
  } else if (target.type === 'home') {
    openHomePointDialogue();
  }
}

document.getElementById('btn-npc-interact').addEventListener('click', () => handleNpcInteract());
window.addEventListener('fruit-hero-open-npc', (e) => handleNpcInteract(e.detail));
window.addEventListener('fruit-hero-npc-near', (e) => {
  const npc = e.detail;
  const promptBtn = document.getElementById('btn-npc-interact');
  if (promptBtn && npc) {
    promptBtn.textContent = `[E] Talk to ${npc.name}`;
  }
});

document.getElementById('btn-menu-home').addEventListener('click', () => {
  menuInfoBox.classList.add('hidden');
});

document.getElementById('btn-menu-settings').addEventListener('click', () => {
  menuInfoBox.textContent = 'Controls: W/S Move • A/D Turn • Shift Sprint • Space Jump • Mouse Drag Pitch/Turn • T Chat';
  menuInfoBox.classList.remove('hidden');
});

document.getElementById('btn-menu-help').addEventListener('click', () => {
  menuInfoBox.textContent = 'Goal: Explore Fruit Island, collect fruits on the ground to level up, or switch servers from the top-right Server button.';
  menuInfoBox.classList.remove('hidden');
});

document.getElementById('btn-menu-respawn').addEventListener('click', () => {
  openConfirmPrompt('Are you sure you want to reset the character?', () => {
    closeModal(modalGameMenu);
    if (state.islandWorld) {
      state.islandWorld.respawn();
      appendChatMessage('system', `${state.avatar.name} reset and respawned at the Spawn Point.`);
    }
  });
});

document.getElementById('btn-menu-leave').addEventListener('click', () => {
  openConfirmPrompt('Are you sure you want to leave?', () => {
    closeModal(modalGameMenu);
    showScreen('landing');
  });
});

document.getElementById('btn-menu-resume').addEventListener('click', () => {
  closeModal(modalGameMenu);
});

window.addEventListener('keydown', (e) => {
  if (state.screen !== 'island') return;
  const typing = [chatInput, inputServerCode, inputServerName, inlineInputCode, inlineInputName].includes(document.activeElement);
  if (typing) return;

  if (e.code === 'Escape') {
    e.preventDefault();
    if (modalGameMenu.classList.contains('hidden')) {
      openGameMenu();
    } else {
      closeModal(modalGameMenu);
    }
    return;
  }

  if (!modalGameMenu.classList.contains('hidden')) {
    if (e.code === 'KeyR') {
      e.preventDefault();
      document.getElementById('btn-menu-respawn').click();
    } else if (e.code === 'KeyL') {
      e.preventDefault();
      document.getElementById('btn-menu-leave').click();
    }
    return;
  }

  if (e.code === 'Digit1') {
    e.preventDefault();
    selectWeaponSlot('combat');
    return;
  }
  if (e.code === 'Digit2') {
    e.preventDefault();
    selectWeaponSlot('fruit');
    return;
  }
  if (e.code === 'Digit3') {
    e.preventDefault();
    selectWeaponSlot('sword');
    return;
  }
  if (e.code === 'Digit4') {
    e.preventDefault();
    selectWeaponSlot('gun');
    return;
  }

  if (e.code === 'KeyE' && (state.nearQuestNpc || state.islandWorld?.nearNpc)) {
    e.preventDefault();
    handleNpcInteract();
    return;
  }

  if (e.code === 'KeyT') {
    e.preventDefault();
    hudChatPanel.classList.remove('hidden');
    chatInput.focus();
  }
});

// Initialize Landing Page 3D Preview
landingAvatarName.textContent = state.avatar.name;
state.previewStage = new AvatarPreviewStage(
  document.getElementById('avatar-preview-container'),
  state.avatar
);

syncFromSupabase().then((presets) => {
  if (presets && presets.length > 0) {
    const active = getActiveCharacter();
    state.avatar = active;
    landingAvatarName.textContent = active.name;
    state.previewStage?.setAvatar(active);
  }
});

// Mobile Virtual Joystick & Touch Action Buttons
(() => {
  const joy = document.getElementById('mobile-joystick');
  const knob = document.getElementById('mobile-joy-knob');
  if (!joy || !knob) return;
  let activeId = null;

  const updateJoy = (clientX, clientY) => {
    const rect = joy.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > maxR) {
      dx = (dx / d) * maxR;
      dy = (dy / d) * maxR;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    if (state.islandWorld) {
      state.islandWorld.touchMove.turn = dx / maxR;
      state.islandWorld.touchMove.forward = -dy / maxR;
    }
  };

  joy.addEventListener('pointerdown', (e) => {
    activeId = e.pointerId;
    joy.setPointerCapture(activeId);
    updateJoy(e.clientX, e.clientY);
  });
  joy.addEventListener('pointermove', (e) => {
    if (e.pointerId === activeId) updateJoy(e.clientX, e.clientY);
  });
  const resetJoy = (e) => {
    if (e.pointerId !== activeId) return;
    activeId = null;
    knob.style.transform = 'translate(0px, 0px)';
    if (state.islandWorld) {
      state.islandWorld.touchMove.turn = 0;
      state.islandWorld.touchMove.forward = 0;
    }
  };
  joy.addEventListener('pointerup', resetJoy);
  joy.addEventListener('pointercancel', resetJoy);

  document.getElementById('btn-mob-attack')?.addEventListener('click', () => {
    if (!combatSelected) selectWeaponSlot(activeWeaponKey);
    state.islandWorld?.performAttack();
  });
  document.getElementById('btn-mob-jump')?.addEventListener('click', () => {
    state.islandWorld?._triggerJump();
  });
  document.getElementById('btn-mob-sprint')?.addEventListener('click', () => {
    state.islandWorld?._triggerQSprint();
  });
  document.getElementById('btn-mob-z')?.addEventListener('click', () => {
    if (!combatSelected) selectWeaponSlot(activeWeaponKey);
    state.islandWorld?.performSkillZ();
  });
  document.getElementById('btn-mob-x')?.addEventListener('click', () => {
    if (!combatSelected) selectWeaponSlot(activeWeaponKey);
    state.islandWorld?.performSkillX();
  });
  document.getElementById('btn-mob-c')?.addEventListener('click', () => {
    if (activeWeaponKey === 'fruit' && WEAPON_SKILL_DEFS.fruit.name === 'PORTAL') {
      openModal(document.getElementById('modal-world-warp'));
    }
  });
})();
