import type { GameType, RunSummary } from '../domain';
import { typeName } from './cardText';
import { type ArtLookup, spriteTile } from './cardView';
import { title as cinemaTitle, confetti, installCinema, rays } from './cinema';
import { CONTROL_SCHEMES, type ControlScheme } from './controlSchemes';
import type { CreditLine } from './creditsText';
import { DexBrowser } from './dexBrowser';
import type { DexItem } from './dexQuery';
import { MenuBackdrop } from './menuBackdrop';
import { pokemonName } from './names';
import { pokeCard } from './pokeCard';
import { drawProfessor, PROFESSOR_NAME } from './professor';
import { type BestRunView, describeBest, describeResults, starterBlurb } from './screenText';
import { drawLogo } from './titleArt';
import { TYPE_COLORS } from './typeColors';

const PANEL =
  'position:absolute;inset:0;display:none;flex-direction:column;align-items:center;' +
  // `safe`: when the content is taller than the screen it starts at the top instead of being cut.
  'justify-content:safe center;gap:10px;background:rgba(5,8,16,0.82);text-align:center;' +
  'font-family:system-ui,sans-serif;color:#e8ecf8;padding:16px;box-sizing:border-box;';
const BUTTON =
  'pointer-events:auto;min-width:240px;padding:12px 16px;border:2px solid #5b6aa8;' +
  'border-radius:10px;background:#1b2540;color:inherit;font:inherit;text-align:left;cursor:pointer;';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  css: string,
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.style.cssText = css;
  node.textContent = text;
  return node;
}

export interface StarterOption {
  readonly id: string;
  readonly type: GameType;
  /** The line that names its signature move (4F-D); empty if it has none. */
  readonly signature: string;
  /** A line about it in the collection (4G-I): its permanent level, the level it starts at. */
  readonly note?: string;
  /** 4G-J: both types, its region and the last form of its line, its number and rarity, for the card. */
  readonly types?: readonly GameType[];
  readonly region?: string;
  readonly final?: string;
  readonly dex?: number;
  /** 4X: ★6 for a legendary (from the key banner). */
  readonly stars?: 3 | 4 | 5 | 6;
  /**
   * 4W, block 7: a line that splits: the forms it can become and the type of place of each, e.g.
   * "Flareon" by "fire" (the line of always first, with no type).
   */
  readonly branches?: readonly { readonly form: string; readonly type?: GameType }[];
  /** 4W, block 5: for the search and filters of the grid (the same as the Pokédex's). */
  readonly gen?: number;
  readonly level?: number;
  readonly candies?: number;
  readonly nextCost?: number;
}

/**
 * "Flareon (fuego), Glaceon (hielo)… o Vaporeon": the branches of a split line in words (4W, block
 * 7), the line of always last, for any other place. Pure.
 */
export function branchText(
  branches: readonly { readonly form: string; readonly type?: GameType }[],
): string {
  const typed = branches.filter((b) => b.type !== undefined);
  const usual = branches.find((b) => b.type === undefined);
  const parts = typed.map((b) => `${pokemonName(b.form)} (${typeName(b.type as GameType)})`);
  return usual === undefined
    ? parts.join(', ')
    : `${parts.join(', ')}; en otro lugar, ${pokemonName(usual.form)}`;
}

/** A starter as the grid's search and filters see it, with its place in the list. */
type StarterItem = DexItem & { readonly index: number; readonly option: StarterOption };

function starterItem(option: StarterOption, index: number): StarterItem {
  return {
    species: option.id,
    state: 'owned',
    types: option.types ?? [option.type],
    dex: option.dex ?? 0,
    ...(option.gen === undefined ? {} : { gen: option.gen }),
    ...(option.stars === undefined ? {} : { stars: option.stars }),
    level: option.level ?? 1,
    candies: option.candies ?? 0,
    nextCost: option.nextCost ?? Number.POSITIVE_INFINITY,
    ...(option.final === undefined ? {} : { final: option.final }),
    index,
    option,
  };
}

/** What the title screen can lead to (4G-I). */
export interface MenuActions {
  readonly onPlay: () => void;
  readonly onCollection: () => void;
  readonly onGacha: () => void;
  readonly onSettings: () => void;
  readonly onCredits: () => void;
  /** Sprint 6A: the daily and weekly challenges and their ranking (only with a server). */
  readonly onChallenges?: () => void;
  /** Sprint 6A: logging in, the cloud save and the account (only with a server). */
  readonly onAccount?: () => void;
  /** Sprint 6A: what the account entry says under it ("Invitado", the nickname...). */
  readonly accountHint?: string;
  /** Sprint 6A, block 6: the privacy policy and the terms, linked under the menu. */
  readonly legal?: { readonly privacyUrl: string; readonly termsUrl: string };
}

/**
 * The title screen (4G-I, 16th playtest: "el inicio es muy feo"): the logo of the game over an
 * animated pixel night with bouncing spheres, and the menu: Jugar, Colección, Gacha, Ajustes,
 * Créditos. Keys: Enter plays.
 */
export class StartScreen {
  private readonly root = el('div', PANEL);
  private readonly backdrop = new MenuBackdrop();

  constructor(host: HTMLElement) {
    this.root.dataset.screen = 'start';
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
    host.append(this.root);
  }

