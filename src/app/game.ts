import pixelFontUrl from '../assets/fonts/PixelifySans.ttf?url';
import {
  ART_SPECIES_IDS,
  GACHA_RULES,
  gameConfig,
  MOVE_NAMES,
  POKEMON_NAMES,
  REGIONS,
  STARTER_SPECIES,
} from '../data';
import {
  addMember,
  attackTypeOf,
  ballsFor,
  type Command,
  captureForm,
  captureLevel,
  catchChance,
  catchRing,
  chargeNeed,
  createRun,
  createSnapshot,
  drawJoinOffers,
  dropCapture,
  formAt,
  formOfMember,
  GAME_TYPES,
  type GameConfig,
  type GameEvent,
  type GameType,
  guardAfterReplace,
  hashRun,
  isJoinEncounter,
  moveIdOf,
  nextStep,
  openBossCatch,
  PHASE_LEVELUP,
  placeTypes,
  previewHybrid,
  type Run,
  signatureReady,
  stageForLevel,
  starterSignatureOf,
  statsOf,
  statsOfMember,
  summarizeRun,
  syncMember,
  teamGuard,
  teamIsFull,
  themeTypes,
  tick,
  typeAdvice,
  typesOfSpecies,
  waveAdvice,
  writeSnapshot,
} from '../domain';
import {
  activeBanners,
  addSeen,
  applyUpgrades,
  CANDIES_PER_BOSS,
  CANDIES_PER_RUN,
  CAUGHT_CANDIES,
  type CatalogEntry,
  canStartWith,
  chooseFirstStarter,
  dex,
  dexCounts,
  drawGacha,
  drawLegend,
  legendBanner,
  legendView,
  levelUp,
  levelUpCost,
  nextGoal,
  type Profile,
  permanentLadder,
  pityView,
  rateTable,
  recordRun,
  rewardsFor,
  starterChoices,
  startLevelOf,
  weekEndsDay,
} from '../meta';
import {
  type ChallengeMode,
  configHash,
  encodeRecording,
  gachaWorld,
  normalizeCommand,
  RULES_VERSION,
  startVerifiedRun,
} from '../online';
import { Renderer } from '../render';
import {
  AccountScreen,
  AttackNamer,
  attackKey,
  BOSS_DEFEAT_MS,
  BOSS_ENTRY_MS,
  BOSS_FINAL_MS,
  BossMoment,
  type BossMomentView,
  bossCartel,
  bossLabel,
  type CardTextContext,
  CatchView,
  type CatchViewState,
  ChallengesScreen,
  CollectionScreen,
  type ControlScheme,
  CreditsScreen,
  candyHowLine,
  candyLines,
  creditLines,
  describeEvent,
  disclaimerShort,
  EvolutionBanner,
  EvolutionMoment,
  earnedCandiesLine,
  FIRST_COLLECTION_TIP,
  FIRST_TIME_PAGES,
  firstCandiesTip,
  type GachaBannerView,
  GachaScreen,
  GamePause,
  hudView,
  installPixelStyle,
  isControlScheme,
  isRealEvolution,
  JOIN_MS,
  JoinScreen,
  type JoinView,
  LineAlarm,
  labelPriority,
  lineMessage,
  MemberSheet,
  MoveLabelPolicy,
  MoveLabels,
  MusicPlayer,
  moveName,
  musicTension,
  Overlay,
  pauseMs,
  percentBp,
  pokemonName,
  ReplaceScreen,
  type ReplaceView,
  ResultsScreen,
  rewardsPanel,
  SettingsScreen,
  SoundFx,
  SoundToggle,
  STEP_COLOR,
  type StarterOption,
  StarterScreen,
  StartScreen,
  schemeTip,
  setNames,
  signatureLine,
  spriteTile,
  strongerText,
  TeamBar,
  THROW_MS,
  type TileGlow,
  TouchLayout,
  TunePanel,
  TYPE_COLORS,
  trackFor,
  typeName,
  UltimateCue,
  uiSoundFor,
  ultimateHint,
  WaveBanner,
  waveCartel,
} from '../ui';
import { BENCH_LOADS, type BenchLoad, benchScenario } from './benchScenario';
import { type BestRun, browserStore, loadBestRun, saveIfBest } from './bestRun';
import { GAME_TITLE } from './config';
import { playCry } from './cries';
import { FixedStepper } from './fixedStepper';
import { HitStop, hitStopOf } from './hitStop';
import { Input, RELEASE_PICK } from './input';
import { commandFromInput } from './inputLogic';
import {
  isPhone,
  isPhoneLayout,
  layoutConfig,
  loadLayout,
  type PhoneLayout,
  resolveLayout,
  saveLayout,
} from './layout';
import { FrameMetrics, type Stats, summarize } from './metrics';
import { AccountController } from './online/accountController';
import { ChallengesController } from './online/challengesController';
import { createOnlineSession, messageOf } from './online/session';
import {
  downloadProfile,
  type LoadedProfile,
  loadProfile,
  pickProfileFile,
  saveProfile,
} from './profileStore';
import {
  isUltimateKey,
  keyLabel,
  loadAutoAim,
  loadMuted,
  loadScheme,
  loadUltimateKey,
  loadVolumes,
  markTip,
  saveAutoAim,
  saveMuted,
  saveScheme,
  saveUltimateKey,
  saveVolumes,
  ULTIMATE_KEYS,
  type UltimateKey,
} from './settings';
import { loadSpeciesTextures, spriteUrls } from './sprites';
import { commandForScheme } from './touchLogic';
import {
  applyTune,
  changedKnobs,
  neutral,
  sanitizeTune,
  TUNE_DEFS,
  TUNE_KEY,
  type TuneValues,
  tuneToPatch,
} from './tune';

const MAX_SLOTS = 64;
const MAX_ENEMIES = 512;
const POINTER_DEAD_ZONE = 3;
/** Share of its charge from which a Pokémon's portrait glows: its move is about to go off (4F-D). */
const NEAR_CHARGE = 0.75;
const BENCH_WARMUP_FRAMES = 120;
const BENCH_MEASURED_FRAMES = 600;

export interface BrowserBenchResult {
  readonly scenario: string;
  readonly frames: number;
  readonly fps: number;
  readonly frameMs: Stats;
  readonly ticksPerFrame: number;
  /** Domain cost of one tick, averaged over frames that ran at least one tick. */
  readonly tickMsPerTick: Stats;
  readonly tickMsPerFrame: Stats;
  readonly snapshotMsPerFrame: Stats;
  readonly renderMsPerFrame: Stats;
  /** tick + snapshot + render CPU time per frame: what has to fit in the frame budget. */
  readonly cpuMsPerFrame: Stats;
  readonly heapBytesPerFrameLowerBound: number;
  readonly garbageCollections: number;
  readonly preciseHeap: boolean;
  readonly userAgent: string;
  readonly devicePixelRatio: number;
  readonly viewport: string;
}

declare global {
  interface Window {
    __benchResult?: BrowserBenchResult;
    /** ?debug only (4G-I): end the run now, and read the profile. */
    __lose?: () => void;
    __profile?: () => Profile;
    /** ?debug only (4X): the next level-up of the run on screen, and a weakened boss to capture. */
    __levelUp?: () => void;
    __charge?: () => void;
    __catch?: (species: string) => void;
    /** Read-only view of the run for browser smoke tests; only present with ?debug or ?bench. */
    __debug?: () => {
      tick: number;
      playerX: number;
      hp: number;
      balls: number;
      enemies: number;
      phase: string;
      level: number;
      offers: number;
      loadout: number;
      team: number;
      pendingCapture: string;
      wave: number;
      screen: string;
      kills: number;
      bossHp: number;
      bossMaxHp: number;
      bossSpecies: string;
      dying: boolean;
      music: string | null;
      musicAsked: string | null;
      starter: string;
      pickups: number;
      autoAim: boolean;
      aimMode: string;
      lockId: number;
      enemyShots: number;
      scheme: string;
      invuln: number;
      aimX: number;
      aimY: number;
      /** Biome of each wave, the lines in the pool of the run and the tint of the field now. */
      waveThemes: readonly string[];
      poolSize: number;
      biomeColor: number;
      /** The fight of a boss: things on the floor, the phase (1 = fury) and the ticks the core is open. */
      hazards: number;
      striking: number;
      bossPhase: number;
      bossCoreOpen: number;
      /** Kinds of the things on the floor now, for the smoke test. */
      hazardKinds: readonly string[];
      /** Moves cast so far, and the labels that were shown / left out (ADR-039). */
      moveCasts: number;
      labelsShown: number;
      labelsDropped: number;
      sheetOpen: boolean;
    };
  }
}

function heapBytes(): number {
  const perf = performance as Performance & { memory?: { usedJSHeapSize: number } };
  return perf.memory?.usedJSHeapSize ?? 0;
}

function benchCommand(tickCount: number): Command {
  // The assisted aim keeps the benchmark scene fighting without an aim input.
  return { moveX: tickCount % 240 < 120 ? 1 : -1, autoAim: true };
}

function finishBench(metrics: FrameMetrics, load: BenchLoad): BrowserBenchResult {
  const n = metrics.count;
  const cpu = new Float64Array(n);
  const perTick: number[] = [];
  let totalFrameMs = 0;
  let totalTicks = 0;
  for (let i = 0; i < n; i++) {
    cpu[i] = (metrics.tickMs[i] ?? 0) + (metrics.snapshotMs[i] ?? 0) + (metrics.renderMs[i] ?? 0);
    totalFrameMs += metrics.frameMs[i] ?? 0;
    totalTicks += metrics.ticks[i] ?? 0;
    const ticks = metrics.ticks[i] ?? 0;
    if (ticks > 0) perTick.push((metrics.tickMs[i] ?? 0) / ticks);
  }
  const allocation = metrics.allocation();
  return {
    scenario: `${load.balls} balls, ${load.enemies} enemies`,
    frames: n,
    fps: n / (totalFrameMs / 1000),
    frameMs: summarize(metrics.frameMs, n),
    ticksPerFrame: totalTicks / n,
    tickMsPerTick: summarize(perTick, perTick.length),
    tickMsPerFrame: summarize(metrics.tickMs, n),
    snapshotMsPerFrame: summarize(metrics.snapshotMs, n),
    renderMsPerFrame: summarize(metrics.renderMs, n),
    cpuMsPerFrame: summarize(cpu, n),
    heapBytesPerFrameLowerBound: allocation.bytesPerFrame,
    garbageCollections: allocation.collections,
    preciseHeap: (metrics.heapBytes[0] ?? 0) > 0,
    userAgent: navigator.userAgent,
    devicePixelRatio: window.devicePixelRatio,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
  };
}

/** One command for the next tick: a card choice while a level-up is pending, otherwise movement. */
function nextCommand(
  run: Run,
  input: Input,
  deadZone: number,
  autoAim: boolean,
  scheme: ControlScheme,
  config: GameConfig,
): Command {
  // Whatever the thumb did while a card or a screen was open is not a command for the game.
  const pad = input.takePad();
  const ultimateAsked = input.takeUltimate();
  if (run.phase === 'levelup') {
    const index = input.takePick();
    return index === null
      ? { moveX: 0, autoAim }
      : { moveX: 0, autoAim, action: { type: 'pick', index } };
  }
  if (run.phase === 'replace') {
    const pick = input.takePick();
    if (pick === null) return { moveX: 0, autoAim };
    return {
      moveX: 0,
      autoAim,
      action: pick === RELEASE_PICK ? { type: 'release' } : { type: 'replace', slot: pick },
    };
  }
  // 4X: a weakened boss waits for the throw: a click or a tap on the field throws there; Space
  // throws where the pointer aims.
  if (run.phase === 'catch') {
    input.takePick();
    const at = input.takeThrow();
    const aimX = input.state.aimX ?? run.aimX;
    const aimY = input.state.aimY ?? run.aimY;
    if (at === null) return { moveX: 0, autoAim, aimX, aimY };
    const point = at === 'aim' ? { x: aimX, y: aimY } : at;
    return { moveX: 0, autoAim, throw: true, aimX: point.x, aimY: point.y };
  }
  // Outside a card or replace choice a number key (or a tap on a Pokémon's tile) throws the
  // signature of that place of the team; the domain ignores it if it is not ready (4F-D). The ULTI
  // button of the two thumbs (4G-H) throws the first one that is ready.
  const picked = input.takePick();
  const ultimate = ultimateAsked ? firstReadySignature(run, config) : null;
  const cast = picked ?? ultimate;
  // The touch schemes (4G-G) build the command from the thumb; the classic one from keys and pointer.
  const command =
    scheme === 'classic'
      ? {
          ...commandFromInput(input.state, run.player.x, deadZone, autoAim),
          aimMode: 'manual' as const,
        }
      : commandForScheme(scheme, pad, run, config, deadZone);
  return cast !== null && cast >= 0 ? { ...command, cast } : command;
}

