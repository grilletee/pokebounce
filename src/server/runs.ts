import type { Command, RunSummary } from '../domain';
import { addSeen, recordRun, rewardsFor } from '../meta';
import {
  CodecError,
  challengeFor,
  configHash,
  dayOf,
  decodeRecording,
  type FinishRunResponse,
  type RunSetup,
  redactProfile,
  replayRun,
  type StartRunResponse,
} from '../online';
import {
  type Context,
  DAY,
  HOUR,
  limit,
  mutateProfile,
  type Route,
  randomId,
  requirePlayer,
} from './context';
import { asRecord, badRequest, HttpError } from './http';
import type { RunRow } from './store';

/**
 * Verified runs (sprint 6A, block 3; ADR-061 §4). A run is a ticket the server opens (it chooses
 * the seed and fixes the setup) and closes when the client sends its commands: the server plays the
 * run again with the same code and only then pays its rewards (and, in a challenge, ranks it). The
 * client's summary is only compared, never believed.
 */

/** The longest recording accepted: an hour of ticks at 60 Hz (nobody plays a run that long). */
export const MAX_TICKS = 216_000;
/** A ticket closes after a day. */
export const TICKET_LIFE = DAY;
/** The real time a run must have taken: 90 % of its ticks at 60 Hz, minus 5 s of slack. */
export const MIN_REAL_TIME = (ticks: number): number => (ticks / 60) * 1000 * 0.9 - 5000;
/** The first runs of each challenge keep their commands, to audit them. */
export const REPLAYS_KEPT = 10;

export function runRoutes(): Record<string, Route> {
  return {
    'POST /runs/start': (ctx, body) => startRun(ctx, body),
    'POST /runs/finish': (ctx, body) => finishRun(ctx, body),
  };
}

const versionMessage =
  'Hay una versión nueva del juego: recarga la página para jugar con ella. Esta partida no puede verificarse.';

export async function startRun(ctx: Context, body: unknown): Promise<StartRunResponse> {
  const player = await requirePlayer(ctx);
  const b = asRecord(body);
  if (b.rulesVersion !== ctx.deps.rulesVersion) {
    throw new HttpError(409, 'version_mismatch', versionMessage);
  }
  if (b.configHash !== configHash(ctx.deps.config)) {
    throw new HttpError(
      409,
      'config_mismatch',
      'Esta partida usa una configuración cambiada (?tune o ?debug): no cuenta online.',
    );
  }
  const mode = b.mode;
  const starter = b.starter;
  if (mode !== 'free' && mode !== 'daily' && mode !== 'weekly')
    throw badRequest('Modo desconocido.');
  if (typeof starter !== 'string' || !ctx.known(starter)) throw badRequest('Pokémon desconocido.');
  const layout = b.layout === 'a' || b.layout === 'b' ? b.layout : null;
  await limit(ctx, 'start', HOUR, 30, 'Has empezado muchas partidas seguidas. Espera un poco.');

  let setup: RunSetup;
  let challengeId: string | null = null;
  if (mode === 'free') {
    const row = await ctx.deps.store.getProfile(player.userId);
    const owned = row?.data.owned[starter];
    if (owned === undefined) {
      throw new HttpError(400, 'not_owned', 'Ese Pokémon no está en tu colección.');
    }
    // The seed is the server's: nobody can look for a good one.
    setup = {
      seed: ctx.deps.random() >>> 0,
      starter,
      permanentLevel: owned.level,
      wide: layout === 'b',
    };
  } else {
    if (layout === 'b') {
      throw badRequest(
        'Los retos se juegan con la distribución A del móvil (cámbiala en Ajustes).',
      );
    }
    const challenge = challengeFor(mode, dayOf(ctx.now), ctx.world.classics);
    if (starter !== challenge.starter) {
      throw new HttpError(
        409,
        'challenge_closed',
        'El reto ha cambiado: vuelve a abrir la pantalla de retos.',
      );
    }
    // The same for everyone: its seed, its starter at level 1, the standard field.
    setup = { seed: challenge.seed, starter, permanentLevel: 1, wide: false };
    challengeId = challenge.id;
  }
  const runId = randomId(ctx.deps, 20);
  await ctx.deps.store.insertRun({
    id: runId,
    userId: player.userId,
    mode,
    challengeId,
    setup,
    rulesVersion: ctx.deps.rulesVersion,
    configHash: configHash(ctx.deps.config),
    status: 'open',
    reason: null,
    summary: null,
    startedAt: ctx.now,
    finishedAt: 0,
  });
  return { runId, setup, challengeId };
}

/** Closes a claimed run as rejected and answers with why. */
async function reject(ctx: Context, run: RunRow, error: HttpError): Promise<never> {
  await ctx.deps.store.transitionRun(run.id, 'verifying', {
    status: 'rejected',
    reason: error.code,
    finishedAt: ctx.now,
  });
  ctx.deps.log?.('run_rejected', { userId: run.userId, runId: run.id, reason: error.code });
  throw error;
}