  show(
    title: string,
    best: BestRunView | null,
    disclaimer: string,
    actions: MenuActions,
    footer = '',
    /** 4G-J, block 6: the player's card and the Pokémon that walk under the menu. */
    trainer: TrainerView | null = null,
  ): void {
    installMenuCss();
    const logo = drawLogo(title, "'Pixelify',monospace");
    logo.dataset.logo = '';
    logo.style.cssText =
      'image-rendering:pixelated;width:min(92vw,560px,110vh);height:auto;margin-bottom:6px;' +
      'filter:drop-shadow(0 6px 0 #05060f);';
    // The pixel font may still be loading: draw the logo again once it is there.
    if (typeof document !== 'undefined' && document.fonts !== undefined) {
      void document.fonts.ready.then(() => {
        const again = drawLogo(title, "'Pixelify',monospace");
        const g = logo.getContext('2d');
        g?.clearRect(0, 0, logo.width, logo.height);
        g?.drawImage(again, 0, 0);
      });
    }
    // A low screen (a phone held sideways): the entries in a row, so they all fit.
    const low = typeof window !== 'undefined' && window.innerHeight < 520;
    // 4W, block 6: no box (it was cream, the 18th playtest disliked it): a column of plates over the
    // night, each with its icon; "Jugar" bigger, on top.
    const menu = el(
      'div',
      low
        ? 'display:flex;flex-direction:row;flex-wrap:wrap;gap:2px 8px;justify-content:center;align-items:center;max-width:94vw;padding:4px 8px;'
        : 'display:flex;flex-direction:column;gap:8px;align-items:stretch;padding:6px 10px;min-width:250px;',
    );
    menu.dataset.menuBox = '';
    const entries: [string, string, string, () => void][] = [
      ['play', 'Jugar', 'Una partida con tus Pokémon', actions.onPlay],
    ];
    if (actions.onChallenges !== undefined) {
      entries.push([
        'challenges',
        'Retos',
        'Reto diario y semanal, con ranking',
        actions.onChallenges,
      ]);
    }
    entries.push(
      ['collection', 'Pokédex', 'Tu colección y sus caramelos', actions.onCollection],
      ['gacha', 'Gacha', 'Tira con tus monedas', actions.onGacha],
    );
    if (actions.onAccount !== undefined) {
      entries.push(['account', 'Cuenta', actions.accountHint ?? 'Tu cuenta', actions.onAccount]);
    }
    entries.push(
      ['settings', 'Ajustes', 'Controles, pantalla y sonido', actions.onSettings],
      ['credits', 'Créditos', 'Quién hizo qué', actions.onCredits],
    );
    const hint = el('div', 'font-size:12px;min-height:16px;', entries[0]?.[2] ?? '');
    hint.dataset.menuHint = '';
    entries.forEach(([id, label, tip, action], index) => {
      const big = id === 'play';
      const button = el(
        'button',
        `pointer-events:auto;cursor:pointer;font:inherit;text-align:left;font-size:${big ? (low ? 18 : 24) : low ? 14 : 17}px;` +
          `padding:${big ? (low ? '5px 12px' : '10px 16px') : low ? '4px 10px' : '6px 14px'};` +
          `margin:${low ? '4px' : big ? '0 0 8px' : '0 0 2px'};animation-delay:${index * 30}ms;`,
      );
      button.type = 'button';
      button.dataset.action = id;
      button.dataset.menuRow = '';
      button.append(menuIcon(id, big ? (low ? 2 : 3) : 2), document.createTextNode(label));
      button.addEventListener('pointerenter', () => {
        hint.textContent = tip;
      });
      // Not "pointerdown": that would also reach the canvas input underneath.
      button.addEventListener('click', action);
      menu.append(button);
    });
    const parts: HTMLElement[] = [logo, menu, hint];
    if (trainer !== null) parts.push(trainerCard(trainer, low));
    parts.push(
      el('div', 'font-size:14px;opacity:0.85;margin-top:4px;', describeBest(best)),
      el('div', 'font-size:12px;opacity:0.75;', footer),
      el('div', 'font-size:11px;opacity:0.6;max-width:420px;margin-top:4px;', disclaimer),
    );
    if (actions.legal !== undefined) {
      const links = el('div', 'font-size:11px;opacity:0.75;');
      links.dataset.legal = '';
      const link = (label: string, href: string): HTMLAnchorElement => {
        const a = el('a', 'color:#9fb4ff;pointer-events:auto;', label);
        a.href = href;
        a.target = '_blank';
        a.rel = 'noopener';
        return a;
      };
      links.append(
        link('Privacidad', actions.legal.privacyUrl),
        document.createTextNode(' · '),
        link('Términos', actions.legal.termsUrl),
      );
      parts.push(links);
    }
    const paradeRow = trainer === null ? null : parade(trainer.parade);
    this.root.replaceChildren(
      this.backdrop.canvas,
      ...(paradeRow === null ? [] : [paradeRow]),
      ...parts,
    );
    // Everything above the animated night (which is drawn first, under it all).
    for (const child of Array.from(this.root.children)) {
      if (
        child !== this.backdrop.canvas &&
        child.hasAttribute('data-parade') === false &&
        child instanceof HTMLElement
      ) {
        child.style.position = 'relative';
        child.style.zIndex = '1';
      }
    }
    this.root.style.background = '#0b0e24';
    this.root.style.overflow = 'hidden';
    this.root.style.display = 'flex';
    this.backdrop.start();
  }

  hide(): void {
    this.root.style.display = 'none';
    this.backdrop.stop();
  }
}

/** The player's card on the title screen (4G-J, block 6), and the Pokémon of the parade. */
export interface TrainerView {
  readonly coins: number;
  readonly owned: number;
  readonly total: number;
  readonly runs: number;
  readonly wins: number;
  /** Sprite URLs of the Pokémon that walk under the menu (the collection, or the starters). */
  readonly parade: readonly string[];
}

/*
 * 4W, block 6 (18th playtest: "botones del menú con un fondo blanco feo"): no box. Each entry is a
 * plate of its own over the animated night (art bible §7): a two-tone frame, a hard 4 px shadow, its
 * pixel icon; with the pointer over it rises 2 px, lightens and a shine runs across it; pressed, it
 * goes down 4 px and loses the shadow. "Jugar" is the main one (blue and gold, bigger, a beating ▶).
 * The plates are almost opaque: the stars barely show, the big floating gems do not muddy the text.
 */
