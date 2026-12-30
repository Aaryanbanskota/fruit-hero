/**
 * Dynamic RPG progression, stats, leveling, and quest system for Fruit Hero.
 * All derived stats (Max Health, Max Energy, Defense, Damage, XP curves)
 * are computed dynamically from stat points and level—nothing is hardcoded.
 */

export const QUEST_TEMPLATES = [
  {
    id: 'quest-bandits',
    title: 'Clear the Cove Bandits',
    targetType: 'bandit',
    targetName: 'Island Bandit',
    requiredCount: 5,
    rewardXp: 120,
    rewardCoins: 50,
    minLevel: 0,
  },
  {
    id: 'quest-raiders',
    title: 'Repel the Pirate Raiders',
    targetType: 'raider',
    targetName: 'Pirate Raider',
    requiredCount: 7,
    rewardXp: 280,
    rewardCoins: 130,
    minLevel: 1,
  },
  {
    id: 'quest-marauders',
    title: 'Defeat the Sea Marauders',
    targetType: 'marauder',
    targetName: 'Sea Marauder',
    requiredCount: 10,
    rewardXp: 520,
    rewardCoins: 280,
    minLevel: 3,
  },
];

export const ENEMY_ARCHETYPES = {
  bandit: {
    type: 'bandit',
    name: 'Island Bandit',
    tint: '#b91c1c',
    maxHp: 45,
    damage: 4,
    positions: [
      [14, -10], [19, -6], [22, -14], [12, -18], [24, -20],
    ],
  },
  raider: {
    type: 'raider',
    name: 'Pirate Raider',
    tint: '#7c2d12',
    maxHp: 85,
    damage: 7,
    positions: [
      [-18, -14], [-24, -10], [-20, -22], [-27, -18],
    ],
  },
  marauder: {
    type: 'marauder',
    name: 'Sea Marauder',
    tint: '#4c1d95',
    maxHp: 140,
    damage: 11,
    positions: [
      [16, 18], [22, 22], [10, 24],
    ],
  },
};

export function getXpToNextLevel(level) {
  return 100 + level * 60;
}

/**
 * Dynamically computes all combat and survival attributes from allocated stats.
 */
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
  const fruitDamage = 20 + stats.fruit * 6 + levelBonus;

  return {
    maxHealth,
    maxEnergy,
    defense,
    meleeDamage,
    swordDamage,
    fruitDamage,
    attackDamage: Math.max(meleeDamage, swordDamage, fruitDamage),
  };
}

export class PlayerProgression {
  constructor() {
    this.level = 0;
    this.xp = 0;
    this.coins = 0;
    this.statPoints = 0;
    this.stats = {
      melee: 1,
      defense: 1,
      sword: 1,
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

  acceptQuest(templateId) {
    const tpl = QUEST_TEMPLATES.find((q) => q.id === templateId);
    if (!tpl) return null;
    this.activeQuest = {
      ...tpl,
      progress: 0,
    };
    return this.activeQuest;
  }

  /**
   * Records an enemy defeat; returns completion result if quest finished.
   */
  recordEnemyDefeat(enemyType) {
    if (!this.activeQuest || this.activeQuest.targetType !== enemyType) {
      return null;
    }
    this.activeQuest.progress += 1;
    if (this.activeQuest.progress < this.activeQuest.requiredCount) {
      return { completed: false, quest: this.activeQuest };
    }

    const finished = { ...this.activeQuest };
    this.activeQuest = null;
    const levelsGained = this.grantRewards(finished.rewardXp, finished.rewardCoins);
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
