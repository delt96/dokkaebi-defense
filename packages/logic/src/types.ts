export type DamageType = 'physical' | 'magical';
export type StatusArea = { radius?: number; area?: 'hit' | 'others' };
export type Trigger =
  | { kind: 'chance'; p: number } | { kind: 'nth'; n: number; phase?: number }
  | { kind: 'always' } | { kind: 'periodic'; seconds: number } | { kind: 'aura' }
  | { kind: 'charge'; seconds: number } | { kind: 'streak'; n: number }
  | { kind: 'targetHpBelow'; pct: number } | { kind: 'targetSlowed' }
  | { kind: 'neighborHits'; count: number; lockoutSeconds: number };
export type Effect =
  | { kind: 'extraAttack' }
  | { kind: 'crit'; mult: number }
  | { kind: 'execute'; hpBelow: number; mult: number }
  | { kind: 'splash'; radius: number; mult: number; radiusCycle?: number[]; stunnedBonus?: { mult: number; graceSeconds: number } }
  | { kind: 'pierce'; length: number; mult: number; both?: boolean; knockedBonus?: number }
  | { kind: 'allInRange'; mult: number }
  | { kind: 'strike'; mult: number }
  | { kind: 'chain'; range: number; mult: number; maxBounces: number }
  | { kind: 'rampCrit'; step: number; max: number }
  | ({ kind: 'stun'; seconds: number } & StatusArea)
  | ({ kind: 'slow'; pct: number; seconds: number } & StatusArea)
  | ({ kind: 'knockback'; distance: number } & StatusArea)
  | ({ kind: 'vuln'; pct: number; seconds: number; damageType: DamageType | 'all'; maxStacks?: number; source?: string } & StatusArea)
  | ({ kind: 'dot'; mult: number; seconds: number } & StatusArea)
  | { kind: 'groundFire'; length: number; seconds: number; pulseMult: number; align?: 'center' | 'ahead' | 'behind' }
  | { kind: 'onKillExplode'; radius: number; mult: number; requireExecute?: boolean }
  | { kind: 'onVulnKillExplode'; radius: number; mult: number; cooldownSeconds: number }
  | { kind: 'auraAttackSpeed'; pct: number; damageType?: DamageType }
  | { kind: 'auraAttackPower'; pct: number; damageType: DamageType | 'all'; source?: string }
  | { kind: 'auraEnemyVuln'; pct: number; damageType?: DamageType; source?: string }
  | { kind: 'coinOnFirstHit'; coins: number }
  | { kind: 'coinTimer'; everySeconds: number; coins: number; maxPerRound: number };
export interface SkillDef { trigger: Trigger; effects: Effect[] }
export interface UnitDef {
  id: string; name: string; grade: number; damageType: DamageType; range: number; interval: number; factor: number; skills: SkillDef[];
  hidden?: boolean; onBasicHit?: { targetPct: number; splashPct: number };
}
/** kind 'tame': a stage 3 exclusive recipe, one tamed recruit (grade 4 hidden) and one normal grade 5 into a hidden grade 6. */
export interface RecipeDef { result: string; materials: string[]; cost?: { buckwheat?: number; coins?: number }; kind?: 'tame' }
export interface BossControlDef { windowTicks: number; stunTicks: number; pushDistance: number; maxStoppedShare: number }
export interface BossControlLog {
  alive: number; stopped: number; stunLog: number[]; pushLog: [number, number][];
  stunClipped: number; pushClipped: number; entranceClipped: number; pushApplied: number; maxWindowStopped: number;
}
export interface EnemyDef { id: string; name: string; boss: boolean; shared?: boolean; event?: true; hpMult: number; hp?: number; speed: number; resist: { physical: number; magical: number } }
export type WaveDef = { round: number; type: 'normal'; pattern: string[] } | { round: number; type: 'boss'; boss: string };
/**
 * `frame`: the area the enemy path runs around (defaults to cols x rows, which every stage uses today).
 */
export interface GridDef {
  cols: number; rows: number; initialOpenRows: number;
  frame?: { cols: number; rows: number };
}
export const DIFFICULTIES = ['easy', 'normal', 'hard', 'hell'] as const;
export type Difficulty = typeof DIFFICULTIES[number];
export function isDifficulty(value: unknown): value is Difficulty {
  return DIFFICULTIES.some(d => d === value);
}

