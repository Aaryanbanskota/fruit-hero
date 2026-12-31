/**
 * Dynamic RPG progression, stats, leveling, and quest system for Fruit Hero.
 * Bandits (Lv 0+) level the player up to Lv 10; Pirate Raiders (Lv 10+) give higher XP & Coins.
 */

export const QUEST_TEMPLATES = [
  {
    id: 'quest-bandits',
    title: 'Island Bandits',
    targetType: 'bandit',
    targetName: 'Island Bandit',
    requiredCount: 4,
    rewardXp: 220,
    rewardCoins: 100,
    minLevel: 0,
  },
  {
    id: 'quest-raiders',
    title: 'Pirate Raiders',
    targetType: 'raider',
    targetName: 'Pirate Raider',
    requiredCount: 4,
    rewardXp: 750,
    rewardCoins: 350,
    minLevel: 10,
  },
  {
    id: 'quest-gorillas',
    title: 'Jungle Monkeys',
    targetType: 'gorilla',
    targetName: 'Jungle Monkey',
    requiredCount: 4,
    rewardXp: 1600,
    rewardCoins: 800,
    minLevel: 15,
  },
  {
    id: 'quest-marines',
    title: 'Marine Fort',
    targetType: 'marine_lt',
    targetName: 'Marine Lieutenant',
    requiredCount: 4,
    rewardXp: 3500,
    rewardCoins: 1800,
    minLevel: 25,
  },
];

export const ENEMY_ARCHETYPES = {
  bandit: {
    type: 'bandit',
    name: 'Island Bandit',
    tint: '#b91c1c',
    maxHp: 45,
    damage: 4,
    killXp: 35,
    killCoins: 15,
    minLevel: 0,
    // 4 Island Bandits in open space on the West side
    positions: [
      [-45, -18], [-55, -8], [-48, 8], [-58, 18],
    ],
  },
  raider: {
    type: 'raider',
    name: 'Pirate Raider',
    tint: '#6d28d9',
    maxHp: 135,
    damage: 10,
    killXp: 120,
    killCoins: 45,
    minLevel: 10,
    // 4 Pirate Raiders in open space on the East side (Lv 10+)
    positions: [
      [45, -18], [55, -8], [48, 8], [58, 18],
    ],
  },
  gorilla: {
    type: 'gorilla',
    name: 'Jungle Monkey',
    tint: '#4E3222',
    maxHp: 210,
    damage: 15,
    killXp: 260,
    killCoins: 95,
    minLevel: 15,
    positions: [
      [465, -245], [495, -245], [470, -275], [500, -275],
    ],
  },
  marine_lt: {
    type: 'marine_lt',
    name: 'Marine Lieutenant',
    tint: '#38bdf8',
    maxHp: 340,
    damage: 20,
    killXp: 420,
    killCoins: 160,
    minLevel: 30,
    positions: [
      [-445, -265], [-475, -265], [-450, -295],
    ],
  },
  vice_admiral: {
    type: 'vice_admiral',
    name: 'Vice Admiral',
    tint: '#dc2626',
    maxHp: 650,
    damage: 32,
    killXp: 950,
    killCoins: 450,
    minLevel: 50,
    positions: [
      [-460, -280],
    ],
  },
};

export function getXpToNextLevel(level) {
  return 100 + level * 45;
}

export function computeDerivedStats(stats, level = 0) {
  const baseHealth = 100;
  const baseEnergy = 100;
  const baseDefense = 5;
  const levelBonus = level * 3;

  const maxHealth = baseHealth + stats.melee * 12 + stats.defense * 18;
  const maxEnergy = baseEnergy + stats.melee * 5 + stats.defense * 8 + stats.fruit * 4;
  const defense = baseDefense + stats.melee * 2 + stats.defense * 4;
  const meleeDamage = 15 + stats.melee * 4 + levelBonus;
  const swordDamage = 18 + stats.sword * 5 + levelBonus;
  const gunDamage = 18 + (stats.gun || 1) * 5 + levelBonus;
  const fruitDamage = 20 + stats.fruit * 6 + levelBonus;

  return {
    maxHealth,
    maxEnergy,
    defense,
    meleeDamage,
    swordDamage,
    gunDamage,
    fruitDamage,
    attackDamage: Math.max(meleeDamage, swordDamage, fruitDamage),
  };
}