const PLATE = '#2b3a73f7';
const MENU_CSS = `
[data-px-root] [data-menu-box]{background:transparent !important;box-shadow:none !important}
[data-px-root] [data-menu-box] button[data-menu-row]{position:relative;overflow:hidden;display:flex;align-items:center;gap:10px;
  background:${PLATE} !important;color:#f6f3e8 !important;text-shadow:2px 2px 0 #0b0d1a !important;
  box-shadow:inset 0 3px 0 #5fb0ff55,inset 0 -3px 0 #14172b,0 0 0 3px #0b0d1a,4px 4px 0 3px #05060fcc !important;
  transition:transform 60ms steps(2),filter 120ms steps(2) !important}
[data-px-root] [data-menu-box] button[data-menu-row] canvas{flex:none;image-rendering:pixelated;filter:drop-shadow(2px 2px 0 #0b0d1a)}
[data-px-root] [data-menu-box] button[data-menu-row]::before{content:'';position:absolute;top:0;bottom:0;left:-40%;width:30%;
  background:linear-gradient(90deg,transparent,#ffffff55,transparent);transform:skewX(-20deg);opacity:0;pointer-events:none}
[data-px-root] [data-menu-box] button[data-menu-row]:hover,[data-px-root] [data-menu-box] button[data-menu-row]:focus-visible{
  transform:translateY(-2px);filter:brightness(1.18);color:#ffffff !important;background:${PLATE} !important}
[data-px-root] [data-menu-box] button[data-menu-row]:hover::before,[data-px-root] [data-menu-box] button[data-menu-row]:focus-visible::before{animation:menu-sweep 360ms steps(6) 1 both}
[data-px-root] [data-menu-box] button[data-menu-row]:active{transform:translateY(4px);
  box-shadow:inset 0 3px 0 #5fb0ff55,inset 0 -3px 0 #14172b,0 0 0 3px #0b0d1a !important}
[data-px-root] [data-menu-box] button[data-action="play"]{background:#3f66d0f0 !important;color:#ffd75a !important;
  box-shadow:inset 0 3px 0 #8ef0ff77,inset 0 -4px 0 #2b3a73,0 0 0 3px #0b0d1a,0 0 0 5px #ffd75a,5px 6px 0 5px #05060fcc !important}
[data-px-root] [data-menu-box] button[data-action="play"]:hover{background:#3f66d0 !important;color:#fff4c4 !important}
[data-px-root] [data-menu-box] button[data-action="play"]:active{box-shadow:inset 0 3px 0 #8ef0ff77,inset 0 -4px 0 #2b3a73,0 0 0 3px #0b0d1a,0 0 0 5px #ffd75a !important}
[data-px-root] [data-menu-box] button[data-action="play"]::after{content:'▶';margin-left:auto;color:#ffd75a;animation:menu-nudge 0.8s steps(2) infinite}
[data-px-root] [data-menu-hint]{background:#0b0d1acc;padding:3px 10px;box-shadow:0 0 0 2px #2b3a73}
[data-px-root] [data-trainer-card]{background:#14172bd9 !important;color:#f6f3e8;box-shadow:inset 6px 0 0 #ffd75a,0 0 0 3px #0b0d1a,0 0 0 5px #2b3a73}
[data-parade] img{position:absolute;bottom:4%;width:64px;height:64px;image-rendering:pixelated;animation:menu-walk linear infinite,menu-hop 0.5s ease-in-out infinite alternate}
/* 4V (block 4): the logo floats in steps and a shine runs across it now and then. */
[data-px-root] [data-logo]{animation:menu-float 3.6s steps(12) infinite,menu-shine 5s steps(1) infinite}
/* The plates come in one after another when the menu opens (art bible §7, 20-30 ms apart). */
[data-px-root] [data-menu-box] button[data-menu-row]{animation:menu-in 200ms steps(4) both}
@keyframes menu-in{from{opacity:0;translate:0 8px}to{opacity:1;translate:0 0}}
@keyframes menu-sweep{0%{left:-40%;opacity:1}100%{left:110%;opacity:1}}
@keyframes menu-nudge{50%{translate:4px 0}}
@media (prefers-reduced-motion:reduce){[data-px-root] [data-menu-box] button[data-menu-row]{animation:none}}
@keyframes menu-float{0%,100%{translate:0 0}50%{translate:0 -6px}}
@keyframes menu-shine{0%,92%{filter:drop-shadow(0 4px 0 #05060f)}93%,95%{filter:brightness(1.6) drop-shadow(0 4px 0 #05060f)}96%,100%{filter:drop-shadow(0 4px 0 #05060f)}}
@keyframes menu-beat{50%{opacity:0}}
@keyframes menu-walk{from{left:-80px}to{left:calc(100% + 20px)}}
@keyframes menu-hop{from{translate:0 0}to{translate:0 -4px}}
`;

let menuStyled = false;
function installMenuCss(): void {
  if (menuStyled || typeof document === 'undefined') return;
  menuStyled = true;
  const style = document.createElement('style');
  style.dataset.menuStyle = '';
  style.textContent = MENU_CSS;
  document.head.append(style);
}

/**
 * The pixel icons of the menu (4W, block 6), 9 x 9, drawn by code: the glass sphere of the balls
 * (play), a card (Pokédex), a star (gacha), a gear (settings) and a heart (credits). 'a' is the
 * main colour, 'b' its light and 'c' its shade.
 */