export interface BalanceDef {
  grade7FromRound?: number;
  defaultDifficulty?: Difficulty;
  /** `rounds` ends the game early (on a boss round); `hpScale` multiplies lane enemy, boss and 역신 hp (difficulty.ts). */
  difficulties?: Record<Difficulty, { tokensPerRound: number; rounds?: number; hpScale?: number }>;
  tickMs: number; prepSeconds: number; roundSeconds: number; bossRoundSeconds: number;
  spawnCount: number; spawnIntervalSeconds: number; rounds: number;
  /** `late`: from `fromRound` on, normal enemies get `1 + perRound * (round - fromRound + 1)` times their hp. */
  hp: { base: number; coef: number; exp: number; late?: { fromRound: number; perRound: number } };
  gradeDps: { base: number; mult: number };
  tokens: { start: number; perRound: number; toCoins: number };
  coins: { perKill: number; roundEnd: number; boss: number };
  bossBuckwheat: number; sellPrice: number[]; limit: number; limitSeconds: number;
  /** From this round a lane over `limit` loses at once instead of after `limitSeconds`. */
  limitInstantFromRound?: number;
  summonOddsByRound?: { fromRound: number; odds: number[] }[];
  summonOdds: number[]; pityEvery: number; grid: GridDef;
  bossCcFactor: number; vulnCap: number; auraRadius: number; pulseSeconds: number;
  onBasicHitRadius?: number; auraCaps?: { attackSpeed: number; attackPower: number };
  periodicReady?: boolean; extendedCombat?: boolean; bossControl?: BossControlDef;
  /** Solo: the final boss's death starts a cleanup that ends at the round's time or an empty lane, instead of ending the game. */
  finalCleanup?: boolean;
  /** Stage 3: weakening adds to what resistance leaves (1 - resist + vuln) instead of multiplying it. */
  vulnCutsResist?: boolean;
  /** Stage 3: resistance that grows with the round; see resistAt. */
  resistByRound?: ResistByRoundDef;
  /** Stage 3: a slow that lands slows every non-shared enemy in the same board quadrant (lane zoneOf), its pct times pctFactor. */
  zoneSlow?: { pctFactor: number };
}
/**
 * Both resists of normal enemies, bosses and shared visits rise by `top` × (round - fromRound) / (toRound - fromRound),
 * 0 up to fromRound and `top` from toRound on; each total resist stops at `cap`. Event enemies keep their own resists.
 */
export interface ResistByRoundDef { fromRound: number; toRound: number; top: number; cap: number }
export type UpgradeId = 'physical' | 'magical' | 'polish';
export interface UpgradeDef { id: UpgradeId; label: string; max: number; costPerLevel: number; pct?: number }
export interface YeoksinStageDef { stage: number; enemy: string; startRound: number; deadlineRound: number; baseHp: number; startIndex: number }
export interface CoopDef {
  yeoksin: YeoksinStageDef[]; hpPerExtraPlayer: number; staySeconds: number;
  /**
   * Share of max hp at or below which a touring 역신 splits into every living lane, sharing one hp pool (it also splits
   * when its deadline round starts). Missing: it tours to the end (stage 2).
   */
  splitAt?: number;
  killReward: { coins: number; buckwheat: number }; topDamageBonus: number;
  support: { perRound: number; max: number; coins: number };
  disconnectSeconds: number; bossPauseCapSeconds: number; danger: number;
  maxCommandsPerTick: number; resultSeconds: number;
}
export interface GameData {
  units: UnitDef[]; recipes: RecipeDef[]; enemies: EnemyDef[]; waves: WaveDef[]; balance: BalanceDef; upgrades: UpgradeDef[];
  coop?: CoopDef; economy?: EconomyDef;
}

