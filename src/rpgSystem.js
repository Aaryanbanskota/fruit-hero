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
    requiredCount: 5,
    rewardXp: 220,
    rewardCoins: 100,
    minLevel: 0,
  },
  {
    id: 'quest-raiders',
    title: 'Pirate Raiders',
    targetType: 'raider',
    targetName: 'Pirate Raider',
    requiredCount: 5,
    rewardXp: 750,
    rewardCoins: 350,
    minLevel: 10,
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
    // 8 Bandits on the West/Left side of the flat island
    positions: [
      [-18, -10], [-24, -6], [-20, 0], [-26, 4],
      [-18, 8], [-25, 12], [-30, -2], [-29, 8],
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
    // 8 Pirate Raiders on the East/Right side of the flat island (Lv 10+)
    positions: [
      [18, -10], [24, -6], [20, 0], [26, 4],
      [18, 8], [25, 12], [30, -2], [29, 8],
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
    if (arch) {
      levelsGained += this.grantRewards(arch.killXp, arch.killCoins);
    }

    if (!this.activeQuest || this.activeQuest.targetType !== enemyType) {
      return { completed: false, levelsGained };
    }

    this.activeQuest.progress += 1;
    if (this.activeQuest.progress < this.activeQuest.requiredCount) {
      return { completed: false, quest: this.activeQuest, levelsGained };
    }

    const finished = { ...this.activeQuest };
    this.activeQuest = null;
    levelsGained += this.grantRewards(finished.rewardXp, finished.rewardCoins);
    return {
      completed: true,
      quest: finished,
      levelsGained,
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