const isResult = (v: unknown): v is RunSummary['result'] =>
  v === 'won' || v === 'lost' || v === 'ongoing';

export async function finishRun(ctx: Context, body: unknown): Promise<FinishRunResponse> {
  const player = await requirePlayer(ctx);
  const b = asRecord(body);
  if (typeof b.runId !== 'string' || typeof b.commands !== 'string')
    throw badRequest('Falta la partida.');
  const claimed = asRecord(b.claimed);
  if (
    typeof claimed.ticks !== 'number' ||
    typeof claimed.hash !== 'string' ||
    typeof claimed.score !== 'number' ||
    !isResult(claimed.result)
  ) {
    throw badRequest('Falta el resultado de la partida.');
  }
  const run = await ctx.deps.store.getRun(b.runId);
  if (run === null || run.userId !== player.userId) {
    throw new HttpError(404, 'not_found', 'Esa partida no existe.');
  }
  if (run.status !== 'open') {
    throw new HttpError(409, 'already_finished', 'Esa partida ya se envió.');
  }
  // One request only gets past here for a ticket: the others see it is no longer open.
  if (!(await ctx.deps.store.transitionRun(run.id, 'open', { status: 'verifying' }))) {
    throw new HttpError(409, 'already_finished', 'Esa partida ya se envió.');
  }
  if (ctx.now - run.startedAt > TICKET_LIFE) {
    return reject(
      ctx,
      run,
      new HttpError(409, 'expired', 'Esa partida empezó hace más de un día.'),
    );
  }
  // The server was updated while the run was being played: it cannot replay the old rules.
  if (
    run.rulesVersion !== ctx.deps.rulesVersion ||
    run.configHash !== configHash(ctx.deps.config)
  ) {
    return reject(ctx, run, new HttpError(409, 'version_mismatch', versionMessage));
  }
  let commands: Command[];
  try {
    commands = decodeRecording(b.commands, MAX_TICKS);
  } catch (error) {
    if (!(error instanceof CodecError)) throw error;
    return reject(
      ctx,
      run,
      new HttpError(400, 'mismatch', 'La grabación de la partida no es válida.'),
    );
  }
  if (commands.length !== claimed.ticks) {
    return reject(
      ctx,
      run,
      new HttpError(400, 'mismatch', 'La grabación no coincide con la partida.'),
    );
  }
  // Played faster than real time: a script, not a person (the pauses only add time).
  if (ctx.now - run.startedAt < MIN_REAL_TIME(commands.length)) {
    return reject(
      ctx,
      run,
      new HttpError(400, 'too_fast', 'La partida llegó antes de lo que dura jugarla.'),
    );
  }

  const t0 = ctx.deps.now();
  const replay = replayRun(ctx.deps.config, run.setup, commands);
  const replayMs = ctx.deps.now() - t0;
  const summary = replay.summary;
  ctx.deps.log?.('replay', {
    runId: run.id,
    ticks: commands.length,
    replayMs,
    result: summary.result,
  });
  if (
    summary.result === 'ongoing' ||
    replay.hash !== claimed.hash ||
    summary.score !== claimed.score ||
    summary.result !== claimed.result
  ) {
    return reject(
      ctx,
      run,
      new HttpError(400, 'mismatch', 'La partida repetida en el servidor no da ese resultado.'),
    );
  }

  const seen = (Array.isArray(b.seen) ? b.seen : [])
    .slice(0, 2000)
    .filter((id): id is string => typeof id === 'string' && ctx.known(id));
  let paid: Awaited<ReturnType<typeof mutateProfile<ReturnType<typeof rewardsFor>>>>;
  try {
    paid = await mutateProfile(ctx, player.userId, (p) => ({
      profile: recordRun(addSeen(p, seen), summary, run.setup.starter),
      result: rewardsFor(p, summary, run.setup.starter),
    }));
  } catch (error) {
    // Nothing was paid: the ticket opens again, so the same run can be sent once more.
    await ctx.deps.store.transitionRun(run.id, 'verifying', { status: 'open' });
    throw error;
  }
  const { profile, result: rewards } = paid;
  await ctx.deps.store.transitionRun(run.id, 'verifying', {
    status: 'verified',
    summary,
    finishedAt: ctx.now,
  });

  let ranking: FinishRunResponse['ranking'] = null;
  if (run.challengeId !== null) {
    const { best, improved } = await ctx.deps.store.submitScore({
      challengeId: run.challengeId,
      userId: player.userId,
      runId: run.id,
      score: summary.score,
      ticks: summary.ticks,
      wavesCleared: summary.wavesCleared,
      result: summary.result,
      achievedAt: ctx.now,
    });
    if (improved)
      await ctx.deps.store.saveReplay(run.challengeId, run.id, b.commands, REPLAYS_KEPT);
    const board = await ctx.deps.store.leaderboard(run.challengeId, 0, player.userId);
    ranking = {
      challengeId: run.challengeId,
      best: best.score,
      rank: board.me?.rank ?? 0,
      improved,
    };
  }
  return { summary, rewards, profile: redactProfile(profile), ranking };
}