const MENU_ICONS: Readonly<Record<string, readonly [string, string, string, readonly string[]]>> = {
  play: [
    '#5fb0ff',
    '#e8f6ff',
    '#2b3a73',
    [
      '...ccc...',
      '.caaaaac.',
      '.abbaaaa.',
      'cabaaaaac',
      'caaaaaaac',
      'caaaaaaac',
      '.aaaaaac.',
      '.caaaacc.',
      '...ccc...',
    ],
  ],
  collection: [
    '#e04a4a',
    '#ffb0a8',
    '#7a1f2a',
    [
      'ccccccc..',
      'caaaaaac.',
      'cabbbbac.',
      'cab..bac.',
      'cabbbbac.',
      'caaaaaac.',
      'cabbbbac.',
      'caaaaaac.',
      'ccccccc..',
    ],
  ],
  gacha: [
    '#ffd75a',
    '#fff4c4',
    '#c8922e',
    [
      '....a....',
      '....a....',
      '...aba...',
      'aaaabaaaa',
      '.aabbbaa.',
      '..aaaaa..',
      '..aa.aa..',
      '.ac...ca.',
      '.c.....c.',
    ],
  ],
  settings: [
    '#9aa6c0',
    '#e8ecf8',
    '#4a5578',
    [
      '...a.a...',
      '.aaaaaaa.',
      '.abbbbca.',
      'aab...caa',
      '.ab...ca.',
      'aab...caa',
      '.accccca.',
      '.aaaaaaa.',
      '...a.a...',
    ],
  ],
  credits: [
    '#ff7fb0',
    '#ffd0e4',
    '#a8366a',
    [
      '.........',
      '.aa...aa.',
      'abba.aaac',
      'abaaaaaac',
      'aaaaaaaac',
      '.aaaaaac.',
      '..aaaac..',
      '...aac...',
      '....c....',
    ],
  ],
  // Sprint 6A: a trophy (the challenges and their ranking) and a trainer's head (the account).
  challenges: [
    '#ffb347',
    '#ffe6b8',
    '#a8611e',
    [
      'aaaaaaaaa',
      'cabbbbac.',
      '.abaaaac.',
      '.aaaaaac.',
      '..aaaac..',
      '...aac...',
      '....a....',
      '..aaaaa..',
      '.ccccccc.',
    ],
  ],
  account: [
    '#7fd1a0',
    '#d8f6e2',
    '#2f6e4a',
    [
      '...ccc...',
      '..aaaaa..',
      '..abbaa..',
      '..aaaaa..',
      '...aaa...',
      '.caaaaac.',
      'caaabaaac',
      'caaaaaaac',
      'ccccccccc',
    ],
  ],
};

function menuIcon(id: string, scale: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 9;
  canvas.height = 9;
  canvas.style.width = `${9 * scale}px`;
  canvas.style.height = `${9 * scale}px`;
  canvas.setAttribute('aria-hidden', 'true');
  const icon = MENU_ICONS[id];
  const g = canvas.getContext('2d');
  if (icon === undefined || g === null) return canvas;
  const [main, light, shade, rows] = icon;
  const colors: Record<string, string> = { a: main, b: light, c: shade };
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = colors[row[x] ?? '.'];
      if (color === undefined) continue;
      g.fillStyle = color;
      g.fillRect(x, y, 1, 1);
    }
  });
  return canvas;
}

function trainerCard(view: TrainerView, low: boolean): HTMLElement {
  const card = el(
    'div',
    `display:flex;gap:${low ? 10 : 14}px;padding:${low ? '3px 10px 3px 18px' : '6px 14px 6px 22px'};font-size:${low ? 11 : 13}px;font-weight:700;flex-wrap:wrap;justify-content:center;margin-top:6px;`,
  );
  card.dataset.trainerCard = '';
  card.append(
    el('span', '', `🪙 ${view.coins}`),
    el('span', '', `Pokédex ${view.owned}/${view.total}`),
    el('span', '', `Partidas ${view.runs}`),
    el('span', '', `Victorias ${view.wins}`),
  );
  return card;
}

/** Up to six Pokémon walking along the hills under the menu, each at its own pace. */
function parade(urls: readonly string[]): HTMLElement | null {
  if (urls.length === 0) return null;
  const row = el('div', 'position:absolute;inset:0;pointer-events:none;z-index:0;overflow:hidden;');
  row.dataset.parade = '';
  urls.slice(0, 6).forEach((url, i) => {
    const img = document.createElement('img');
    img.src = url;
    img.alt = '';
    img.style.animationDuration = `${16 + i * 3}s, 0.${4 + (i % 4)}s`;
    img.style.animationDelay = `${-i * 4.5}s, 0s`;
    // They walk to the right: the sprites face left, so they are mirrored.
    img.style.transform = 'scaleX(-1)';
    row.append(img);
  });
  return row;
}

/** A simple screen with a title, a few lines and a way back (the menus still being built). */
export class InfoScreen {
  private readonly root = el('div', PANEL);

  constructor(host: HTMLElement, id: string) {
    this.root.dataset.screen = id;
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
    host.append(this.root);
  }

  show(title: string, lines: readonly string[], onBack: () => void): void {
    const back = el('button', `${BUTTON}text-align:center;min-width:0;`, 'Volver (M)');
    back.type = 'button';
    back.dataset.action = 'back';
    back.addEventListener('click', onBack);
    this.root.replaceChildren(
      el('div', 'font-size:30px;font-weight:800;', title),
      ...lines.map((line) => el('div', 'font-size:15px;opacity:0.85;max-width:420px;', line)),
      back,
    );
    this.root.style.display = 'flex';
  }

  hide(): void {
    this.root.style.display = 'none';
  }
}

