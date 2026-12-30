/**
 * Server & Avatar state management for Fruit Hero.
 * Persists custom/private servers in localStorage and syncs chat/presence
 * across browser tabs via BroadcastChannel.
 */

const STORAGE_KEY_SERVERS = 'fruit_hero_servers_v1';
const STORAGE_KEY_AVATAR = 'fruit_hero_avatar_v1';
const DEFAULT_MAX_PLAYERS = 12;

export const PUBLIC_SERVERS = [
  { id: 'PUB-101', name: 'Fruit Island #1 (Global)', code: 'PUB101', maxPlayers: 12, players: 7, isPublic: true },
  { id: 'PUB-204', name: 'Mango Bay #2 (NA)', code: 'PUB204', maxPlayers: 12, players: 9, isPublic: true },
  { id: 'PUB-309', name: 'Citrus Harbor #3 (EU)', code: 'PUB309', maxPlayers: 12, players: 5, isPublic: true },
  { id: 'PUB-412', name: 'Dragonfruit Cove #4 (ASIA)', code: 'PUB412', maxPlayers: 12, players: 8, isPublic: true },
];

export const AVATARS = [
  {
    id: 'karma-default',
    name: 'Karma Thapa',
    subtitle: 'Original Adventurer',
    tint: null,
    scale: 1,
    badge: 'Default',
  },
  {
    id: 'karma-crimson',
    name: 'Crimson Raider',
    subtitle: 'Swift Island Thief',
    tint: '#ff6b6b',
    scale: 1,
    badge: 'Thief Style',
  },
  {
    id: 'karma-azure',
    name: 'Azure Warden',
    subtitle: 'Island Patrol',
    tint: '#4dabf7',
    scale: 1,
    badge: 'Police Style',
  },
  {
    id: 'karma-gold',
    name: 'Golden Hero',
    subtitle: 'Fruit Master',
    tint: '#ffd43b',
    scale: 1.03,
    badge: 'Heroic',
  },
];

/**
 * Generate a readable alphanumeric join code (letters + numbers, e.g., "FH8K2P").
 */
export function generateServerCode(length = 6) {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const all = letters + digits;
  // Guarantee at least one letter and at least one number
  let chars = [
    letters[Math.floor(Math.random() * letters.length)],
    digits[Math.floor(Math.random() * digits.length)],
  ];
  for (let i = 2; i < length; i++) {
    chars.push(all[Math.floor(Math.random() * all.length)]);
  }
  // Shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function loadCustomServers() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SERVERS);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveCustomServers(servers) {
  try {
    localStorage.setItem(STORAGE_KEY_SERVERS, JSON.stringify(servers));
  } catch {
    // Ignore storage quota errors
  }
}

export function createPrivateServer(serverName) {
  const trimmed = (serverName || '').trim();
  if (!trimmed) {
    throw new Error('Please enter a server name.');
  }

  const existing = loadCustomServers();
  let code = generateServerCode(6);
  const usedCodes = new Set([
    ...PUBLIC_SERVERS.map((s) => s.code),
    ...existing.map((s) => s.code),
  ]);
  while (usedCodes.has(code)) {
    code = generateServerCode(6);
  }

  const server = {
    id: `PRV-${code}`,
    name: trimmed,
    code,
    maxPlayers: DEFAULT_MAX_PLAYERS,
    players: 1,
    isPublic: false,
    createdAt: Date.now(),
  };

  existing.unshift(server);
  saveCustomServers(existing);
  return server;
}

export function findServerByCode(inputCode) {
  const normalized = (inputCode || '').trim().toUpperCase();
  if (!normalized) return null;

  const custom = loadCustomServers();
  return (
    custom.find((s) => s.code.toUpperCase() === normalized) ||
    PUBLIC_SERVERS.find((s) => s.code.toUpperCase() === normalized) ||
    null
  );
}

export function getRandomPublicServer() {
  const idx = Math.floor(Math.random() * PUBLIC_SERVERS.length);
  return { ...PUBLIC_SERVERS[idx] };
}

export function getSelectedAvatar() {
  try {
    const savedId = localStorage.getItem(STORAGE_KEY_AVATAR);
    return AVATARS.find((a) => a.id === savedId) || AVATARS[0];
  } catch {
    return AVATARS[0];
  }
}

export function setSelectedAvatar(avatarId) {
  const avatar = AVATARS.find((a) => a.id === avatarId) || AVATARS[0];
  try {
    localStorage.setItem(STORAGE_KEY_AVATAR, avatar.id);
  } catch {
    // Ignore storage errors
  }
  return avatar;
}

/**
 * Lightweight multi-tab channel for chat and player join/leave events on the same server.
 */
export class ServerChannel {
  constructor(serverCode, onMessage) {
    this.serverCode = serverCode;
    this.onMessage = onMessage;
    this.channel = typeof BroadcastChannel !== 'undefined'
      ? new BroadcastChannel(`fruit_hero_${serverCode}`)
      : null;

    if (this.channel) {
      this.channel.onmessage = (ev) => {
        if (this.onMessage && ev.data) {
          this.onMessage(ev.data);
        }
      };
    }
  }

  send(payload) {
    if (this.channel) {
      this.channel.postMessage(payload);
    }
  }

  close() {
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
  }
}