/** The first place of the team whose signature is ready (4G-H, the ULTI button), or null. */
function firstReadySignature(run: Run, config: GameConfig): number | null {
  for (let i = 0; i < run.team.length; i++) if (signatureReady(run, config, i)) return i;
  return null;
}

/** The arrow (or plus sign) between the pictures of the evolution banner. */
function arrow(symbol = '→'): HTMLElement {
  const node = document.createElement('div');
  node.textContent = symbol;
  node.style.cssText = 'font-size:28px;font-weight:800;opacity:0.9;';
  return node;
}

/**
 * Sprint 6A, block 6: the privacy policy and the terms (static pages of `public/legal`, in Spanish;
 * each links its English version), linked from the menu and from the login.
 */
const LEGAL = {
  privacyUrl: './legal/privacidad.html',
  termsUrl: './legal/terminos.html',
} as const;

/** 4G-I: the title is a menu of its own; the starter is picked on its own screen. */
type Screen =
  | 'menu'
  | 'starters'
  | 'collection'
  | 'gacha'
  | 'credits'
  | 'settings'
  | 'account'
  | 'challenges'
  | 'playing'
  | 'results';

/** Screens that are menus (no run on screen, no HUD). */
function isMenuScreen(screen: Screen): boolean {
  return screen !== 'playing' && screen !== 'results';
}

/** Debug aids (?debug&…): start from a prepared state to reach a scene quickly. */
function applyDebugParams(run: Run, config: GameConfig, params: URLSearchParams): void {
  const number = (name: string): number | null => {
    const raw = params.get(name);
    return raw === null || raw === '' || Number.isNaN(Number(raw)) ? null : Number(raw);
  };
  const xp = number('xp');
  if (xp !== null) run.player.xp = xp;
  const hp = number('hp');
  if (hp !== null) run.player.hp = hp;
  const wave = number('wave');
  if (wave !== null) {
    run.wave.index = wave; // wave=7 jumps straight to the final boss
    // The bosses between waves that this jump skips must not appear all at once.
    run.boss.next = (config.interludes ?? []).filter((boss) => boss.after <= wave).length;
  }
  // bossNo=1..3 brings the intermediate boss of that number right away (use it with wave=its `after`).
  const bossNo = number('bossNo');
  if (bossNo !== null) run.boss.next = Math.max(0, bossNo - 1);
  // team=a,b,c replaces the team with these Pokémon (up to six; the first is the starter).
  const team = params.get('team') ?? params.get('loadout');
  if (team !== null) {
    const species = team
      .split(',')
      .filter((id) => config.species[id] !== undefined)
      .slice(0, config.team.maxMembers);
    run.team = [];
    run.loadout = [];
    run.cooldowns = [];
    run.bodies = [];
    for (const id of species) addMember(run, config, id, 1);
  }
  // ballLevel=N sets the level of every Pokémon of the team (to see a stage or a full set of balls).
  const level = number('ballLevel');
  if (level !== null) {
    run.team.forEach((member, index) => {
      member.level = Math.max(1, Math.min(config.team.maxLevel, level));
      syncMember(run, config, index);
    });
  }
  // charge=N gives every Pokémon N hits of charge, so a move is one hit away (ADR-039).
  const charge = number('charge');
  if (charge !== null) for (const member of run.team) member.charge = Math.max(0, charge);
  // offers=growth opens a level-up with a Pokémon card of each kind for the first Pokémon.
  if (params.get('offers') === 'growth') {
    run.offers = [
      { kind: 'train', member: 0 },
      { kind: 'power', member: 0 },
      { kind: 'cadence', member: 0 },
    ];
    run.phase = 'levelup';
  }
  // capture=<species> lets a captured Pokémon of that species fall in front of the launcher;
  // captureStage=2 or 3 makes it the ball of an evolved enemy (a Rapidash boss is stage 2).
  const captured = params.get('capture');
  const def = captured === null ? undefined : config.species[captured];
  if (captured !== null && def !== undefined) {
    const stage = Math.max(1, Math.min(3, number('captureStage') ?? 1));
    dropCapture(run, config, captured, def.type, run.player.x, 200, stage);
  }
  // 4X: offers=join opens a join encounter at once (the wild Pokémon of the first biome).
  if (params.get('offers') === 'join') {
    const rules = config.capture.join;
    if (rules !== undefined) {
      run.offers = drawJoinOffers(run, config, rules);
      run.phase = 'levelup';
    }
  }
  // 4X: catch=<species> opens the capture of that boss, weakened in the middle of the field
  // (catchTicks=N: N ticks of fight, so the chance can be tried for a fast or a slow fight).
  const catchSpecies = params.get('catch');
  if (catchSpecies !== null) debugCatch(run, config, catchSpecies, number('catchTicks') ?? 1800);
}

/** 4X, debug: a boss of `species`, weakened in the middle of the field, waits for the throw. */
function debugCatch(run: Run, config: GameConfig, species: string, fightTicks: number): void {
  const def = config.species[species];
  if (def === undefined || run.phase !== 'playing') return;
  run.boss.tick = fightTicks;
  run.boss.hpAtSpawn = run.player.hp;
  openBossCatch(run, config, {
    id: 999,
    species,
    type: def.type,
    hp: 0,
    x: config.arena.width / 2,
    y: 220,
    speed: 0,
    radius: config.interludes?.[0]?.radius ?? 40,
    threat: 1,
    xp: 0,
    burnTicks: 0,
    burnDps: 0,
    slowTicks: 0,
    slow: 0,
  });
}

/**
 * Composition root of the game: wires the domain, the renderer, the input, the overlay and the
 * three screens (title, play, results), and owns the clock. The domain never sees time; it only
 * receives one command per tick.
 */