/**
 * Pick the Pokémon to start the run with (4G-J, block 3). The first time, the professor's tutorial
 * comes first, a page at a time (what the game is, that this Pokémon is yours for good, how the
 * collection grows); then a grid of cards with their sprite and types. Tapping a card shows it
 * bigger with what it does, and "¡Te elijo!" starts the run. Keys 1-9 still pick at once.
 */
export class StarterScreen {
  private readonly root = el('div', PANEL);
  private page = 0;
  private chosen = 0;

  constructor(
    host: HTMLElement,
    private readonly art: ArtLookup,
  ) {
    this.root.dataset.screen = 'starters';
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
    host.append(this.root);
  }

  show(
    title: string,
    starters: readonly StarterOption[],
    onPick: (index: number) => void,
    onBack: () => void,
    /** The pages of the professor's tutorial, the first time (4G-J); empty for the collection. */
    tutorial: readonly string[] = [],
    subtitle = '',
  ): void {
    this.page = tutorial.length > 0 ? 0 : -1;
    this.chosen = 0;
    this.render(title, subtitle, starters, onPick, onBack, tutorial);
    this.root.style.display = 'flex';
  }

  private render(
    title: string,
    subtitle: string,
    starters: readonly StarterOption[],
    onPick: (index: number) => void,
    onBack: () => void,
    tutorial: readonly string[],
  ): void {
    const again = (): void => this.render(title, subtitle, starters, onPick, onBack, tutorial);
    const back = el(
      'button',
      `${BUTTON}min-width:0;padding:6px 14px;text-align:center;`,
      'Volver (M)',
    );
    back.type = 'button';
    back.dataset.action = 'back';
    back.addEventListener('click', onBack);
    this.root.style.overflowY = 'auto';
    if (this.page >= 0 && this.page < tutorial.length) {
      // The tutorial: her portrait, her words, next / skip.
      this.root.style.justifyContent = 'center';
      const box = el(
        'div',
        'display:flex;gap:14px;align-items:flex-end;max-width:640px;text-align:left;flex-wrap:wrap;justify-content:center;',
      );
      box.dataset.professor = '';
      box.dataset.tutorialPage = String(this.page);
      const portrait = drawProfessor(6);
      portrait.style.filter = 'drop-shadow(4px 4px 0 #05060f)';
      const speech = el(
        'div',
        'flex:1 1 280px;padding:12px 14px;border:3px solid #e8ecf8;background:#10142a;' +
          'font-size:16px;line-height:1.5;display:flex;flex-direction:column;gap:8px;',
      );
      speech.append(
        el('div', 'font-size:12px;color:#ffd75a;letter-spacing:1px;', PROFESSOR_NAME.toUpperCase()),
        el('div', '', tutorial[this.page] ?? ''),
        el('div', 'font-size:11px;opacity:0.6;', `${this.page + 1} / ${tutorial.length}`),
      );
      box.append(portrait, speech);
      const next = el(
        'button',
        `${BUTTON}min-width:0;text-align:center;border-color:#ffd54f;background:#2a3a6a;`,
        this.page === tutorial.length - 1 ? 'Elegir mi Pokémon ▶' : 'Siguiente ▶',
      );
      next.type = 'button';
      next.dataset.action = 'tutorialNext';
      next.addEventListener('click', () => {
        this.page += 1;
        again();
      });
      const skip = el(
        'button',
        `${BUTTON}min-width:0;text-align:center;padding:6px 12px;`,
        'Saltar',
      );
      skip.type = 'button';
      skip.dataset.action = 'tutorialSkip';
      skip.addEventListener('click', () => {
        this.page = tutorial.length;
        again();
      });
      const row = el('div', 'display:flex;gap:8px;flex-wrap:wrap;justify-content:center;');
      row.append(next, skip, back);
      this.root.replaceChildren(el('div', 'font-size:26px;font-weight:800;', title), box, row);
      return;
    }
    // The grid of cards, and the chosen one bigger.
    this.root.style.justifyContent = 'flex-start';
    const head = el('div', 'display:flex;flex-direction:column;align-items:center;gap:2px;');
    head.append(el('div', 'font-size:26px;font-weight:800;letter-spacing:0.5px;', title));
    if (subtitle !== '') head.append(el('div', 'font-size:14px;opacity:0.85;', subtitle));
    const detail = this.detail(starters[this.chosen], () => onPick(this.chosen));
    // 4W, block 5: the same grid as the Pokédex, with its search, filters and order. A card keeps
    // its place in the list, so the pick is the same whatever is filtered.
    for (const s of starters) {
      if (s.gen !== undefined && s.region !== undefined) this.regions.set(s.gen, s.region);
    }
    this.browser.show(starters.map(starterItem), (item) => {
      const starter = item.option;
      // 4G-J, block 6: the same card as the Pokédex (its types as colours, its number, its rarity).
      const card = pokeCard(
        {
          species: starter.id,
          types: item.types,
          dex: item.dex,
          state: 'owned',
          ...(starter.stars === undefined ? {} : { stars: starter.stars }),
          note:
            starter.level !== undefined && starter.level > 1
              ? `Nv ${starter.level} · ${starter.region ?? ''}`
              : (starter.region ?? ''),
          selected: item.index === this.chosen,
        },
        this.art,
        56,
      );
      card.dataset.starter = starter.id;
      card.addEventListener('click', () => {
        this.chosen = item.index;
        again();
      });
      return card;
    });
    this.root.replaceChildren(head, detail, this.browser.root, back);
  }

  /** Region names by generation, from the options. */
  private readonly regions = new Map<number, string>();
  private readonly browser = new DexBrowser<StarterItem>({
    regionOf: (gen) => this.regions.get(gen) ?? `Gen ${gen}`,
    ownedOnly: true,
    cardWidth: 86,
    minForControls: 13,
    gridName: 'starterGrid',
    empty: 'Ninguno de tus Pokémon con estos filtros.',
  });

