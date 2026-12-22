import {
  BANNER_NAMES,
  BANNER_ROTATION,
  FIVE_STAR_LINES,
  GACHA_RULES,
  generationOf,
  LEGENDARY_SPECIES,
  POKEDEX_IDS,
  PSEUDO_LINES,
  SHOWCASE_LINES,
  STARTER_LINES,
  STARTER_SPECIES,
} from '../data';
import { type GameConfig, typesOfSpecies } from '../domain';
import { type BannerInput, buildCatalog, type CatalogEntry, gachaPool } from '../meta';

/**
 * What the gacha and the collection are built from (4G-J, 4X), in one place so that the game and
 * the server build exactly the same (sprint 6A: the server draws on these banners, the client only
 * shows them). Pure: the day comes from whoever asks.
 */
export interface GachaWorld {
  /** The classic starters every profile owns, in Pokédex order. */
  readonly classics: readonly string[];
  /** The coin gacha's catalogue (★3-★5). */
  readonly catalog: readonly CatalogEntry[];
  /** The legendaries (★6, keys only): not in the coin catalogue, but in the Pokédex. */
  readonly legends: readonly CatalogEntry[];
  readonly catalogOf: ReadonlyMap<string, CatalogEntry>;
  /** The gacha pool and the Pokédex (the pool and the legendaries). */
  readonly pool: readonly string[];
  readonly dexPool: readonly string[];
  readonly bannerInput: BannerInput;
}

export function gachaWorld(config: GameConfig): GachaWorld {
  const dexOf = (id: string): number => POKEDEX_IDS[id] ?? 0;
  const classics = STARTER_SPECIES.filter((id) => config.species[id] !== undefined).sort(
    (a, b) => dexOf(a) - dexOf(b),
  );
  const pool = gachaPool(config);
  const catalog = buildCatalog(config, {
    rules: GACHA_RULES,
    fiveStar: FIVE_STAR_LINES,
    dexOf,
    genOf: generationOf,
  });
  const legends: CatalogEntry[] = LEGENDARY_SPECIES.flatMap((id) => {
    const def = config.species[id];
    if (def === undefined) return [];
    const dex = dexOf(id);
    return [
      {
        species: id,
        stars: 6,
        types: typesOfSpecies(def),
        final: id,
        dex,
        gen: generationOf(dex, id),
      },
    ];
  });
  // 4X: the weekly banners by the real date: a pseudo-legendary, a starter (not the four classics,
  // which everyone has), two "Pokémon con estilo", and the legendary banner of keys.
  const bannerInput: BannerInput = {
    rotation: BANNER_ROTATION,
    names: BANNER_NAMES,
    pseudo: PSEUDO_LINES,
    starters: STARTER_LINES.filter((id) => !STARTER_SPECIES.includes(id)),
    showcase: SHOWCASE_LINES,
    legends: LEGENDARY_SPECIES,
    showcaseShare: GACHA_RULES.showcase4Share,
  };
  return {
    classics,
    catalog,
    legends,
    catalogOf: new Map([...catalog, ...legends].map((entry) => [entry.species, entry])),
    pool,
    dexPool: [...pool, ...legends.map((e) => e.species)],
    bannerInput,
  };
}
