// Sprint 6A, block 5 (ADR-061): the CI's check of the server bundle on Deno, the runtime of the
// Supabase Edge Functions. It (1) boots the production bundle and asks it /health and a CORS
// preflight, without any network; (2) replays the runs recorded on Node by `record.ts` and checks
// that every hash is the same (the determinism holds across runtimes) and how long each one takes.
// Run: deno run --allow-read tools/edge-check/check.deno.ts [runs.json]
declare const Deno: {
  args: string[];
  readTextFile(path: string | URL): Promise<string>;
  exit(code: number): never;
  version: { deno: string; v8: string };
};

interface Recorded {
  setup: unknown;
  commands: string;
  ticks: number;
  hash: string;
}

const bundle = await import(
  new URL('../../supabase/functions/api/build/server.js', import.meta.url).href
);
let failed = false;

const handler = bundle.createEdgeHandler({
  url: 'https://example.supabase.co',
  serviceKey: 'not-used',
  allowedOrigins: ['https://game.example'],
  now: () => Date.now(),
  random: () => crypto.getRandomValues(new Uint32Array(1))[0] ?? 0,
  log: () => {},
});
const health = await handler(new Request('https://example.supabase.co/functions/v1/api/health'));
const healthBody = await health.text();
console.log(`/health ${health.status} ${healthBody}`);
if (health.status !== 200 || !healthBody.includes(bundle.RULES_VERSION)) failed = true;
const preflight = await handler(
  new Request('https://example.supabase.co/functions/v1/api/me', {
    method: 'OPTIONS',
    headers: { origin: 'https://game.example' },
  }),
);
console.log(
  `preflight ${preflight.status} ${preflight.headers.get('access-control-allow-origin')}`,
);
if (preflight.status !== 204) failed = true;

const runs: Recorded[] = JSON.parse(
  await Deno.readTextFile(Deno.args[0] ?? '.edge-check/runs.json'),
);
console.log(`Deno ${Deno.version.deno} (V8 ${Deno.version.v8})`);
for (const r of runs) {
  const t0 = performance.now();
  const replay = bundle.replayRun(
    bundle.gameConfig,
    r.setup,
    bundle.decodeRecording(r.commands, 216_000),
  );
  const ms = performance.now() - t0;
  const same = replay.hash === r.hash;
  if (!same) failed = true;
  console.log(
    `${String(r.ticks).padStart(6)} ticks  decode+replay ${ms.toFixed(0).padStart(4)} ms  ${same ? 'same hash' : 'DIFFERENT HASH'}`,
  );
}
if (failed) {
  console.log('edge check FAILED');
  Deno.exit(1);
}
console.log('edge check OK');