  /** The chosen Pokémon bigger, with what it does, and the button that starts the run. */
  private detail(starter: StarterOption | undefined, onPick: () => void): HTMLElement {
    const box = el(
      'div',
      'display:flex;gap:12px;align-items:center;padding:8px 12px;border:3px solid #ffd54f;' +
        'background:#10142a;text-align:left;max-width:min(96vw,640px);flex-wrap:wrap;justify-content:center;' +
        // It stays on top while the grid scrolls under it (a phone held sideways is short).
        'position:sticky;top:0;z-index:3;flex-shrink:0;',
    );
    if (starter === undefined) return box;
    box.dataset.starterDetail = starter.id;
    const info = el('div', 'display:flex;flex-direction:column;gap:3px;flex:1 1 220px;');
    info.append(
      el('div', 'font-size:20px;font-weight:800;', pokemonName(starter.id)),
      el('div', 'font-size:13px;opacity:0.85;', starterBlurb(starter.type)),
    );
    if (starter.branches !== undefined && starter.branches.length > 1) {
      // 4W, block 7: a line that splits evolves by the place where it does.
      const line = el('div', 'font-size:12px;opacity:0.9;');
      line.dataset.branches = starter.branches.map((b) => b.form).join(',');
      line.textContent = `Evoluciona según el bioma donde lo haga: ${branchText(starter.branches)}.`;
      info.append(line);
    } else if (starter.final !== undefined && starter.final !== starter.id) {
      info.append(
        el('div', 'font-size:12px;opacity:0.8;', `Evoluciona hasta ${pokemonName(starter.final)}`),
      );
    }
    if (starter.signature !== '') {
      const line = el(
        'div',
        `font-size:13px;font-weight:700;color:${TYPE_COLORS[starter.type]};`,
        starter.signature,
      );
      line.dataset.signature = starter.id;
      info.append(line);
    }
    if (starter.note !== undefined && starter.note !== '') {
      info.append(el('div', 'font-size:12px;opacity:0.85;', starter.note));
    }
    const go = el(
      'button',
      `${BUTTON}min-width:0;text-align:center;font-size:18px;border-color:#ffd54f;background:#2a3a6a;`,
      '¡Te elijo!',
    );
    go.type = 'button';
    go.dataset.action = 'choose';
    // Not "pointerdown": that would also reach the canvas input underneath.
    go.addEventListener('click', onPick);
    info.append(go);
    const low = typeof window !== 'undefined' && window.innerHeight < 520;
    box.append(
      spriteTile(
        this.art.spriteUrl(starter.id),
        starter.id,
        starter.type,
        low ? 64 : 96,
        undefined,
        true,
      ),
      info,
    );
    return box;
  }

  hide(): void {
    this.root.style.display = 'none';
  }
}

/** End-of-run screen: result, numbers, best run and the two ways to go on. */
export class ResultsScreen {
  private readonly root = el('div', PANEL);

  constructor(host: HTMLElement) {
    this.root.dataset.screen = 'results';
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
    host.append(this.root);
  }

  show(
    summary: RunSummary,
    best: BestRunView | null,
    isNewBest: boolean,
    onAgain: () => void,
    onMenu: () => void,
    /** What the run earned for the collection (4G-I): "+120 monedas (tienes 340)". */
    reward = '',
    /** Extra rows (4G-I: registering one of the captures), placed before the buttons. */
    extra: readonly HTMLElement[] = [],
  ): void {
    const text = describeResults(summary, best, isNewBest);
    installCinema();
    // 4V (block 2): the end of a run is a moment. A victory: gold letters that drop in, gold rays
    // and confetti of pixels. A defeat: slate letters that come slowly and ash that falls.
    const won = summary.result === 'won';
    const heading = cinemaTitle(text.title, won ? '#ffd75a' : '#8a96b4', 64, 120, won ? 70 : 140);
    heading.style.cssText += 'position:relative;z-index:1;margin-bottom:10px;';
    heading.dataset.resultsTitle = won ? 'won' : 'lost';
    const lines = text.lines.map((line) =>
      el('div', 'font-size:16px;max-width:420px;position:relative;z-index:1;', line),
    );
    // The decoration lives in its own clipped layer behind the content (the panel scrolls; the rays
    // must not make it scroll), above the background of the panel thanks to `isolation`.
    const decor = el(
      'div',
      'position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:-1;',
    );
    decor.append(
      ...(won
        ? [
            rays('#ffd75a', 0.22),
            ...confetti(['#ffd75a', '#ff7fb0', '#5fb0ff', '#9fe86a', '#f6f3e8'], 28),
          ]
        : confetti(['#4a5578', '#2b3a73', '#9aa6c0'], 16)),
    );
    this.root.style.isolation = 'isolate';
    this.root.replaceChildren(decor, heading, ...lines);
    if (reward !== '') {
      const coins = el(
        'div',
        'font-size:18px;font-weight:800;color:#ffd54f;margin-top:6px;',
        reward,
      );
      coins.dataset.reward = '';
      this.root.append(coins);
    }
    this.root.append(...extra);
    this.root.style.overflowY = 'auto';
    const again = el('button', `${BUTTON}margin-top:12px;text-align:center;`, 'Jugar otra vez (R)');
    again.type = 'button';
    again.dataset.action = 'again';
    again.addEventListener('click', onAgain);
    const menu = el('button', `${BUTTON}text-align:center;`, 'Elegir inicial (M)');
    menu.type = 'button';
    menu.dataset.action = 'menu';
    menu.addEventListener('click', onMenu);
    this.root.append(again, menu);
    this.root.style.display = 'flex';
  }

  hide(): void {
    this.root.style.display = 'none';
  }
}