export class PlayerProgression {
  constructor() {
    this.level = 0;
    this.xp = 0;
    this.coins = 0;
    this.fragments = 0;
    this.statPoints = 0;
    this.combatMastery = 1;
    this.combatMasteryXp = 0;
    this.fruitMastery = 1;
    this.swordMastery = 1;
    this.selectedWeapon = 'combat';
    this.equippedItemId = 'item-combat';
    this.inventory = [
      {
        id: 'item-combat',
        name: 'Combat',
        category: 'Combat',
        tab: 'backpack',
        iconKey: 'fist',
        badge: 'Equipped',
        qty: 1,
        rarity: 'gold',
      },
      {
        id: 'item-pirate-cutlass',
        name: 'Cutlass',
        category: 'Sword',
        tab: 'backpack',
        iconKey: 'sword',
        badge: 'Common',
        qty: 1,
        rarity: 'silver',
      },
      {
        id: 'item-flame-fruit',
        name: 'Flame',
        category: 'Fruit',
        tab: 'backpack',
        iconKey: 'flame',
        badge: 'Permanent',
        qty: 1,
        rarity: 'gold',
      },
      {
        id: 'item-rocket-fruit',
        name: 'Rocket',
        category: 'Fruit',
        tab: 'backpack',
        iconKey: 'rocket',
        badge: 'Permanent',
        qty: 2,
        rarity: 'gold',
      },
      {
        id: 'item-pirate-hat',
        name: 'Pirate Coat',
        category: 'Accessory',
        tab: 'wardrobe',
        iconKey: 'coat',
        badge: 'Outfit',
        qty: 1,
        rarity: 'blue',
      },
      {
        id: 'item-bandana',
        name: 'Crimson Bandana',
        category: 'Accessory',
        tab: 'wardrobe',
        iconKey: 'coat',
        badge: 'Outfit',
        qty: 1,
        rarity: 'blue',
      },
      {
        id: 'item-chest-key',
        name: 'Treasure Key',
        category: 'Material',
        tab: 'stash',
        iconKey: 'key',
        badge: 'Stash',
        qty: 3,
        rarity: 'gold',
      },
      {
        id: 'item-gold-ingot',
        name: 'Gold Doubloon',
        category: 'Material',
        tab: 'stash',
        iconKey: 'coin',
        badge: 'Stash',
        qty: 10,
        rarity: 'gold',
      },
    ];
    this.stats = {
      melee: 1,
      defense: 1,
      sword: 1,
      gun: 1,
      fruit: 1,
    };
    this.activeQuest = null;
  }

  getDerived() {
    return computeDerivedStats(this.stats, this.level);
  }

  getXpToNext() {
    return getXpToNextLevel(this.level);
  }

  setMastery(target, level) {
    const lv = Math.max(1, Math.floor(level));
    const key = (target || this.selectedWeapon || 'combat').toLowerCase();
    if (key === 'fruit') {
      this.fruitMastery = lv;
      return { key: 'Fruit', level: this.fruitMastery };
    }
    if (key === 'sword') {
      this.swordMastery = lv;
      return { key: 'Sword', level: this.swordMastery };
    }
    this.combatMastery = lv;
    this.combatMasteryXp = 0;
    return { key: 'Combat', level: this.combatMastery };
  }

  getCombatMasteryToNext() {
    return 40 + (this.combatMastery - 1) * 25;
  }

  grantCombatMasteryXp(amount) {
    this.combatMasteryXp += amount;
    let gained = 0;
    while (this.combatMasteryXp >= this.getCombatMasteryToNext()) {
      this.combatMasteryXp -= this.getCombatMasteryToNext();
      this.combatMastery += 1;
      gained += 1;
    }
    return gained;
  }

  allocateStat(statKey) {
    if (this.statPoints <= 0) return false;
    if (!Object.prototype.hasOwnProperty.call(this.stats, statKey)) return false;
    this.stats[statKey] += 1;
    this.statPoints -= 1;
    return true;
  }

  refundStats() {
    let refunded = 0;
    for (const key of Object.keys(this.stats)) {
      if (this.stats[key] > 1) {
        refunded += this.stats[key] - 1;
        this.stats[key] = 1;
      }
    }
    this.statPoints += refunded;
    return refunded;
  }

  acceptQuest(templateId) {
    const tpl = QUEST_TEMPLATES.find((q) => q.id === templateId);
    if (!tpl || this.level < tpl.minLevel) return null;
    this.activeQuest = {
      ...tpl,
      progress: 0,
    };
    return this.activeQuest;
  }

  recordEnemyDefeat(enemyType) {
    const arch = ENEMY_ARCHETYPES[enemyType];
    let levelsGained = 0;
    let masteryGained = 0;
    let earnedXp = 0;
    let earnedCoins = 0;

    if (arch) {
      earnedXp += arch.killXp;
      earnedCoins += arch.killCoins;
      levelsGained += this.grantRewards(arch.killXp, arch.killCoins);
      masteryGained += this.grantCombatMasteryXp(Math.max(20, Math.floor(arch.killXp * 0.7)));
    }

    if (!this.activeQuest || this.activeQuest.targetType !== enemyType) {
      return { completed: false, levelsGained, masteryGained, earnedXp, earnedCoins };
    }

    this.activeQuest.progress += 1;
    if (this.activeQuest.progress < this.activeQuest.requiredCount) {
      return { completed: false, quest: this.activeQuest, levelsGained, masteryGained, earnedXp, earnedCoins };
    }

    const finished = { ...this.activeQuest };
    this.activeQuest = null;
    earnedXp += finished.rewardXp;
    earnedCoins += finished.rewardCoins;
    levelsGained += this.grantRewards(finished.rewardXp, finished.rewardCoins);
    return {
      completed: true,
      quest: finished,
      levelsGained,
      masteryGained,
      earnedXp,
      earnedCoins,
    };
  }

  grantRewards(xpGain, coinGain) {
    this.xp += xpGain;
    this.coins += coinGain;
    let levelsGained = 0;

    while (this.xp >= this.getXpToNext()) {
      this.xp -= this.getXpToNext();
      this.level += 1;
      this.statPoints += 3;
      levelsGained += 1;
    }
    return levelsGained;
  }
}