export async function startGame(host: HTMLElement): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const bench = params.has('bench');
  // ?bench = stress scene (40 balls, 150 enemies); ?bench=real = the measured real peak load.
  const benchLoad = params.get('bench') === 'real' ? BENCH_LOADS.real : BENCH_LOADS.stress;
  const showDebug = bench || params.has('debug');
  // Measurement aid: run tick + snapshot but skip drawing, to separate the costs.
  const skipRender = params.has('norender');
  // ?starter=<species> skips the title screen (used by the browser tests and benchmarks).
  const starterParam = params.get('starter');
  const skipTitle = bench || (starterParam !== null && STARTER_SPECIES.includes(starterParam));

  // The layout of a phone held sideways (4G-J, block 4): A or B, or none on a tablet or a desktop.
  // B plays on a wider field, so the shipped config the runs start from depends on it.
  const phone = isPhone(
    window.matchMedia?.('(pointer: coarse)').matches === true,
    window.innerWidth,
    window.innerHeight,
  );
  const layout = resolveLayout(params.get('layout'), loadLayout(browserStore()), phone);
  const shipped = layoutConfig(gameConfig, layout);
  if (layout !== null) host.dataset.layout = layout;
  let config: GameConfig = shipped;
  const newSeed = (): number => Number(params.get('seed')) || Date.now() >>> 0;
  let starter = skipTitle && starterParam !== null ? starterParam : (STARTER_SPECIES[0] ?? '');
  let run: Run;
  if (bench) {
    const scenario = benchScenario(gameConfig, 1, benchLoad);
    run = scenario.run;
    config = scenario.config;
  } else {
    run = createRun(config, newSeed(), starter);
  }
  if (showDebug && !bench) applyDebugParams(run, config, params);
  // ?debug&bossHp=0.05 scales the health of every boss (4G-H: to see the death of a legendary).
  // ?debug&legend=kyogre makes that legendary the final boss (to see its arena and its attacks).
  const legendParam = params.get('legend');
  if (showDebug && !bench && legendParam !== null && config.boss !== undefined) {
    config = { ...config, boss: { ...config.boss, finals: [legendParam] } };
  }
  const bossHpParam = Number(params.get('bossHp'));
  if (showDebug && !bench && bossHpParam > 0) {
    config = {
      ...config,
      ...(config.boss === undefined
        ? {}
        : { boss: { ...config.boss, hpScale: config.boss.hpScale * bossHpParam } }),
      interludes: (config.interludes ?? []).map((b) => ({
        ...b,
        hpScale: b.hpScale * bossHpParam,
      })),
    };
  }

  // The names the screens show come from the data layer once (ADR-036): Pokémon and moves in Spanish.
  setNames(POKEMON_NAMES, MOVE_NAMES);
  // Species -> small code the render uses to pick art; the domain never sees art. The art table
  // also holds every evolution form; since 4G-I the snapshot says which form each ball shows.
  const speciesIds = [...new Set([...Object.keys(config.species), ...ART_SPECIES_IDS])];
  const speciesCodes = new Map(speciesIds.map((id, code) => [id, code]));
  const urls = spriteUrls();
  const art = { spriteUrl: (form: string): string | undefined => urls.get(form) };
  let prev = createSnapshot(MAX_SLOTS, MAX_ENEMIES);
  let curr = createSnapshot(MAX_SLOTS, MAX_ENEMIES);
  writeSnapshot(run, prev, speciesCodes, config);
  writeSnapshot(run, curr, speciesCodes, config);

  const renderer = await Renderer.create(
    host,
    config,
    MAX_SLOTS,
    MAX_ENEMIES,
    await loadSpeciesTextures(speciesIds),
  );
  renderer.setSpeciesIds(speciesIds);
  // 4G-J: on a phone layout the biome goes on behind the side bands (no empty black bars).
  renderer.setSurround(layout !== null);
  installPixelStyle(host, pixelFontUrl);
  const overlay = new Overlay(host);
  const teamBar = new TeamBar(
    host,
    art,
    (species) => config.species[species]?.type,
    (member) => formOfMember(config, member),
    (member, index): TileGlow => {
      if (signatureReady(run, config, index)) return 'ready';
      const need = chargeNeed(config, stageForLevel(config, member.level, member.species));
      return member.charge >= need * NEAR_CHARGE ? 'near' : 'idle';
    },
  );
  const cartel = new WaveBanner(host);
  const touchLayout = new TouchLayout(host, () => input.requestUltimate());
  const replaceScreen = new ReplaceScreen(host);
  // 4X, block 1: the join encounters of a level-up and the capture of a weakened boss.
  const joinScreen = new JoinScreen(host);
  const catchView = new CatchView(host);
  /** The capture as it was when the sphere was thrown: held on screen while the throw plays. */
  let catchHold: { view: CatchViewState; until: number } | null = null;
  const sheet = new MemberSheet(host);
  const moveLabels = new MoveLabels(host);
  // At most three move names at once; the starter's move always shows (ADR-039, M11).
  const labelPolicy = new MoveLabelPolicy(3, 900);
  const banner = new EvolutionBanner(host);
  const moment = new EvolutionMoment(host);
  const bossMoment = new BossMoment(host);
  const pause = new GamePause();
  // 4V: the hits that matter freeze the game for a few hundredths of a second (presentation only).
  const hitStop = new HitStop();
  // Only Space or the visible button skip the evolution pause (4H-B2: a stray key or tap used to
  // skip it); the grace time lives in `GamePause.skip`.
  const skipEvolution = (): void => {
    if (pause.skip(performance.now())) {
      moment.hide();
      bossMoment.hide();
    }
  };
  moment.setOnSkip(skipEvolution);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') skipEvolution();
  });
  const startScreen = new StartScreen(host);
  const starterScreen = new StarterScreen(host, art);
  // 4X (decision 4): every profile owns the four classic starters; the starters of the other regions
  // come from the weekly starter banner.
  // In Pokédex order, the order of the grid, so the keys 1-4 pick what is shown in that place.
  // The gacha (4G-J, ADR-057; 4X): its catalogue, the legendaries (★6, from keys: not in the coin
  // catalogue, but the Pokédex and the choice of a starter show them like the rest) and the weekly
  // banners by the real date. Sprint 6A: built by `gachaWorld`, the same function the server uses, so
  // the banners the game shows are the ones the server draws on.
  const world = gachaWorld(gameConfig);
  const firstChoices = world.classics;
  const collectionScreen = new CollectionScreen(host, art);
  const gachaScreen = new GachaScreen(host, art);
  // Sprint 6A: logging in and the account; the challenges and their ranking.
  const accountScreen = new AccountScreen(host);
  const challengesScreen = new ChallengesScreen(host);
  const catalog = world.catalog;
  const catalogOf = world.catalogOf;
  const dexPool = world.dexPool;
  const bannerInput = world.bannerInput;
  // 4V: the balls of the rare Pokémon wear a halo on the field (violet for a ★4, gold for a ★5).
  renderer.setRarity(Uint8Array.from(speciesIds, (id) => catalogOf.get(id)?.stars ?? 0));
  // ?nofeel: no sparks, numbers or deaths of the hits (to measure what they cost).
  if (params.has('nofeel')) renderer.setFeel(false);
  // ?debug&day=N shows the banners of another day (days since 1970-01-01), to try the rotation.
  const debugDay = Number(params.get('day'));
  const today = (): number =>
    showDebug && Number.isFinite(debugDay) && debugDay > 0
      ? Math.floor(debugDay)
      : Math.floor(Date.now() / 86_400_000);
  const rates = rateTable(GACHA_RULES);
  let gachaSelected = 0;
  /**
   * 4X, block 5 (19th playtest: "al pulsar cualquier botón del menú se ve un frame de la partida
   * anterior al abrir la pantalla y al volver"): an opaque backdrop right over the canvas of the game,
   * on while a menu is up. The menus come in with a short rise from transparent (4V); without it, the
   * last frame of the run showed through during that rise.
   */
  const menuBackdrop = document.createElement('div');
  menuBackdrop.dataset.menuBackdrop = '';
  menuBackdrop.style.cssText =
    'position:absolute;inset:0;display:none;pointer-events:none;' +
    'background:linear-gradient(180deg,#2b3a73,#1f2547 60%,#14172b);';
  const gameCanvas = host.querySelector('canvas[data-game-canvas]');
  if (gameCanvas !== null) gameCanvas.after(menuBackdrop);
  else host.prepend(menuBackdrop);
  const setMenuBackdrop = (on: boolean): void => {
    menuBackdrop.style.display = on ? 'block' : 'none';
  };
  /** Every menu screen off (each `show*` then turns its own on). */
  const hideMenus = (): void => {
    setMenuBackdrop(true);
    startScreen.hide();
    starterScreen.hide();
    collectionScreen.hide();
    gachaScreen.hide();
    accountScreen.hide();
    challengesScreen.hide();
    // Nothing of the last run stays over a menu (the sign of its wave, 4G-I).
    cartel.hide();
  };
  const creditsScreen = new CreditsScreen(host);
  const resultsScreen = new ResultsScreen(host);
  // The control scheme (4G-G): the player's choice, else what suits the device; ?controls=smart|
  // motion|sling|classic forces one (used by the browser tests and to try them on the phone).
  let scheme: ControlScheme = 'classic';
  const input = new Input(
    host,
    () => renderer.view,
    () => scheme,
    () => run.player.x,
    () => ({ x: run.aimX, y: run.aimY }),
    {
      width: config.arena.width,
      height: config.arena.height,
      playerY: config.player.y,
      margin: config.player.margin,
    },
  );
  // 4X: while a weakened boss waits (and no moment plays over it), a click or a tap is the throw.
  input.setCatching(
    () => screen === 'playing' && run.phase === 'catch' && !pause.active(performance.now()),
  );
  const store = browserStore();
  // 4X, block 4: the key of the Ultimate (Q by default; the right click always throws it too).
  let ultimateKey: UltimateKey = loadUltimateKey(store);
  input.ultimateKey = ultimateKey;
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches === true;
  const ultimateLabel = (): string => (coarsePointer ? 'ULTI' : keyLabel(ultimateKey));
  teamBar.setUltimateKey(ultimateLabel());
  teamBar.setBallsOf((member) => ballsFor(config, member.level));
  const ultimateCue = new UltimateCue(host);
  // 4X, block 5: the team bar stands under the HUD, whatever its height (it covered "Nv" and the
  // wave on a phone).
  overlay.watchHud((bottom) => teamBar.setTop(bottom));
  // The persistent profile (ADR-025, 4G-I): collection, coins, candies. The run never reads it.
  const knownSpecies = (id: string): boolean => gameConfig.species[id] !== undefined;
  const freshSeed = (): number => Date.now() >>> 0;
  let profileState: LoadedProfile = loadProfile(store, knownSpecies, freshSeed(), firstChoices);
  // ?debug&coins=N adds coins to the profile (to try the gacha in the smoke and by hand).
  const debugCoins = Number(params.get('coins'));
  if (showDebug && debugCoins > 0) {
    profileState = {
      ...profileState,
      profile: { ...profileState.profile, coins: profileState.profile.coins + debugCoins },
    };
  }
  // 4X: ?debug&keys=N adds N legendary keys (their fragments), to try the legendary banner.
  const debugKeys = Number(params.get('keys'));
  if (showDebug && debugKeys > 0) {
    const legend = profileState.profile.legend;
    profileState = {
      ...profileState,
      profile: {
        ...profileState.profile,
        legend: {
          ...legend,
          fragments: legend.fragments + Math.floor(debugKeys) * GACHA_RULES.legend.keyFragments,
        },
      },
    };
  }
  let saveStatus = '';
  // Sprint 6A (ADR-061): the online session. Without a configured server it is `off` and the game is
  // the guest game of always. With a cloud account, the profile on screen is the server's copy, and
  // only the server changes it (every action asks it); the guest save of the browser stays as it was.
  const online = createOnlineSession(store);
  const profileNow = (): Profile => online.cloudProfile ?? profileState.profile;
  const setProfile = (next: Profile): void => {
    // The cloud profile is never changed here: the server sends the new one after every action.
    if (online.cloudProfile !== null) return;
    profileState = { profile: next, writable: profileState.writable };
    saveProfile(store, profileState);
  };
  const account = new AccountController(online, accountScreen, {
    guestProfile: () => profileState.profile,
    known: knownSpecies,
    classics: world.classics,
    onBack: () => showMenu(),
    privacyUrl: LEGAL.privacyUrl,
    termsUrl: LEGAL.termsUrl,
    now: () => Date.now(),
    download: (name, json) => {
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  });
  const challengeBoard = new ChallengesController(online, challengesScreen, {
    name: (id) => pokemonName(id),
    sprite: (id) => art.spriteUrl(id),
    wideLayout: layout === 'b',
    onPlay: (mode, species) => startRun(species, mode),
    onLogin: () => showAccount(),
    onBack: () => showMenu(),
    now: () => Date.now(),
  });
  // The menu and the account screen follow the session (a login coming back, a server asleep...).
  online.onChange(() => {
    if (screen === 'account') account.show();
    else if (screen === 'menu') showMenu();
  });
  if (!bench) void online.start();
  /** Species met in the run on screen, for the Pokédex (added when it ends). */
  const seenThisRun = new Set<number>();
  const coarse = window.matchMedia?.('(pointer: coarse)').matches === true;
  const forced = params.get('controls');
  scheme = isControlScheme(forced) ? forced : loadScheme(store, coarse);
  // Sound: starts muted only if the player chose so; the audio context wakes on the first gesture.
  const sound = new SoundFx(loadMuted(store));
  // 4W, block 6: the reveal of the gacha plays its sounds at its own moments.
  gachaScreen.setSound((id) => sound.play(id, performance.now()));
  // The original music of the game (4G-I), on the same audio context as the effects.
  const music = new MusicPlayer(() => sound.audioContext);
  music.muted = sound.muted;
  new SoundToggle(host, sound.muted, (muted) => {
    sound.muted = muted;
    music.muted = muted;
    saveMuted(store, muted);
  });
  for (const gesture of ['pointerdown', 'keydown'] as const) {
    window.addEventListener(gesture, () => sound.unlock());
  }
  // 4V (block 4): the buttons of the interface sound: a tick under the pointer, a blip to accept,
  // the same blip falling to go back. One delegated listener on the host, nothing per button.
  const buttonOf = (target: EventTarget | null): HTMLButtonElement | null =>
    target instanceof Element ? target.closest('button') : null;
  host.addEventListener('pointerover', (e) => {
    const b = buttonOf(e.target);
    if (b !== null && !b.disabled && buttonOf(e.relatedTarget) !== b) {
      sound.play('uiMove', performance.now());
    }
  });
  host.addEventListener('click', (e) => {
    const b = buttonOf(e.target);
    if (b === null || b.disabled || b.dataset.soundToggle !== undefined) return;
    const id = uiSoundFor(b.dataset.action, b.dataset.draw !== undefined);
    if (id !== null) sound.play(id, performance.now());
  });
  // The assisted aim is an accessibility option of the settings screen, off by default (4H-B2).
  let autoAim = loadAutoAim(store);
  const settingsScreen = new SettingsScreen(host);
  let volumes = loadVolumes(store);
  sound.masterVolume = volumes.master;
  sound.effectsVolume = volumes.effects;
  music.masterVolume = volumes.master;
  music.musicVolume = volumes.music;
  // ?tune: live tuning panel. The knobs rebuild the config from the shipped one on every change.
  if (params.has('tune') && !bench) {
    let tuneValues: TuneValues;
    try {
      tuneValues = sanitizeTune(gameConfig, JSON.parse(store?.getItem(TUNE_KEY) ?? 'null'));
    } catch {
      tuneValues = sanitizeTune(gameConfig, null);
    }
    config = layoutConfig(applyTune(gameConfig, tuneValues), layout);
    new TunePanel(
      host,
      TUNE_DEFS.map((d) => ({ ...d, neutral: neutral(d, gameConfig) })),
      tuneValues,
      (values) => {
        tuneValues = values;
        config = layoutConfig(applyTune(gameConfig, values), layout);
        try {
          store?.setItem(TUNE_KEY, JSON.stringify(values));
        } catch {
          // ignore: the tuning just is not remembered
        }
      },
      () =>
        JSON.stringify(
          {
            knobs: changedKnobs(gameConfig, tuneValues),
            configPatch: tuneToPatch(gameConfig, tuneValues),
          },
          null,
          2,
        ),
    );
  }
  const stepper = new FixedStepper();
  const metrics = bench ? new FrameMetrics(BENCH_MEASURED_FRAMES) : null;
  const pending: GameEvent[] = [];

  let screen: Screen = 'playing';
  let best: BestRun | null = loadBestRun(store);
  let moveCasts = 0;
  /** The notices that happen once per run: the signature is ready / was thrown for the first time. */
  let signatureAnnounced = false;
  let chargeHinted = false;
  /** The alarms of a boss near the defence line, once each per boss (4G-I). */
  const lineAlarm = new LineAlarm();
  /** When the run was won (ms), while the death of the legendary plays; 0 otherwise. */
  let victoryAt = 0;
  const namer = new AttackNamer();
  let signatureWasReady = false;
  let readyAnnounced = false;

  let last = performance.now();
  let frameCount = 0;
  let benchDone = false;
  // Smoothed readings for the debug panel.
  let emaFrame = 16.7;
  let emaTick = 0;
  let emaSnapshot = 0;
  let emaRender = 0;

  if (showDebug) {
    // Ends the run on screen at once (a defeat), for the smoke of the whole flow (4G-I).
    window.__lose = () => {
      run.player.hp = 0;
    };
    // 4X, for the smoke of the whole flow: exactly the experience of the next level-up (a join
    // encounter at the first one), and a weakened boss to capture in the run on screen.
    window.__levelUp = () => {
      run.player.xp = Math.max(run.player.xp, run.player.xpNext);
    };
    window.__catch = (species: string) => debugCatch(run, config, species, 1200);
    // 4X: the Ultimate of the team charged again (to try its key and its cue more than once).
    window.__charge = () => {
      for (const member of run.team) member.charge = 999;
    };
    window.__profile = () => profileNow();
    window.__debug = () => ({
      tick: run.tickCount,
      playerX: run.player.x,
      hp: run.player.hp,
      balls: run.bodies.length,
      enemies: run.enemies.length,
      phase: run.phase,
      level: run.player.level,
      offers: run.offers.length,
      loadout: run.loadout.length,
      team: run.team.length,
      pendingCapture: run.pendingCapture?.species ?? '',
      wave: run.wave.index,
      screen,
      kills: run.kills,
      bossHp: curr.bossHp,
      bossMaxHp: curr.bossMaxHp,
      bossSpecies: curr.bossMaxHp > 0 ? (speciesIds[curr.bossSpecies] ?? '') : '',
      dying: renderer.dying,
      music: music.nowPlaying,
      musicTension: music.tension,
      musicAsked: music.asked,
      starter: run.starter,
      pickups: run.pickups.length,
      autoAim: run.autoAim,
      aimMode: run.aimMode,
      lockId: run.lockId,
      /** Shots of ordinary enemies on the field now (4G-H). */
      enemyShots: run.hazards.filter((h) => h.link < 0).length,
      scheme,
      invuln: run.player.invuln,
      aimX: run.aimX,
      aimY: run.aimY,
      waveThemes: run.waveThemes,
      poolSize: run.pool.length,
      biomeColor: renderer.biomeColor,
      hazards: run.hazards.length,
      striking: run.hazards.filter((h) => h.telegraph <= 0 && h.kind !== 'zone').length,
      bossPhase: run.boss.phase,
      bossCoreOpen: run.boss.coreOpen,
      hazardKinds: run.hazards.map((h) => h.kind),
      strikesSeen: renderer.strikesSeen,
      wavesAlive: renderer.wavesAlive,
      /** Ticks to the next column-like strike of a boss, -1 if none is announced (4V captures). */
      nextStrike: run.hazards.reduce(
        (best, h) =>
          h.link >= 0 &&
          h.telegraph > 0 &&
          (h.kind === 'column' || h.kind === 'comb' || h.kind === 'sweep' || h.kind === 'rain') &&
          (best < 0 || h.telegraph < best)
            ? h.telegraph
            : best,
        -1,
      ),
      moveCasts,
      labelsShown: labelPolicy.shown,
      labelsDropped: labelPolicy.dropped,
      sheetOpen: sheet.open,
    });
  }

  const cardContext: CardTextContext & typeof art = {
    ...art,
    typeOf: (species) => config.species[species]?.type,
    ballAt: (slot) => run.loadout[slot],
    previewHybrid: (a, b) => previewHybrid(run, a, b),
    memberAt: (index) => run.team[index],
    formOf: (member) => formOfMember(config, member),
    // 4W, block 7: with the place, a split line tells the branch it will really take here.
    nextStep: (member) => nextStep(config, member, placeTypes(run, config)),
    ballsAt: (level) => ballsFor(config, level),
    joinView: (species, stage) => ({
      form: captureForm(config, species, stage),
      level: captureLevel(config, stage, species),
    }),
    powerStep: config.cards.powerStep,
    damageStep: config.cards.damageStep,
    cadenceFactor: config.cards.cadenceFactor,
    vitalityHp: config.cards.vitalityHp,
  };
  // The title screen names the signature of each starter and the form it starts with (4F-D).
  const signatureText = (id: string): string => {
    for (let stage = 1; stage <= config.team.stageLevels.length + 1; stage++) {
      const shape = starterSignatureOf(config, id, stage);
      const move = moveIdOf(config, id, stage);
      if (shape === null || move === undefined) continue;
      return signatureLine(moveName(move), shape.kind, pokemonName(formAt(config, id, stage)));
    }
    return '';
  };
  /**
   * 4W, block 7: what a split line can become and the type of place that picks each branch (the
   * type the line of always does not have: Gallade by fighting, since Gardevoir is psychic too).
   */
  const branchesOf = (id: string): { branches?: NonNullable<StarterOption['branches']> } => {
    const set = gameConfig.branches?.[id];
    if (set === undefined) return {};
    const usual = formAt(gameConfig, id, set.at);
    const usualDef = gameConfig.species[usual];
    const usualTypes = usualDef === undefined ? [] : typesOfSpecies(usualDef);
    return {
      branches: [
        { form: usual },
        ...set.options.map((o) => {
          const type = o.types.find((t) => !usualTypes.includes(t)) ?? o.types[0];
          return type === undefined ? { form: o.forms[0] ?? id } : { form: o.forms[0] ?? id, type };
        }),
      ],
    };
  };
  /** The Pokémon the starter screen offers now (4G-I: the classics the first time, then the collection). */
  const starterOptions = (ids: readonly string[]): StarterOption[] =>
    ids.flatMap((id) => {
      const type = config.species[id]?.type;
      if (type === undefined) return [];
      const owned = profileNow().owned[id];
      const note =
        owned === undefined
          ? ''
          : `Nivel permanente ${owned.level} · empieza en Nv ${startLevelOf(gameConfig, id, owned.level)}`;
      const entry = catalogOf.get(id);
      const region = REGIONS.find((r) => r.gen === entry?.gen)?.name;
      return [
        {
          id,
          type,
          signature: signatureText(id),
          note,
          types: entry?.types ?? [type],
          ...(region === undefined ? {} : { region }),
          final: entry?.final ?? id,
          ...(entry === undefined ? {} : { dex: entry.dex, stars: entry.stars, gen: entry.gen }),
          ...branchesOf(id),
          // 4W, block 5: for the filters "nivel subido" and "puede subir" of the grid.
          ...(owned === undefined
            ? {}
            : {
                level: owned.level,
                candies: profileNow().candies[id] ?? 0,
                nextCost: levelUpCost(owned.level),
              }),
        },
      ];
    });
  let starters: StarterOption[] = starterOptions(STARTER_SPECIES);
  /** Wave announcement: the theme, its type and the types that beat it (ADR-027). */
  const themeLabel = (id: string): string | null => {
    const theme = config.themes?.[id];
    if (theme === undefined) return null;
    const types = themeTypes(config, id);
    const counters = typeAdvice(config, types).effective.slice(0, 3);
    const hint = counters.length > 0 ? ` · le gana ${counters.map(typeName).join(' / ')}` : '';
    return `${theme.name} (${types.map(typeName).join(' / ')})${hint}`;
  };

  /**
   * Sprint 6A (ADR-061 §4): with a cloud account a run is a ticket of the server, which chooses its
   * seed and fixes its setup; the run records every command (normalised) and the server replays it
   * when it ends. `?debug`, `?tune`, `?seed` and the benches change the run, so they never go online.
   */
  const onlineEligible =
    !bench && !showDebug && !params.has('tune') && !params.has('seed') && !params.has('legend');
  let ticket: {
    readonly runId: string;
    readonly mode: ChallengeMode;
    readonly challengeId: string | null;
  } | null = null;
  let runMode: ChallengeMode = 'free';
  /** Why the run on screen does not count online ('' when it does, or for a guest). */
  let unverified = 'Esta partida empezó antes de conectar con tu cuenta: no cuenta en la nube.';
  let recording: Command[] = [];
  let startingRun = false;
  const startRun = (species: string, mode: ChallengeMode = runMode): void => {
    runMode = mode;
    if (online.cloudProfile === null) {
      unverified = '';
      beginRun(species, null);
      return;
    }
    if (!onlineEligible) {
      unverified = 'Partida de prueba (?debug, ?tune o ?seed): no cuenta online.';
      beginRun(species, null);
      return;
    }
    if (startingRun) return;
    startingRun = true;
    overlay.showToast('Preparando la partida…', performance.now());
    void online
      .need()
      .startRun({
        mode,
        starter: species,
        layout,
        rulesVersion: RULES_VERSION,
        configHash: configHash(gameConfig),
      })
      .then((r) => {
        ticket = { runId: r.runId, mode, challengeId: r.challengeId };
        unverified = '';
        beginRun(species, startVerifiedRun(gameConfig, r.setup));
      })
      .catch((error: unknown) => {
        // A challenge needs the server; a free run is played anyway, without cloud rewards.
        if (mode !== 'free') {
          overlay.showToast(messageOf(error), performance.now());
          return;
        }
        unverified = `Esta partida no cuenta en la nube: ${messageOf(error)}`;
        overlay.showToast(unverified, performance.now());
        beginRun(species, null);
      })
      .finally(() => {
        startingRun = false;
      });
  };
  const beginRun = (
    species: string,
    verified: { readonly run: Run; readonly config: GameConfig } | null,
  ): void => {
    starter = species;
    // 4G-J: on a phone layout, full screen (no address bar: the whole height is the field). The tap
    // that chose the Pokémon is still a fresh gesture; a browser that refuses it just stays as it is.
    if (layout !== null && navigator.webdriver !== true && document.fullscreenElement === null) {
      void document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
    }
    recording = [];
    if (verified === null) {
      ticket = null;
      // "aplicarMejoras" (ADR-025): the profile only changes the config the run is created with.
      run = createRun(applyUpgrades(config, profileNow(), starter), newSeed(), starter);
    } else {
      // The server's setup, through the same function its replay uses (sprint 6A).
      run = verified.run;
      config = verified.config;
    }
    seenThisRun.clear();
    writeSnapshot(run, prev, speciesCodes, config);
    writeSnapshot(run, curr, speciesCodes, config);
    stepper.reset();
    pending.length = 0;
    hideMenus();
    // 4X: the run is on screen again.
    setMenuBackdrop(false);
    creditsScreen.hide();
    resultsScreen.hide();
    banner.hide();
    moment.hide();
    bossMoment.hide();
    cartel.hide();
    pause.reset();
    hitStop.reset();
    signatureAnnounced = false;
    chargeHinted = false;
    lineAlarm.reset();
    victoryAt = 0;
    namer.reset();
    signatureWasReady = false;
    readyAnnounced = false;
    sheet.hide();
    catchHold = null;
    lastCatch = null;
    catchView.update(null, performance.now());
    screen = 'playing';
    // The first seconds of a touch scheme say what the thumb does (4G-G).
    const tip = schemeTip(scheme);
    // 4X (the cousin's notes): the first run says that the whole team fires and how to throw the
    // Ultimate, once.
    if (markTip(store, 'team')) {
      overlay.showToast(
        `Todo tu equipo ataca a la vez: cada Pokémon lanza sus bolas. Ultimate: ${coarsePointer ? 'botón ULTI' : `${keyLabel(ultimateKey)} o clic derecho`}`,
        performance.now(),
      );
    } else if (tip !== null) {
      overlay.showToast(tip, performance.now());
    }
  };
  const showMenu = (): void => {
    screen = 'menu';
    resultsScreen.hide();
    banner.hide();
    creditsScreen.hide();
    settingsScreen.hide();
    hideMenus();
    const p = profileNow();
    // 4G-J: your Pokémon walk under the menu (the last ones you got first); the starters before that.
    const walkers = Object.keys(p.owned).length > 0 ? Object.keys(p.owned).reverse() : firstChoices;
    startScreen.show(
      GAME_TITLE,
      best,
      disclaimerShort(GAME_TITLE),
      {
        onPlay: showStarters,
        onCollection: showCollection,
        onGacha: () => showGacha(),
        onSettings: showSettings,
        onCredits: showCredits,
        legal: LEGAL,
        // Sprint 6A: only with a server.
        ...(online.enabled
          ? { onAccount: showAccount, accountHint: accountHint(), onChallenges: showChallenges }
          : {}),
      },
      onlineFooter(),
      {
        coins: p.coins,
        owned: catalog.filter((e) => p.owned[e.species] !== undefined).length,
        total: catalog.length,
        runs: p.stats.runs,
        wins: p.stats.wins,
        parade: walkers.flatMap((id) => {
          const url = art.spriteUrl(id);
          return url === undefined ? [] : [url];
        }),
      },
    );
  };
  /**
   * Sprint 6A: an action the server decides (a draw, a level). One at a time (a second click while
   * the first is on its way does nothing); a refusal or a lost connection is said in a toast.
   */
  let cloudBusy = false;
  function cloudAction<T>(ask: () => Promise<T>, done: (result: T) => void): void {
    if (cloudBusy) return;
    cloudBusy = true;
    void ask()
      .then(done)
      .catch((error: unknown) => overlay.showToast(messageOf(error), performance.now()))
      .finally(() => {
        cloudBusy = false;
      });
  }
  /** Sprint 6A: what the menu says of the session. */
  function accountHint(): string {
    const state = online.state;
    if (state.kind === 'cloud') return `En la nube como ${state.player.nickname}`;
    if (state.kind === 'unregistered') return 'Termina de crear tu cuenta';
    if (state.kind === 'offline') return 'Sin conexión: juegas como invitado';
    return 'Invitado · inicia sesión para guardar en la nube';
  }
  function onlineFooter(): string {
    const state = online.state;
    if (state.kind === 'cloud') return `☁ ${state.player.nickname}`;
    if (state.kind === 'offline') return 'Sin conexión con el servidor: juegas como invitado.';
    if (state.kind === 'unregistered') return 'Termina de crear tu cuenta en «Cuenta».';
    return '';
  }
  /** Sprint 6A: the daily and weekly challenges and their ranking. */
  function showChallenges(): void {
    screen = 'challenges';
    hideMenus();
    challengeBoard.open();
  }
  /** Sprint 6A: the account (logging in, the cloud save, exporting and deleting). */
  function showAccount(): void {
    screen = 'account';
    hideMenus();
    account.show();
  }
  /** Jugar: the Pokémon to start with (4G-I: on its own screen). */
  function showStarters(): void {
    screen = 'starters';
    hideMenus();
    const first = !profileNow().firstStarterChosen;
    starters = starterOptions(starterChoices(profileNow(), firstChoices));
    starterScreen.show(
      first ? 'Tu primer Pokémon' : 'Elige con quién juegas',
      starters,
      (index) => input.requestPick(index),
      showMenu,
      // The first time (4G-J): the professor's tutorial, then one starter of each region.
      first ? FIRST_TIME_PAGES : [],
      first
        ? 'Los cuatro son tuyos. Elige con quién empiezas.'
        : `Tu colección: ${starters.length} Pokémon. Para siempre, solo con el Gacha.`,
    );
  }
  /** A run starts: the first time, the chosen starter joins the collection (4G-I, 4G-J). */
  const pickStarter = (id: string): void => {
    // Sprint 6A: while the server prepares the chosen run, another pick (a key, a tap) is ignored.
    if (startingRun) return;
    const p = profileNow();
    if (!canStartWith(p, firstChoices, id)) return;
    if (online.cloudProfile !== null) {
      // Sprint 6A: the tutorial flag lives in the cloud profile too (the answer can come later).
      if (!p.firstStarterChosen) {
        void online
          .need()
          .tutorialSeen()
          .then((r) => online.setProfile(r.profile))
          .catch(() => {});
      }
    } else {
      setProfile(chooseFirstStarter(p, firstChoices, id));
    }
    // The starter screen is always a free run (R on the results repeats whatever was played).
    startRun(id, 'free');
  };
  /** The collection (4G-I): the Pokédex of the pool, and candies for permanent levels. */
  function showCollection(selected: string | null = null): void {
    screen = 'collection';
    hideMenus();
    const entries = dex(profileNow(), dexPool, gameConfig);
    // 4W, block 4: the first visit says what the collection is for, once.
    const notice = markTip(store, 'collection') ? FIRST_COLLECTION_TIP : null;
    collectionScreen.show(
      // 4G-J: in Pokédex order, with the number, region, types, rarity and last form of the catalogue.
      entries
        .map((entry) => {
          const known = catalogOf.get(entry.species);
          const region = REGIONS.find((r) => r.gen === known?.gen)?.name;
          return {
            ...entry,
            type: config.species[entry.species]?.type,
            stats: config.species[entry.species]?.baseStats,
            ...(known === undefined
              ? {}
              : {
                  dex: known.dex,
                  gen: known.gen,
                  types: known.types,
                  stars: known.stars,
                  final: known.final,
                }),
            ...(region === undefined ? {} : { region }),
            // 4W, block 4: what its permanent level gives, only for the one whose sheet is open.
            ...(entry.state === 'owned' && entry.species === selected
              ? {
                  ladder: permanentLadder(gameConfig, entry.species),
                  goal: nextGoal(gameConfig, entry.species, entry.level, entry.candies),
                  how: candyHowLine(candyRules, entry.species),
                }
              : {}),
          };
        })
        .sort((a, b) => (a.dex ?? 0) - (b.dex ?? 0)),
      dexCounts(entries),
      selected,
      (species) => showCollection(species),
      (species) => {
        // Sprint 6A: with a cloud account the server raises it (it holds the candies).
        if (online.cloudProfile !== null) {
          cloudAction(
            () => online.need().levelUp(species),
            (r) => {
              online.setProfile(r.profile);
              sound.play('evolve', performance.now());
              if (screen === 'collection') showCollection(species);
            },
          );
          return;
        }
        const next = levelUp(profileState.profile, species);
        if (next !== profileState.profile) {
          setProfile(next);
          sound.play('evolve', performance.now());
        }
        showCollection(species);
      },
      showMenu,
      candyHelp,
      notice,
    );
  }
  /** How candies are earned (4G-J): the same numbers the meta pays. */
  const candyRules = {
    perRun: CANDIES_PER_RUN,
    perBoss: CANDIES_PER_BOSS,
    repeat: GACHA_RULES.repeatCandies,
    caught: CAUGHT_CANDIES,
  };
  const candyHelp = candyLines(candyRules);
  /** A Pokémon of the catalogue as the gacha screen shows it. */
  const featuredView = (entry: CatalogEntry) => ({
    species: entry.species,
    final: entry.final,
    types: entry.types,
    stars: entry.stars,
    owned: profileNow().owned[entry.species] !== undefined,
  });
  const featuredOf = (ids: readonly string[]) =>
    ids.flatMap((id) => {
      const entry = catalogOf.get(id);
      return entry === undefined ? [] : [featuredView(entry)];
    });
  /**
   * The gacha (4G-J, ADR-057): the banners of the day, the pity of the profile, x1 and x10. Every
   * draw is the meta's, on the profile's own stream, and is saved at once.
   */
  function showGacha(): void {
    screen = 'gacha';
    hideMenus();
    const p = profileNow();
    const day = today();
    const banners = activeBanners(catalog, bannerInput, day);
    const legend = legendBanner(catalog, bannerInput, day);
    // 4X: the countdown runs to 00:00 UTC of the first day of the next week.
    const endsAtMs = weekEndsDay(bannerInput, day) * 86_400_000;
    const total = banners.length + (legend === null ? 0 : 1);
    gachaSelected = Math.min(gachaSelected, total - 1);
    const typeOfLine = (id: string | undefined): GameType | undefined =>
      id === undefined ? undefined : catalogOf.get(id)?.types[0];
    const views: GachaBannerView[] = banners.map((b) => {
      const face = b.featured5[0] ?? b.featured4[0];
      const type = typeOfLine(face);
      return {
        key: b.key,
        kind: b.kind,
        name: b.name,
        theme:
          b.kind === 'pseudo'
            ? 'Un pseudolegendario distinto cada semana'
            : b.kind === 'starter'
              ? 'Un inicial de otra región cada semana'
              : b.kind === 'showcase'
                ? 'Dos Pokémon ★4 con estilo cada semana'
                : 'Todo el catálogo, siempre',
        ...(type === undefined ? {} : { type }),
        endsInDays: b.endsInDays,
        endsAtMs: b.endsInDays === null ? null : endsAtMs,
        // 4X: what the rate-up promises, with the numbers of the rules.
        rateLine:
          b.kind === 'pseudo' || b.kind === 'starter'
            ? `Cada ★5: ${percentBp(GACHA_RULES.featuredShare)} de que sea ${pokemonName(catalogOf.get(b.featured5[0] ?? '')?.final ?? '')}; si no, el siguiente ★5 lo es seguro`
            : b.kind === 'showcase'
              ? `Cada ★4: ${percentBp(GACHA_RULES.showcase4Share)} de que sea uno de los dos destacados`
              : 'Todo el catálogo · tu pity se comparte con todos los banners',
        featured5: featuredOf(b.featured5),
        featured4: featuredOf(b.featured4),
        // The standard banner shows three ★5 of the catalogue, a different trio every day; the
        // showcase one its two featured ★4.
        showcase:
          b.kind === 'showcase'
            ? featuredOf(b.featured4)
            : b.featured5.length > 0
              ? []
              : featuredOf(
                  [0, 1, 2].map(
                    (k) => b.pool[5][(day * 3 + k) % Math.max(1, b.pool[5].length)] ?? '',
                  ),
                ),
        pity: pityView(p, b, GACHA_RULES),
      };
    });
    // The legendary banner shows its own counters (keys); the coin pity goes along unused.
    const coinPity = views[0]?.pity;
    if (legend !== null && coinPity !== undefined) {
      const lv = legendView(p, GACHA_RULES);
      views.push({
        key: legend.key,
        kind: 'legend',
        name: legend.name,
        theme: 'Solo con llaves: derrota al legendario final para conseguirlas',
        ...(typeOfLine(legend.featured) === undefined
          ? {}
          : { type: typeOfLine(legend.featured) as GameType }),
        endsInDays: legend.endsInDays,
        endsAtMs,
        rateLine: `Cada llave: ${percentBp(lv.nextChance)} de ${pokemonName(legend.featured)} · seguro en ${lv.toLegend} ${lv.toLegend === 1 ? 'llave' : 'llaves'} · si no, un ★5 o un ★4`,
        featured5: featuredOf([legend.featured]),
        featured4: [],
        showcase: [],
        pity: coinPity,
        legend: { ...lv, hardAt: GACHA_RULES.legend.hardAt },
      });
    }
    gachaScreen.show(
      {
        coins: p.coins,
        cost: GACHA_RULES.cost,
        multi: GACHA_RULES.multi,
        banners: views,
        selected: gachaSelected,
        rules: GACHA_RULES,
        rates,
        repeatCandies: GACHA_RULES.repeatCandies,
        history: p.gacha.history,
        owned: catalog.filter((e) => p.owned[e.species] !== undefined).length,
        total: catalog.length,
      },
      {
        onSelect: (index) => {
          gachaSelected = index;
          showGacha();
        },
        onDraw: (count) => {
          // 4W, block 6: no sound here (it told the best rarity before the sphere did); the reveal
          // plays its own, each at its moment. The banner behind updates first (coins, pity); the
          // reveal goes over it.
          const reveal = (
            pulls: readonly {
              species: string;
              stars: 3 | 4 | 5 | 6;
              isNew: boolean;
              candies: number;
              featured: boolean;
            }[],
          ): void => {
            showGacha();
            gachaScreen.showReveal(
              pulls.map((pull) => ({
                species: pull.species,
                final: catalogOf.get(pull.species)?.final ?? pull.species,
                type: config.species[pull.species]?.type,
                types: catalogOf.get(pull.species)?.types ?? [],
                dex: catalogOf.get(pull.species)?.dex ?? 0,
                stars: pull.stars,
                isNew: pull.isNew,
                candies: pull.candies,
                featured: pull.featured,
              })),
              showGacha,
            );
          };
          // 4X: the last tab is the legendary banner: one key, one draw.
          const legendTab = legend !== null && gachaSelected === banners.length;
          const banner = banners[gachaSelected];
          // Sprint 6A: with a cloud account the server draws (its seed is secret, its day rules).
          if (online.cloudProfile !== null) {
            if (legendTab) {
              cloudAction(
                () => online.need().drawLegend(),
                (r) => {
                  online.setProfile(r.profile);
                  if (screen === 'gacha') reveal([{ ...r.pull, featured: r.pull.legendary }]);
                },
              );
            } else if (banner !== undefined) {
              cloudAction(
                () => online.need().draw(banner.key, count),
                (r) => {
                  online.setProfile(r.profile);
                  if (screen === 'gacha') reveal(r.pulls);
                },
              );
            }
            return;
          }
          if (legend !== null && legendTab) {
            const opened = drawLegend(profileState.profile, legend, GACHA_RULES);
            if (!opened.ok) return;
            setProfile(opened.profile);
            reveal([{ ...opened.pull, featured: opened.pull.legendary }]);
            return;
          }
          if (banner === undefined) return;
          const result = drawGacha(profileState.profile, banner, GACHA_RULES, count);
          if (!result.ok) return;
          setProfile(result.profile);
          reveal(result.pulls);
        },
        onBack: showMenu,
      },
    );
  }
  function showSettings(): void {
    screen = 'settings';
    hideMenus();
    settingsScreen.show(
      autoAim,
      (auto) => {
        autoAim = auto;
        saveAutoAim(store, auto);
      },
      showMenu,
      volumes,
      (next) => {
        volumes = next;
        sound.masterVolume = next.master;
        sound.effectsVolume = next.effects;
        music.masterVolume = next.master;
        music.musicVolume = next.music;
        saveVolumes(store, next);
      },
      scheme,
      (next) => {
        scheme = next;
        saveScheme(store, next);
      },
      {
        onExport: () => downloadProfile(profileState.profile),
        onImport: () =>
          pickProfileFile(
            knownSpecies,
            freshSeed(),
            (result) => {
              if ('error' in result) {
                saveStatus = result.error;
              } else {
                profileState = { profile: result.profile, writable: true };
                saveProfile(store, profileState);
                saveStatus = `Guardado importado: ${Object.keys(result.profile.owned).length} Pokémon, ${result.profile.coins} monedas.`;
              }
              showSettings();
            },
            firstChoices,
          ),
        status: profileState.writable
          ? saveStatus
          : 'Tu guardado es de una versión más nueva del juego: no se modifica.',
      },
      // 4G-J: only on a phone (or with ?layout=). B changes the field, so the page starts again.
      layout === null
        ? null
        : {
            current: layout,
            forced: isPhoneLayout(params.get('layout')),
            onChange: (next: PhoneLayout) => {
              saveLayout(store, next);
              if (next !== layout && !isPhoneLayout(params.get('layout'))) window.location.reload();
              else showSettings();
            },
          },
      // 4X: the key of the Ultimate.
      {
        keys: ULTIMATE_KEYS.map(keyLabel),
        current: keyLabel(ultimateKey),
        onChange: (label) => {
          const code = `Key${label}`;
          if (!isUltimateKey(code)) return;
          ultimateKey = code;
          input.ultimateKey = code;
          saveUltimateKey(store, code);
          teamBar.setUltimateKey(ultimateLabel());
        },
      },
    );
  }
  function showCredits(): void {
    screen = 'credits';
    hideMenus();
    creditsScreen.show(GAME_TITLE, creditLines(GAME_TITLE), showMenu);
  }
  const finishRun = (): void => {
    const summary = summarizeRun(run, config);
    const saved = saveIfBest(store, summary);
    best = saved.best;
    // The Pokédex sees every species met in the run (4G-I).
    const met = [...seenThisRun].map((code) => speciesIds[code] ?? '').filter(knownSpecies);
    // What the run leaves for good (4X): coins, the starter's candies, key fragments and the marks of
    // the captured bosses. Nothing of the run joins the collection (only the gacha does that).
    // Sprint 6A: with a cloud account the server pays it once it has replayed the run; what is shown
    // now is what it will pay (the same function on the same profile). A run that does not count
    // online (no server at its start, ?debug) pays nothing.
    const cloud = online.cloudProfile !== null;
    const counts = !cloud || ticket !== null;
    const rewards = counts
      ? rewardsFor(profileNow(), summary, starter)
      : { coins: 0, starterCandies: 0, fragments: 0, caught: [] };
    const earned = rewards.coins;
    const candies = rewards.starterCandies;
    const coinsBefore = profileNow().coins;
    const fragmentsBefore = profileNow().legend.fragments;
    if (!cloud) setProfile(recordRun(addSeen(profileState.profile, met), summary, starter));
    const verifyLine = document.createElement('div');
    verifyLine.dataset.verify = cloud ? (ticket === null ? 'unverified' : 'pending') : 'guest';
    verifyLine.style.cssText = 'max-width:440px;font-size:13px;font-weight:700;min-height:16px;';
    if (cloud && ticket === null) verifyLine.textContent = unverified;
    if (cloud && ticket !== null) {
      const sent = ticket;
      ticket = null;
      verifyLine.textContent = 'Verificando la partida en el servidor…';
      const commands = encodeRecording(recording);
      void online
        .need()
        .finishRun({
          runId: sent.runId,
          commands,
          claimed: {
            ticks: recording.length,
            hash: hashRun(run),
            score: summary.score,
            result: summary.result,
          },
          seen: met,
        })
        .then((r) => {
          online.setProfile(r.profile);
          verifyLine.dataset.verify = 'verified';
          verifyLine.style.color = '#9be29b';
          verifyLine.textContent =
            r.ranking === null
              ? `✓ Partida verificada: ${r.rewards.coins} monedas a tu cuenta (tienes ${r.profile.coins}).`
              : `✓ Verificada · ${r.ranking.improved ? '¡nuevo récord!' : `tu mejor: ${r.ranking.best}`} · puesto ${r.ranking.rank} en el reto`;
        })
        .catch((error: unknown) => {
          verifyLine.dataset.verify = 'rejected';
          verifyLine.style.color = '#ff9a8a';
          verifyLine.textContent = `✗ ${messageOf(error)}`;
        });
    }
    screen = 'results';
    const candyText = earnedCandiesLine(starter, candies);
    // 4W, block 4: the first candies ever come with a word on what they are for, once.
    const candyTip = candies > 0 && markTip(store, 'candies') ? firstCandiesTip(starter) : null;
    const tipLine = (): HTMLElement[] => {
      if (candyTip === null) return [];
      const tip = document.createElement('div');
      tip.dataset.firstTip = 'candies';
      tip.style.cssText =
        'max-width:420px;font-size:13px;font-weight:700;padding:8px 12px;color:#14172b;' +
        'background:#ffd75a;box-shadow:0 0 0 3px #14172b;';
      tip.textContent = `💡 ${candyTip}`;
      return [tip];
    };
    const show = (extra: HTMLElement[]): void =>
      resultsScreen.show(
        summary,
        saved.best,
        saved.isNewBest,
        () => input.requestRestart(),
        () => input.requestMenu(),
        `+${earned} monedas (tienes ${cloud ? coinsBefore + earned : profileState.profile.coins})${candyText === '' ? '' : ` · ${candyText}`}`,
        [verifyLine, ...tipLine(), ...extra],
      );
    show([
      rewardsPanel(
        {
          fragments: rewards.fragments,
          fragmentsNow: cloud
            ? fragmentsBefore + rewards.fragments
            : profileState.profile.legend.fragments,
          perKey: GACHA_RULES.legend.keyFragments,
          caught: rewards.caught,
        },
        art,
        (id) => config.species[id]?.type,
      ),
    ]);
  };

  /** Arena point to host pixels, for the DOM effects that start on the field. */
  const toScreen = (x: number, y: number): { x: number; y: number } => {
    const view = renderer.view;
    return { x: view.offsetX + x * view.scale, y: view.offsetY + y * view.scale };
  };
  /** Place in the team of the Pokémon that fires a ball (the last place if it is gone). */
  const memberOfBall = (ballId: number): number =>
    run.loadout.find((ball) => ball.id === ballId)?.owner ?? Math.max(0, run.team.length - 1);
  /** What the replace screen shows for a pending capture: real stats and the guard of each choice. */
  const replaceView = (pending: { species: string; stage: number }): ReplaceView => ({
    guard: teamGuard(config, run.team),
    capture: {
      form: captureForm(config, pending.species, pending.stage),
      type: config.species[pending.species]?.type,
      level: captureLevel(config, pending.stage, pending.species),
      stats: statsOf(config, pending.species, captureLevel(config, pending.stage, pending.species)),
    },
    team: run.team.map((member, slot) => ({
      form: formOfMember(config, member),
      type: member.type,
      level: member.level,
      damageUps: member.damageUps,
      cadenceUps: member.cadenceUps,
      stats: statsOfMember(config, member),
      guardIfReplaced: guardAfterReplace(config, run.team, slot, pending),
      starter: member.starter,
    })),
  });
  /** 4X: the wild Pokémon of a join encounter, as the screen shows them. */
  const joinViewOf = (): JoinView => ({
    options: run.offers.flatMap((card) => {
      if (card.kind !== 'join') return [];
      const form = captureForm(config, card.species, card.stage);
      const def = config.species[form] ?? config.species[card.species];
      return [
        {
          form,
          level: captureLevel(config, card.stage, card.species),
          types: def === undefined ? [] : typesOfSpecies(def),
          rare: config.capture.join?.rare.includes(card.species) === true,
        },
      ];
    }),
    teamFull: teamIsFull(run, config),
    biome:
      config.themes?.[run.waveThemes[Math.min(run.wave.index, run.waveThemes.length - 1)] ?? '']
        ?.name ?? '',
  });
  /** 4X: the weakened boss, its ring and its chance, in host pixels, while the capture waits. */
  const catchViewOf = (): CatchViewState | null => {
    const state = run.catch;
    const rules = config.capture.boss;
    if (state === null || rules === undefined) return null;
    const at = toScreen(state.x, state.y);
    const scale = renderer.view.scale;
    return {
      form: state.form,
      type: config.species[state.form]?.type,
      spriteUrl: art.spriteUrl(state.form),
      x: at.x,
      y: at.y,
      radius: state.radius * scale,
      ring: catchRing(rules, state) * scale,
      chance: catchChance(rules, state),
      left: Math.max(0, 1 - state.ticks / Math.max(1, rules.windowTicks)),
      how:
        scheme === 'classic'
          ? 'Haz clic dentro del anillo (o Espacio donde apuntas). Cuanto más pequeño, más fácil.'
          : 'Toca dentro del anillo. Cuanto más pequeño, más fácil.',
    };
  };
  let lastCatch: CatchViewState | null = null;
  /** 4X: "¡X se une a tu equipo!", after `delayMs` (a captured boss: once the throw has played). */
  const showJoinMoment = (form: string, fromBoss: boolean, delayMs: number): void => {
    const play = (): void => {
      bossMoment.show(
        {
          style: 'join',
          kicker: fromBoss ? '¡CAPTURADO!' : '¡NUEVO COMPAÑERO!',
          title: `¡${pokemonName(form)} se une a tu equipo!`,
          type: config.species[form]?.type,
          spriteUrl: art.spriteUrl(form),
        },
        JOIN_MS,
      );
      sound.play('capture', performance.now());
    };
    if (delayMs <= 0) play();
    else window.setTimeout(play, delayMs);
  };
  /** The sheet of one Pokémon of the team: its real stats and its move (ADR-038, ADR-039). */
  const openSheet = (index: number): void => {
    const member = run.team[index];
    if (member === undefined) return;
    const stats = statsOfMember(config, member);
    const formSpecies = config.species[stats.form];
    sheet.show(
      {
        form: stats.form,
        type: member.type,
        types: formSpecies === undefined ? [member.type] : typesOfSpecies(formSpecies),
        attackType: attackTypeOf(config, member.species, stats.stage, member.type, member.branch),
        level: member.level,
        stage: stats.stage,
        stats,
        damageUps: member.damageUps,
        cadenceUps: member.cadenceUps,
        move: moveIdOf(config, member.species, stats.stage, member.branch),
        charge: member.charge,
        chargeNeed: chargeNeed(config, stats.stage),
        signature:
          member.starter && starterSignatureOf(config, member.species, stats.stage) !== null,
      },
      art,
      () => {},
    );
  };
  teamBar.setOnInspect(openSheet);
  // A tap on a portrait throws the signature if it is ready; otherwise it opens the sheet (4F-D).
  teamBar.setOnTap((index) => {
    if (signatureReady(run, config, index)) input.requestPick(index);
    else openSheet(index);
  });
  /** The full-screen moment a boss event brings, with how long the game stops for it. */
  const bossMomentOf = (event: GameEvent): { view: BossMomentView; ms: number } | null => {
    const name = (species: string): string => pokemonName(species);
    const typeOf = (species: string): GameType | undefined => config.species[species]?.type;
    if (event.type === 'bossSpawn') {
      // The final boss is an event of its own: dark screen, silhouette, shaking, a huge name (4G-E).
      return {
        ms: event.final ? BOSS_FINAL_MS : BOSS_ENTRY_MS,
        view: {
          style: event.final ? 'final' : 'entry',
          kicker: event.final
            ? '¡POKÉMON LEGENDARIO!'
            : bossLabel(event.number, event.interludes, event.final).toUpperCase(),
          title: event.final ? name(event.species).toUpperCase() : name(event.species),
          type: typeOf(event.species),
          spriteUrl: art.spriteUrl(event.species),
        },
      };
    }
    // Only two pauses per boss (10th playtest): a big one on entry and a shorter one on defeat. The
    // change of phase never stops the game.
    // The final boss has no card (4G-H): its death plays on the field, and then the summary comes.
    if (event.type === 'bossDefeated' && run.phase !== 'won') {
      return {
        ms: BOSS_DEFEAT_MS,
        view: {
          style: 'defeat',
          // 4X: a boss between waves is only weakened: its capture comes next.
          kicker: run.phase === 'catch' ? '¡JEFE DEBILITADO!' : '¡JEFE DERROTADO!',
          title: name(event.species),
          ...(run.phase === 'catch' ? { note: '¡Prepárate para capturarlo!' } : {}),
          type: typeOf(event.species),
          spriteUrl: art.spriteUrl(event.species),
        },
      };
    }
    return null;
  };
  /** The DOM feedback of the events of this frame: captures fly to the team bar, evolutions show. */
  const showEventFeedback = (events: readonly GameEvent[], now: number): void => {
    for (const event of events) {
      if (event.type === 'waveStart') {
        // The sign of the wave (ADR-050): its own element, one at a time, never a toast.
        const current = waveAdvice(run, config);
        cartel.push(waveCartel(current, config.themes?.[event.theme]?.name ?? ''), now);
      } else if (event.type === 'bossSpawn') {
        const type = config.species[event.species]?.type;
        const types = type === undefined ? [] : [type];
        // The cry (PokeAPI/cries) when the boss lands / lights up; louder for the final one.
        const cryAt = (event.final ? BOSS_FINAL_MS : BOSS_ENTRY_MS) * (event.final ? 0.6 : 0.55);
        // The cry's own volume (Ajustes) and the master one scale a base that is lower for a
        // normal boss than for the final (13th playtest: "demasiado alto").
        window.setTimeout(
          () =>
            playCry(
              event.species,
              (event.final ? 0.6 : 0.4) * volumes.cries * volumes.master,
              sound.muted,
            ),
          cryAt,
        );
        // The final boss has its own entrance (dark screen, name); no cartel over it.
        if (!event.final) {
          cartel.push(
            bossCartel(
              bossLabel(event.number, event.interludes, event.final),
              event.species,
              types,
              typeAdvice(config, types).effective,
            ),
            now,
            true,
          );
        }
      } else if (event.type === 'launch') {
        // 4X: the portrait of each Pokémon flashes as its ball leaves: they all fire at once.
        const member = memberOfBall(event.ballId);
        const type = run.team[member]?.type;
        if (type !== undefined) teamBar.launchFlash(member, TYPE_COLORS[type], now);
      } else if (event.type === 'hit') {
        // The portrait of the Pokémon whose ball hit blinks (4G-H): who is doing what, at a glance.
        teamBar.hitBlink(memberOfBall(event.ballId), now);
      } else if (event.type === 'bossTelegraph') {
        // The first time each attack appears in a run, its name and how to dodge it (4G-F).
        const text = namer.first(attackKey(event.kind, event.fromEnemy, event.shotType));
        if (text !== null) overlay.showToast(text, now);
      } else if (event.type === 'bossBarrier' && event.up) {
        const text = namer.first('barrier');
        if (text !== null) overlay.showToast(text, now);
      } else if (event.type === 'legendMove') {
        // The legendary move (4G-I): its name over the whole screen while it is announced.
        const type = config.species[event.species]?.type ?? 'normal';
        overlay.showLegendMove(
          pokemonName(event.species),
          event.name,
          TYPE_COLORS[type],
          now,
          (event.ticks * 1000) / 60,
        );
        sound.play('legend', now);
      } else if (event.type === 'bossTimeSlow') {
        const text = namer.first('timeSlow');
        if (text !== null) overlay.showToast(text, now);
      } else if (event.type === 'bossCore' && event.open && !chargeHinted) {
        // The first time in a run: say what the glow means (12th playtest: "no se entiende"). Since
        // 4G-H it is only a warning: the strong attack comes next.
        chargeHinted = true;
        overlay.showToast('Brilla: está cargando su ataque fuerte. Prepárate para esquivar', now);
      } else if (event.type === 'capture') {
        const from = toScreen(event.x, config.player.y);
        teamBar.flyCapture(
          memberOfBall(event.ballId),
          event.form,
          art.spriteUrl(event.form),
          from.x,
          from.y,
        );
        // 4X: every Pokémon that joins has its moment; a captured boss once its throw has played.
        if (event.source === 'join' || event.source === 'boss') {
          showJoinMoment(
            event.form,
            event.source === 'boss',
            event.source === 'boss' ? THROW_MS : 0,
          );
        }
      } else if (event.type === 'replaced') {
        showJoinMoment(event.form, false, 0);
      } else if (event.type === 'catchOpen') {
        sound.play('ready', now);
      } else if (event.type === 'catchThrow') {
        // The sphere flies from the launcher to where it was thrown, shakes and decides (4X).
        const from = toScreen(run.player.x, config.player.y);
        const to = toScreen(event.x, event.y);
        catchView.playThrow(from, to, event.hit, event.caught, config.species[event.form]?.type);
        if (lastCatch !== null) catchHold = { view: lastCatch, until: now + THROW_MS };
        sound.play('gachaDrop', now);
        if (event.hit) {
          for (let k = 0; k < 3; k++) {
            window.setTimeout(
              () => sound.play('collect', performance.now()),
              THROW_MS * (0.35 + k * 0.17),
            );
          }
        }
      } else if (event.type === 'train') {
        teamBar.pulse(event.member);
      } else if (event.type === 'stage') {
        // An evolution, an awakening or the maximum power (ADR-037): the game stops for about a
        // second (the pause starts in the tick loop) and the silhouette, the flash and the big name
        // fill the screen (4F-E). Several at once merge into one.
        teamBar.pulse(event.member);
        if (isRealEvolution(event.kind, event.from, event.to)) {
          moment.show(
            {
              kind: event.kind,
              stage: event.stage,
              type: config.species[event.species]?.type,
              from: event.from,
              to: event.to,
              fromUrl: art.spriteUrl(event.from),
              toUrl: art.spriteUrl(event.to),
            },
            pauseMs(event.stage),
          );
        } else {
          // No evolution (the form does not change): a notice, no animation and no pause (11th playtest).
          banner.show(
            [
              spriteTile(
                art.spriteUrl(event.to),
                event.to,
                config.species[event.species]?.type,
                64,
              ),
            ],
            strongerText(event.to),
            STEP_COLOR,
          );
        }
      } else if (event.type === 'move') {
        if (event.manual && !signatureAnnounced) {
          // The first time the signature goes off in a run: a big notice (4F-D).
          signatureAnnounced = true;
          const caster = run.team[event.member];
          const form = caster === undefined ? event.species : formOfMember(config, caster);
          banner.show(
            [spriteTile(art.spriteUrl(form), form, event.element, 72)],
            `¡ULTIMATE! ${moveName(event.move)}`,
            STEP_COLOR,
          );
        }
        const at = toScreen(event.x, event.y);
        labelPolicy.offer(
          event.member,
          event.move,
          labelPriority(event.starter, event.tier),
          at.x,
          at.y,
          now,
        );
      } else if (event.type === 'hybrid') {
        teamBar.pulse(memberOfBall(event.ballId));
        banner.show(
          [
            spriteTile(
              art.spriteUrl(event.species),
              event.species,
              config.species[event.species]?.type,
              60,
            ),
            arrow('+'),
            spriteTile(
              art.spriteUrl(event.withSpecies),
              event.withSpecies,
              config.species[event.withSpecies]?.type,
              60,
            ),
          ],
          describeEvent(event) ?? '',
          '#c792ea',
        );
      }
    }
  };

  if (!skipTitle) showMenu();

  const frame = (now: number): void => {
    const elapsed = now - last;
    last = now;

    if (screen === 'starters') {
      const index = input.takePick();
      const id = index === null ? undefined : starters[index]?.id;
      if (id !== undefined && config.species[id] !== undefined) pickStarter(id);
      if (input.menuRequested) showMenu();
      input.restartRequested = false;
      input.menuRequested = false;
    } else if (screen === 'menu') {
      // Enter (or R) plays: the starter screen.
      input.takePick();
      if (input.restartRequested) showStarters();
      input.restartRequested = false;
      input.menuRequested = false;
    } else if (isMenuScreen(screen)) {
      input.takePick();
      if (input.menuRequested) showMenu();
      input.restartRequested = false;
      input.menuRequested = false;
    } else if (screen === 'results') {
      input.takePick();
      if (input.restartRequested) startRun(starter);
      else if (input.menuRequested) showMenu();
      input.restartRequested = false;
      input.menuRequested = false;
    } else {
      input.restartRequested = false;
      input.menuRequested = false;
    }

    // The two thumbs in landscape (4G-H): the side panels take the HUD, the team and the messages;
    // held upright, the phone is asked to turn and the game waits.
    const field = renderer.view;
    renderer.setReticle(scheme === 'twin');
    const touchFrame = touchLayout.update({
      twin: scheme === 'twin',
      playing: screen === 'playing',
      screenW: host.clientWidth,
      screenH: host.clientHeight,
      fieldX: field.offsetX,
      fieldW: config.arena.width * field.scale,
      ultimateReady: screen === 'playing' && firstReadySignature(run, config) !== null,
    });
    if (touchFrame.panelsChanged) {
      const sides = touchLayout.sides;
      overlay.setSidePanels(sides);
      teamBar.setSidePanels(sides);
      cartel.setSidePanels(sides);
    }

    // The Pokémon sheet pauses the game here, in the app: the run takes no command, so it is the same run.
    // An evolution pauses the game for about a second in the same way (4F-E).
    const steps =
      screen === 'playing' &&
      !sheet.open &&
      !pause.active(now) &&
      !hitStop.active(now) &&
      victoryAt === 0 &&
      !touchFrame.wait
        ? stepper.advance(elapsed)
        : 0;
    let tickMs = 0;
    let snapshotMs = 0;
    let stopped = false; // a stage step pauses the game: no more ticks in this frame
    for (let s = 0; s < steps && !stopped; s++) {
      const raw = bench
        ? benchCommand(run.tickCount)
        : nextCommand(run, input, POINTER_DEAD_ZONE, autoAim, scheme, config);
      // Sprint 6A: a verified run ticks the normalised command (the same run, ADR-061 §4) and
      // records it for the server's replay.
      const cmd = ticket === null ? raw : normalizeCommand(raw);
      if (ticket !== null) recording.push(cmd);
      const t0 = performance.now();
      const output = tick(run, cmd, config);
      const t1 = performance.now();
      for (const event of output.events) {
        pending.push(event);
        if (event.type === 'move') moveCasts += 1;
        const furious = run.enemies.find((e) => e.id === run.boss.id)?.species ?? '';
        const text =
          event.type === 'bossPhase'
            ? `¡${pokemonName(furious)} se ha enfurecido!`
            : describeEvent(event, themeLabel);
        // Stage steps and hybrids have their own banner with the sprites, and waves and bosses have
        // the cartel (ADR-050): no second message, a toast would cover them.
        if (
          text !== null &&
          event.type !== 'stage' &&
          event.type !== 'hybrid' &&
          event.type !== 'waveStart' &&
          event.type !== 'bossSpawn'
        ) {
          overlay.showToast(text, now);
        }
        sound.playEvent(event, now);
        if (!bench && hitStop.request(now, hitStopOf(event))) stopped = true;
        if (event.type === 'stage' && isRealEvolution(event.kind, event.from, event.to)) {
          pause.add(now, pauseMs(event.stage));
          stopped = true;
        }
        // The entry, the phases and the defeat of a boss stop the game for a moment (4G-B, ADR-046).
        const bossPause = bossMomentOf(event);
        if (bossPause !== null) {
          bossMoment.show(bossPause.view, bossPause.ms);
          pause.start(now, bossPause.ms);
          stopped = true;
        }
        // 4X: the throw plays whole (and then the moment of the capture); a Pokémon that joins from
        // an encounter or the replace screen has its moment too. The game waits meanwhile.
        if (event.type === 'catchThrow') {
          pause.start(now, THROW_MS + (event.caught ? JOIN_MS : 0));
          stopped = true;
        } else if (
          (event.type === 'capture' && event.source === 'join') ||
          event.type === 'replaced'
        ) {
          pause.start(now, JOIN_MS);
          stopped = true;
        }
      }
      const swap = prev;
      prev = curr;
      curr = swap;
      writeSnapshot(run, curr, speciesCodes, config);
      for (let e = 0; e < curr.enemyCount; e++) seenThisRun.add(curr.enemySpecies[e] ?? 0);
      const t2 = performance.now();
      tickMs += t1 - t0;
      snapshotMs += t2 - t1;
      if (!bench && run.phase === 'lost') {
        finishRun();
        break;
      }
      // Won: the death of the legendary is played whole first, and the summary comes after it
      // (15th playtest: "ahora sale la victoria encima nada más morir").
      if (!bench && run.phase === 'won') {
        if (victoryAt === 0) victoryAt = now;
        break;
      }
    }
    if (victoryAt > 0 && screen === 'playing' && !renderer.dying && now - victoryAt > 300) {
      victoryAt = 0;
      finishRun();
    }

    cartel.update(now);
    teamBar.update(!bench && screen === 'playing' ? run.team : null);
    if (!bench && screen === 'playing') {
      const index = run.team.findIndex((member) => member.starter);
      const ready = index >= 0 && signatureReady(run, config, index);
      if (ready && !signatureWasReady) {
        sound.play('ready', now);
        if (!readyAnnounced) {
          // The first time in a run: say what it is and how to throw it (4F-D).
          readyAnnounced = true;
          const member = run.team[index];
          const form = member === undefined ? starter : formOfMember(config, member);
          banner.show(
            [spriteTile(art.spriteUrl(form), form, member?.type, 64)],
            `Ultimate lista: ${coarsePointer ? `toca ULTI o a ${pokemonName(form)}` : `pulsa ${keyLabel(ultimateKey)} o clic derecho`}`,
            STEP_COLOR,
          );
        }
      }
      signatureWasReady = ready;
      // 4X: a big cue for as long as the Ultimate waits (the cousin: "no te enteras de cuándo lo
      // tienes"); not over a card, a capture or a moment.
      const starterType = run.team[index]?.type;
      ultimateCue.update(
        ready && run.phase === 'playing' && !pause.active(now) && starterType !== undefined,
        starterType === undefined ? '#ffd75a' : TYPE_COLORS[starterType],
        ultimateHint(coarsePointer, keyLabel(ultimateKey)),
      );
    } else {
      ultimateCue.update(false, '#ffd75a', '');
    }
    replaceScreen.update(
      // 4X: after a captured boss, the replace screen waits for its throw to play.
      screen === 'playing' &&
        run.phase === 'replace' &&
        run.pendingCapture !== null &&
        catchHold === null
        ? replaceView(run.pendingCapture)
        : null,
      art,
      (slot) => input.requestPick(slot),
      () => input.requestPick(RELEASE_PICK),
    );
    // 4X, block 1: the wild Pokémon of a join encounter, and the capture of a weakened boss.
    joinScreen.update(
      screen === 'playing' && isJoinEncounter(run) ? joinViewOf() : null,
      art,
      (index) => input.requestPick(index),
      () => input.requestPick(RELEASE_PICK),
    );
    const liveCatch = screen === 'playing' && run.phase === 'catch' ? catchViewOf() : null;
    if (liveCatch !== null) lastCatch = liveCatch;
    if (catchHold !== null && now >= catchHold.until) catchHold = null;
    catchView.update(liveCatch ?? catchHold?.view ?? null, now);
    showEventFeedback(pending, now);
    moveLabels.update(screen === 'playing' ? labelPolicy.visible(now) : [], toScreen);
    const r0 = performance.now();
    // 4X: under a menu the field is covered (the backdrop): nothing to draw.
    if (!skipRender && !isMenuScreen(screen)) {
      renderer.render(prev, curr, stepper.alpha, pending, elapsed);
    }
    const renderMs = performance.now() - r0;
    pending.length = 0;

    frameCount += 1;
    emaFrame = emaFrame * 0.95 + elapsed * 0.05;
    emaTick = emaTick * 0.95 + tickMs * 0.05;
    emaSnapshot = emaSnapshot * 0.95 + snapshotMs * 0.05;
    emaRender = emaRender * 0.95 + renderMs * 0.05;

    if (metrics && frameCount > BENCH_WARMUP_FRAMES && !metrics.full) {
      metrics.record(elapsed, tickMs, snapshotMs, renderMs, steps, heapBytes());
    }
    if (metrics?.full && !benchDone) {
      benchDone = true;
      window.__benchResult = finishBench(metrics, benchLoad);
    }

    // 4V (block 4): the framed HUD (health in segments, level and experience, the waves as pips).
    overlay.setHudView(
      isMenuScreen(screen)
        ? null
        : hudView({
            hp: curr.playerHp,
            maxHp: curr.playerMaxHp,
            level: curr.playerLevel,
            xp: curr.playerXp,
            xpNext: curr.playerXpNext,
            waveIndex: curr.waveIndex,
            waveCount: config.waves.length,
            boss:
              curr.bossHp > 0
                ? bossLabel(run.boss.next, (config.interludes ?? []).length, run.boss.spawned)
                : null,
            seed: run.seed,
          }),
    );
    overlay.updateToast(now);
    // The music follows what is on screen (4G-I): menu, waves, a boss, the legendary, the end.
    if (!bench) {
      music.play(
        trackFor({
          menu: isMenuScreen(screen),
          bossAlive: curr.bossMaxHp > 0 && curr.bossHp > 0,
          finalBoss: curr.bossFinal,
          result: screen === 'results' ? (run.phase === 'won' ? 'won' : 'lost') : null,
          // 4G-J: the biome of the wave chooses the wave piece; the bosses alternate two pieces.
          biome: GAME_TYPES[curr.biomeMain] ?? null,
          bossIndex: run.boss.next,
        }),
      );
      // 4G-J: the layers come in with the tension of what is on screen.
      music.tension =
        screen !== 'playing'
          ? 0
          : musicTension({
              hpShare: run.player.hp / Math.max(1, run.player.maxHp),
              enemies: run.enemies.length,
              nearLine: run.enemies.some((e) => e.y >= config.arena.defenseLineY - 90),
              fury: curr.bossPhase === 1,
              bossNearLine: curr.bossLineTicks >= 0 && curr.bossLineTicks < 15 * 60,
            });
      music.update();
    }
    if (!bench && curr.bossSqueeze > 0.03) {
      const tide = namer.first('tide');
      if (tide !== null) overlay.showToast(tide, now);
    }
    overlay.setBoss(
      pokemonName(speciesIds[curr.bossSpecies] ?? ''),
      screen === 'playing' ? curr.bossHp : 0,
      curr.bossMaxHp,
      curr.bossCoreOpen > 0,
      curr.bossCoreWarning,
      curr.bossPhase === 1,
      curr.bossFinal,
      curr.bossLineTicks,
    );
    // A boss coming down to the line (4G-I): an alarm and a message at 30, 15 and 5 seconds; the
    // first one of the run says what happens if it gets there.
    if (!bench && screen === 'playing') {
      const alarm = lineAlarm.check(run.boss.id, curr.bossLineTicks);
      if (alarm !== null) {
        overlay.showToast(lineMessage(alarm.seconds, alarm.first), now);
        sound.play('alarm', now);
      }
    }
    overlay.setCards(
      screen === 'playing' && curr.phase === PHASE_LEVELUP && !isJoinEncounter(run)
        ? run.offers
        : null,
      cardContext,
      (index) => input.requestPick(index),
    );
    if (showDebug && frameCount % 15 === 0) {
      overlay.setDebug(
        [
          `${(1000 / emaFrame).toFixed(0)} fps (${emaFrame.toFixed(1)} ms)`,
          `tick ${emaTick.toFixed(3)} ms/frame`,
          `snapshot ${emaSnapshot.toFixed(3)} ms`,
          `render ${emaRender.toFixed(3)} ms`,
          `balls ${run.bodies.length}  enemies ${run.enemies.length}`,
          `seed ${run.seed}  tick ${run.tickCount}`,
          benchDone ? 'bench: done' : bench ? 'bench: measuring…' : '',
        ].join('\n'),
      );
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame((now) => {
    last = now;
    requestAnimationFrame(frame);
  });
}