/**
 * Settings screen (4H-B2): for now only the assisted aim, an accessibility option that is off by
 * default and is no longer in the game screen ("I never use it": it only gets in the way there).
 */
/** The layout of a phone held sideways (4G-J, block 4): the one in force and how to change it. */
export interface LayoutChoice {
  readonly current: 'a' | 'b';
  readonly onChange: (next: 'a' | 'b') => void;
  /** True when `?layout=` forces it (the choice is kept for later, but the link wins now). */
  readonly forced: boolean;
}

export const LAYOUT_TEXT: Readonly<Record<'a' | 'b', { name: string; hint: string }>> = {
  a: {
    name: 'Móvil A: campo de siempre, a todo el alto',
    hint: 'El campo ocupa toda la altura y el escenario sigue por los lados; el HUD y tus Pokémon flotan encima, transparentes.',
  },
  b: {
    name: 'Móvil B: campo más ancho',
    hint: 'Como la A, con un campo un 20 % más ancho: más sitio para esquivar. Cambia un poco el juego.',
  },
};

function layoutRows(choice: LayoutChoice): HTMLElement[] {
  const title = el('div', 'font-size:17px;font-weight:700;margin-top:8px;', 'Pantalla del móvil');
  const rows: HTMLElement[] = [title];
  for (const id of ['a', 'b'] as const) {
    const on = choice.current === id;
    const button = el(
      'button',
      `${BUTTON}text-align:center;width:340px;outline:${on ? '3px solid #ffd54f' : 'none'};opacity:${on ? 1 : 0.7};`,
      LAYOUT_TEXT[id].name,
    );
    button.type = 'button';
    button.dataset.layoutChoice = id;
    button.addEventListener('click', () => choice.onChange(id));
    rows.push(button);
  }
  rows.push(
    el(
      'div',
      'font-size:13px;opacity:0.8;max-width:380px;line-height:1.4;',
      `${LAYOUT_TEXT[choice.current].hint}${choice.forced ? ' (Ahora lo fija el enlace.)' : ''}`,
    ),
  );
  return rows;
}

/** Export and import of the save (4G-I). `status` is a line to show after an import. */
export interface SaveActions {
  readonly onExport: () => void;
  readonly onImport: () => void;
  readonly status: string;
}

function saveRows(save: SaveActions): HTMLElement[] {
  const title = el('div', 'font-size:17px;font-weight:700;margin-top:8px;', 'Tu guardado');
  const row = el('div', 'display:flex;gap:8px;flex-wrap:wrap;justify-content:center;');
  for (const [id, label, action] of [
    ['export', 'Exportar guardado', save.onExport],
    ['import', 'Importar guardado', save.onImport],
  ] as const) {
    const button = el('button', `${BUTTON}text-align:center;min-width:0;padding:8px 12px;`, label);
    button.type = 'button';
    button.dataset.save = id;
    button.addEventListener('click', action);
    row.append(button);
  }
  const status = el('div', 'font-size:13px;opacity:0.8;max-width:360px;', save.status);
  status.dataset.saveStatus = '';
  return [title, row, status];
}

export class SettingsScreen {
  private readonly root = el('div', PANEL);
  private saveSection: HTMLElement[] = [];

  constructor(host: HTMLElement) {
    this.root.dataset.screen = 'settings';
    // Many rows now (controls, volumes): on a small phone the screen scrolls, from the top.
    this.root.style.overflowY = 'auto';
    this.root.style.justifyContent = 'flex-start';
    this.root.style.gap = '8px';
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
    host.append(this.root);
  }

