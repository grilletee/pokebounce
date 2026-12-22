import type { Profile } from '../meta';

/**
 * The profile as it leaves the server (sprint 6A, ADR-061 §3): everything but the seed of the
 * gacha's stream. With the seed and the number of draws anyone could work out the next pulls and
 * choose when to draw; without it the draws are only the server's. `0` marks "not here".
 */
export function redactProfile(profile: Profile): Profile {
  return { ...profile, gacha: { ...profile.gacha, seed: 0 } };
}