export interface JigeSource { zone: 'board' | 'storage'; index: number; unitId: number }
export type GeneralQuestId = 'collection' | 'team' | 'ssireum';
export type EconSection = 'market' | 'drops' | GeneralQuestId | 'shadow' | 'tame' | 'hunts';
export type QuestId = GeneralQuestId | 'shadow';
/** How a quest stands for one seat; 'active' until it settles. */
export type QuestOutcome = 'active' | 'won' | 'missedEntry' | 'timedOut' | 'otherSeat' | 'fled' | 'capped' | 'eliminated' | 'tamed';
/** The last counts of a quest, frozen when it settles (only the fields of its kind are set). */
export interface QuestProgress {
  done?: string[];
  remaining?: number; survivors?: number; streak?: number;
  winnerSeat?: number; grown?: boolean; tamedDefId?: string;
}
export interface QuestRecord { outcome: QuestOutcome; reward: { coins: number; buckwheat: number; tokens: number }; progress: QuestProgress }
export interface TameTargetDef {
  enemy: string; unit: string; cost: { buckwheat?: number; coins?: number; tokens?: number };
  needs?: 'slowed' | { vulnSource: string; stacks: number };
  /** Damage multiplier of this recruit while it wears an `evolve` item. */
  evolvedMult?: number;
}
/**
 * A repeatable 격파 target: summoned into the caller's own lane from `fromRound`, it must die within the time limit.
 * Level n has round(hp × hpGrowth^(n-1)) HP and pays reward.buckwheat 묵 plus reward.coins + coinsPerLevel × (n-1) 냥.
 */
export interface HuntTargetDef {
  enemy: string; fromRound: number; hp: number; fee: number; cooldownSeconds?: number;
  reward: { buckwheat: number; coins: number; coinsPerLevel: number };
}
export interface HuntsDef { seconds: number; cooldownSeconds: number; hpGrowth: number; targets: HuntTargetDef[] }
/** One seat's record of one 격파 target: the next level, the living summon and when a new summon opens. */
export interface HuntSeat {
  level: number; enemyId: number | null; deadlineTick: number; readyTick: number;
  last: 'won' | 'fled' | 'tamed' | null;
}
export type GambleTable = 'small' | 'big' | 'coin';
export type GambleUnitResult = 0 | 3 | 4 | 5 | 6 | 'hidden';
export interface GambleOdds<T> { result: T; chance: number }
export interface GambleTableDef {
  buckwheatCost: number; consolation: number; fromRound: number; outcomes: GambleOdds<GambleUnitResult>[];
  /** Coins paid per draw, on top of buckwheatCost. */
  coinCost?: number;
  /** A quota of its own each round instead of sharing units.perRound. */
  perRound?: number;
  /** Drawable before market.openAfterBossRound's boss opens the market. */
  openBeforeMarket?: boolean;
}
export interface GambleDef {
  coins: {
    stakes: number[]; perRound: number; bigMultiplier: number; outcomes: GambleOdds<number>[];
    /** A stake's own odds, keyed by the stake; a stake not listed uses `outcomes`. */
    stakeOutcomes?: Record<string, GambleOdds<number>[]>;
    /** Stakes that can be bet before market.openAfterBossRound's boss opens the market. */
    openStakes?: number[];
  };
  units: {
    perRound: number; bigGrade: number;
    tables: Record<'small' | 'big', GambleTableDef> & { coin?: GambleTableDef };
  };
}
export type ItemEffect =
  | { kind: 'range'; amount: number } | { kind: 'attack'; pct: number } | { kind: 'speed'; pct: number }
  | { kind: 'vuln'; pct: number; seconds: number } | { kind: 'evolve' };