  show(
    autoAim: boolean,
    onAutoAim: (auto: boolean) => void,
    onBack: () => void,
    volumes: VolumeValues,
    onVolumes: (next: VolumeValues) => void,
    scheme: ControlScheme = 'classic',
    onScheme: (next: ControlScheme) => void = () => {},
    /** The save of the collection (4G-I): export it to a file, or bring one back. */
    save: SaveActions | null = null,
    /** The layout of a phone held sideways (4G-J): null on a tablet or a desktop (not offered). */
    layout: LayoutChoice | null = null,
    /** 4X: the key of the Ultimate (letters to choose from, the one in force). */
    ultimate: UltimateKeyChoice | null = null,
  ): void {
    this.saveSection = save === null ? [] : saveRows(save);
    const layoutSection = layout === null ? [] : layoutRows(layout);
    const ultimateSection = ultimate === null ? [] : ultimateRows(ultimate);
    let auto = autoAim;
    let chosen = scheme;
    let current = volumes;
    this.root.replaceChildren(
      el('div', 'font-size:30px;font-weight:800;margin-bottom:6px;', 'Ajustes'),
    );
    const aim = el('button', `${BUTTON}text-align:center;`);
    aim.type = 'button';
    aim.dataset.setting = 'autoAim';
    const render = (): void => {
      aim.textContent = auto ? 'Apuntado asistido: sí' : 'Apuntado asistido: no';
    };
    render();
    aim.addEventListener('click', () => {
      auto = !auto;
      render();
      onAutoAim(auto);
    });
    const note = el(
      'div',
      'font-size:13px;opacity:0.75;max-width:380px;line-height:1.4;',
      'Accesibilidad: dispara solo al enemigo más cercano, con más dispersión y recarga más lenta. ' +
        'Por defecto se apunta con el ratón o el dedo.',
    );
    const back = el('button', `${BUTTON}margin-top:12px;text-align:center;`, 'Volver (Esc)');
    back.type = 'button';
    back.dataset.action = 'back';
    back.addEventListener('click', onBack);
    // Volumes (4G-F): everything, effects and the cries of the Pokémon; remembered by the app.
    const sliders: HTMLElement[] = [];
    for (const [key, label] of [
      ['master', 'Volumen general'],
      ['effects', 'Efectos'],
      ['cries', 'Gritos'],
      ['music', 'Música'],
    ] as const) {
      const row = el(
        'label',
        'display:flex;align-items:center;gap:10px;font-size:15px;width:320px;',
      );
      const name = el('span', 'flex:0 0 120px;text-align:left;', label);
      const input = document.createElement('input');
      input.type = 'range';
      input.min = '0';
      input.max = '100';
      input.step = '5';
      input.value = String(Math.round(current[key] * 100));
      input.dataset.volume = key;
      input.style.cssText = 'flex:1;min-height:32px;';
      const value = el('span', 'flex:0 0 44px;text-align:right;', `${input.value} %`);
      input.addEventListener('input', () => {
        current = { ...current, [key]: Number(input.value) / 100 };
        value.textContent = `${input.value} %`;
        onVolumes(current);
      });
      row.append(name, input, value);
      sliders.push(row);
    }
    // The control scheme (4G-G): one button per scheme, the chosen one lit, and its hint below.
    const hint = el(
      'div',
      'font-size:13px;opacity:0.8;max-width:380px;line-height:1.4;min-height:54px;',
    );
    const schemeButtons: HTMLButtonElement[] = [];
    const paint = (): void => {
      for (const button of schemeButtons) {
        const on = button.dataset.scheme === chosen;
        button.style.outline = on ? '3px solid #ffd54f' : 'none';
        button.style.opacity = on ? '1' : '0.7';
      }
      hint.textContent = CONTROL_SCHEMES.find((s) => s.id === chosen)?.hint ?? '';
    };
    const schemeTitle = el('div', 'font-size:17px;font-weight:700;margin-top:8px;', 'Controles');
    // 4G-H: only the classic scheme and the two thumbs; the old portrait prototypes are hidden (and
    // still shown if one of them is the one in force, so the choice is never invisible).
    for (const info of CONTROL_SCHEMES) {
      if (info.hidden === true && info.id !== chosen) continue;
      const button = el('button', `${BUTTON}text-align:center;width:340px;`, info.name);
      button.type = 'button';
      button.dataset.scheme = info.id;
      button.addEventListener('click', () => {
        chosen = info.id;
        paint();
        onScheme(info.id);
      });
      schemeButtons.push(button);
    }
    paint();
    this.root.append(
      aim,
      note,
      schemeTitle,
      ...schemeButtons,
      hint,
      ...ultimateSection,
      ...layoutSection,
      ...sliders,
      ...this.saveSection,
      back,
    );
    this.root.style.display = 'flex';
  }

  hide(): void {
    this.root.style.display = 'none';
  }
}

/** 4X: the choice of the key of the Ultimate in the settings. */
export interface UltimateKeyChoice {
  /** The letters offered ("Q", "E"...) and the one in force. */
  readonly keys: readonly string[];
  readonly current: string;
  readonly onChange: (label: string) => void;
}

/**
 * 4X (the cousin: "el Ultimate con la tecla 1 es incómodo"): a row of letters next to the movement
 * keys; the chosen one lit. The right click always throws it too.
 */
function ultimateRows(choice: UltimateKeyChoice): HTMLElement[] {
  const title = el('div', 'font-size:17px;font-weight:700;margin-top:8px;', 'Tecla de la Ultimate');
  const row = el('div', 'display:flex;gap:8px;justify-content:center;');
  let current = choice.current;
  const buttons: HTMLButtonElement[] = [];
  const paint = (): void => {
    for (const b of buttons) {
      const on = b.dataset.ultimateKey === current;
      b.style.outline = on ? '3px solid #ffd54f' : 'none';
      b.style.opacity = on ? '1' : '0.7';
    }
  };
  for (const key of choice.keys) {
    const b = el('button', `${BUTTON}width:56px;text-align:center;font-size:18px;`, key);
    b.type = 'button';
    b.dataset.ultimateKey = key;
    b.addEventListener('click', () => {
      current = key;
      paint();
      choice.onChange(key);
    });
    buttons.push(b);
    row.append(b);
  }
  paint();
  const note = el(
    'div',
    'font-size:13px;opacity:0.8;max-width:380px;line-height:1.4;',
    'El clic derecho también la lanza. En pantallas táctiles, el botón ULTI o el retrato que brilla.',
  );
  return [title, row, note];
}

/** The three volumes of the settings screen, 0..1 (the app keeps them: `app/settings.ts`). */
export interface VolumeValues {
  readonly master: number;
  readonly effects: number;
  readonly cries: number;
  readonly music: number;
}

/** Credits and affiliation notice. */
export class CreditsScreen {
  private readonly root = el('div', PANEL);

  constructor(host: HTMLElement) {
    this.root.dataset.screen = 'credits';
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
    host.append(this.root);
  }

  show(title: string, lines: readonly CreditLine[], onBack: () => void): void {
    this.root.replaceChildren(
      el('div', 'font-size:30px;font-weight:800;margin-bottom:6px;', title),
    );
    for (const line of lines) {
      const row = el('div', 'font-size:14px;max-width:440px;line-height:1.4;');
      if (line.url === undefined) {
        row.textContent = line.text;
      } else {
        const link = document.createElement('a');
        link.href = line.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = line.text;
        link.style.cssText = 'color:#9db4ff;pointer-events:auto;';
        row.append(link);
      }
      this.root.append(row);
    }
    const back = el('button', `${BUTTON}margin-top:12px;text-align:center;`, 'Volver (Esc)');
    back.type = 'button';
    back.dataset.action = 'back';
    back.addEventListener('click', onBack);
    this.root.append(back);
    this.root.style.display = 'flex';
  }

  hide(): void {
    this.root.style.display = 'none';
  }
}
