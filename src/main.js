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
import { playClickSound } from './sound.js';

const state = {
  screen: 'landing',
  avatar: getSelectedAvatar(),
  pendingServer: null,
  activeServer: null,
  role: 'thief',
  createdServer: null,
  previewStage: null,
  islandWorld: null,
  serverChannel: null,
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

  if (state.previewStage) {
    state.previewStage.setVisible(name === 'landing');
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

  hudRoleTag.textContent = role === 'police' ? 'Police' : 'Thief';
  hudFruitCount.textContent = '0';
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
  state.islandWorld = new IslandWorld(host, minimap, {
    avatar: state.avatar,
    role,
    onReady: () => {
      loadingOverlay.classList.add('hidden');
    },
    onFruitCollect: (count) => {
      hudFruitCount.textContent = String(count);
    },
    onStatsChange: ({ health, energy, level, xpPercent }) => {
      hudHealthFill.style.width = `${Math.max(0, Math.min(100, health))}%`;
      hudEnergyFill.style.width = `${Math.max(0, Math.min(100, energy))}%`;
      hudLevelVal.textContent = String(level);
      hudXpFill.style.width = `${Math.max(0, Math.min(100, xpPercent))}%`;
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

document.getElementById('btn-change-avatar').addEventListener('click', () => {
  renderAvatarGrid();
  openModal(modalAvatar);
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

chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = chatInput.value.trim();
  if (!text) return;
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

// Menu button is reserved for a different purpose — currently left blank
document.getElementById('btn-hud-menu').addEventListener('click', () => {});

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