/** `perGame` limits purchases (`itemsBought`): a charm later sold, combined away or lost to a jige still counts. `buckwheat` is paid with `coins`. */
export interface ShopItemDef { id: string; name: string; coins: number; buckwheat?: number; fromRound?: number; perGame?: number; effect: ItemEffect }
export interface EconomyDef {
  startingBuckwheat: number;
  ledger: { tokenValue: number; totalCap: number; ratio: number };
  market?: {
    jigeChance: number; maxSwapGrade: number;
    /** Draws stay locked until this round's personal boss is killed or tamed. */
    openAfterBossRound?: number;
    gamble?: GambleDef;
  };
  drops?: { round: number; grade: number }[];
  collection?: { fromRound: number; toRound: number; items: string[]; coins: number };
  team?: { fromRound: number; toRound: number; perSurvivor: number; nights: number; tokens: number };
  ssireum?: { round: number; enemy: string; seconds: number; buckwheat: number };
  shadow?: {
    round: number; enemy: string; growSeconds: number; grownHp: number; coins: number; grownCoins: number;
    /** The first hit that would take it below `pct` of its max hp stops there, and it stays at or above that for `seconds` (again after it grows). */
    hold?: { pct: number; seconds: number };
  };
  hunts?: HuntsDef;
  /** hpBands: ascending inclusive upper bounds of remaining HP / max HP, the last one 1. */
  tame?: { hpBands: { upTo: number; chance: number }[]; failureHealPct: number; cooldownSeconds: number; targets: TameTargetDef[] };
  shop?: { items: ShopItemDef[] };
}
export interface EconState {
  rng: { jige: RngState; drop: RngState; tame: RngState; gambleCoins?: RngState; gambleUnit?: RngState };
  roundKills: number; questTokens: number;
  ledger: { tokens: number };
  pendingDrops: string[];
  gamble?: { round: number; coins: number; units: number; own?: Partial<Record<GambleTable, number>> };
  /** False until the boss named by market.openAfterBossRound is killed or tamed; missing (older snapshots) means open. */
  marketOpen?: boolean;
  jige: number;
  collection: { done: string[]; paid: boolean };
  /** `holdUntil`: the tick a shadow's hold ends, once a hit started it (see EconomyDef shadow.hold). */
  events: { id: number; kind: 'ssireum' | 'shadow'; spawnTick: number; grown: boolean; holdUntil?: number }[];
  /** 격파 targets by enemy id; missing (older snapshots) or a missing entry means never summoned (level 1, ready). */
  hunts?: Record<string, HuntSeat>;
  tamed: string[];
  /** Targets that refused a recruit: the tick a new attempt opens. */
  tameReady: { enemyId: number; tick: number }[];
  /** One record per quest this seat met, kept after the round moves on. */
  questResults: Partial<Record<QuestId, QuestRecord>>;
  /** Shop items held but not attached, by item id; absent until the first purchase. */
  items?: Record<string, number>;
  /** Shop items bought this game, by item id, never lowered; absent until the first purchase. */
  itemsBought?: Record<string, number>;
}

export interface RngState { s: number }
export interface Unit {
  id: number; defId: string; cooldown: number; attackCount: number; periodic: number[];
  chargeTicks?: number; charged?: boolean; streak?: { enemyId: number; count: number };
  neighborHits?: number; neighborLockUntil?: number; explodeReadyTick?: number;
  cost?: number;
  item?: string;
}
export interface Vuln { pct: number; damageType: DamageType | 'all'; ticks: number; stacks: number }
export interface Dot { remaining: number; pulsesLeft: number; nextPulse: number }
export interface Enemy {
  id: number; defId: string; hp: number; maxHp: number; d: number; boss: boolean; round: number;
  stunTicks: number; slow: { pct: number; ticks: number } | null;
  vulns: Record<string, Vuln>; dots: Record<string, Dot>; fireHit: Record<string, number>;
  stunEndTick?: number; knockedRound?: number;
  vulnCaster?: { unitId: number; attack: number; key: string }; ctl?: BossControlLog;
}
export interface GroundFire { source: string; from: number; to: number; basePerPulse: number; nextPulse: number; endTick: number }
export interface RoundStats { round: number; hpSpawned: number; damageDealt: number; damageInRound: number; maxEnemies: number; endEnemies: number; bossKillSeconds: number | null }
export interface GameResult { outcome: 'clear' | 'defeat'; reason: 'limit' | 'boss' | null; round: number }
export interface GameState {
  difficulty?: Difficulty;
  data: GameData; tick: number; phase: 'prep' | 'round' | 'ended';
  round: number; roundStartTick: number; roundEndTick: number; spawned: number;
  result: GameResult | null;
  tokens: number; coins: number; buckwheat: number;
  slots: (Unit | null)[]; open: boolean[];
  /** Grade 1-2 units the player put away off the board (no attacks, no auras); absent until first used. */
  storage?: Unit[];
  summonCounts: Record<string, number>; grade1Summons: number;
  enemies: Enemy[]; fires: GroundFire[];
  upgrades: Record<UpgradeId, number>;
  overLimitTicks: number; helperOpens: number;
  /** Normal enemies alive when the final boss fell; set only once a `finalCleanup` lane starts its cleanup. */
  cleanupFrom?: number;
  /** Combines that went through from the recipe list (`via: 'list'`); absent until the first one. */
  helperCombines?: number;
  stats: RoundStats[];
  rng: { summon: RngState; combat: RngState };
  nextId: number;
  income?: { round: number; firstHit: Record<string, true>; timerTicks: Record<string, number>; timerPaid: Record<string, number> };
  econ?: EconState;
}
export type Command =
  | { type: 'summon' } | { type: 'combine'; result: string; slot?: number; unitId?: number; via?: 'list' } | { type: 'sell'; slot: number; unitId?: number }
  | { type: 'move'; from: number; to: number; unitId?: number; toUnitId?: number | null } | { type: 'convertToken' }
  | { type: 'upgrade'; id: UpgradeId } | { type: 'helperOpened' }
  | { type: 'jigeSwap'; source: JigeSource; result: string }
  | GambleCommand
  | { type: 'hunt'; enemy: string } | { type: 'tame'; enemyId: number }
  | { type: 'store'; slot: number; unitId?: number } | { type: 'storeAll' }
  | { type: 'retrieve'; defId: string; slot?: number } | { type: 'sellStored'; defId: string }
  | { type: 'buyItem'; item: string } | { type: 'attachItem'; item: string; slot: number; unitId?: number };
export type GambleCommand = { type: 'gambleCoins'; stake: number } | { type: 'gambleUnit'; table: GambleTable };
export type GambleEvent =
  | { type: 'gambleCoins'; stake: number; multiplier: number; payout: number }
  | ({ type: 'gambleUnit'; table: GambleTable; buckwheatCost: number; coinCost?: number; consolation: number; jige: boolean } & (
    { result: 0; defId?: never; unitId?: never } |
    { result: Exclude<GambleUnitResult, 0>; defId: string; unitId: number }
  ));
export type RejectReason = 'ended' | 'noToken' | 'noSlot' | 'noUnit' | 'closedSlot' | 'missingMaterials' | 'noCoins' | 'noBuckwheat' | 'maxed' | 'unknown'
  | 'notAlive' | 'notSpirit' | 'noSupportToken' | 'targetNotAlive' | 'targetAlreadyReceived' | 'staleUnit' | 'badArgs'
  | 'marketClosed' | 'marketLocked' | 'gambleRound' | 'gambleLimit' | 'huntClosed' | 'huntOut' | 'noTarget' | 'tameCondition'
  | 'cooldown' | 'noJige' | 'notEvolved'
  | 'notStorable' | 'nothingToStore' | 'notStored' | 'slotTaken'
  | 'itemLimit' | 'noItem' | 'itemTooEarly' | 'notTamed' | 'blocked' | 'locked' | 'noBigSlot';
export type HitEffect = 'crit' | 'execute' | 'explosion';

export type GameEvent =
  | GambleEvent
  | { type: 'roundStart'; round: number }
  /** `hp` only when the spawn does not use the data's HP for the round (a 격파 target's level). */
  | { type: 'spawn'; enemyId: number; defId: string; hp?: number }
  | { type: 'summon'; unitId: number; defId: string; grade: number; slot: number }
  | { type: 'combine'; replacedUnitId: number; unitId: number; defId: string; slot: number }
  | { type: 'attack'; unitId: number; enemyId: number }
  | { type: 'damage'; enemyId: number; amount: number; source: string; effect?: HitEffect }
  | { type: 'kill'; enemyId: number } | { type: 'speedChange'; enemyId: number; d: number; speed: number }
  | { type: 'ended'; result: GameResult }
  | { type: 'cleanupStart'; enemies: number }
  | { type: 'jigeSwap'; source: JigeSource; unitId: number; defId: string }
  | { type: 'questReward'; quest: GeneralQuestId; coins: number; buckwheat: number; tokens: number }
  | { type: 'tame'; enemyId: number; defId: string; unitId: number; slot: number }
  /** One paid attempt: the odds shown before the roll, what was spent, and whether it worked. */
  | { type: 'tameTry'; enemyId: number; defId: string; chance: number; success: boolean; buckwheat: number; coins: number; tokens: number }
  | { type: 'grow'; enemyId: number; hp: number } | { type: 'flee'; enemyId: number }
  /** A 격파 target of `level` died in time (paid) or ran out of time (nothing). */
  | { type: 'hunt'; enemy: string; level: number; outcome: 'won' | 'fled'; coins: number; buckwheat: number }
  | { type: 'itemBought'; item: string }
  | { type: 'itemAttached'; item: string; unitId: number; defId: string; replaced: string | null };
export interface StepResult { events: GameEvent[]; rejected: { command: Command; reason: RejectReason }[] }
