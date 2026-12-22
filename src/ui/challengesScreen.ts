/**
 * The challenges screen (sprint 6A, block 4): the daily and the weekly challenge (the same seed and
 * the same starter for everyone), a button to play it and its ranking with your own place. It only
 * shows what the app gives it; nicknames go in with `textContent`.
 */
export interface ChallengeCard {
  readonly title: string;
  readonly starterName: string;
  readonly starterSprite: string | undefined;
  /** "Termina en 5 h". */
  readonly endsIn: string;
  /** "Tu mejor: 120 300 · puesto 4", or "Aún no lo has jugado". */
  readonly mine: string;
}

export interface RankRow {
  readonly rank: number;
  readonly publicId: string;
  readonly nickname: string;
  readonly score: string;
  /** "Victoria" or "Oleada 7". */
  readonly reached: string;
  readonly me: boolean;
}

export interface ChallengesView {
  readonly cards: readonly ChallengeCard[];
  readonly selected: number;
  readonly rows: readonly RankRow[];
  /** Your line when it is not among the rows shown. */
  readonly meRow: RankRow | null;
  readonly total: number;
  readonly loading: boolean;
  /** Why the challenge cannot be played here ('' = it can). */
  readonly blocked: string;
  /** The player has no session: offer to log in. */
  readonly needsLogin: boolean;
  readonly canReport: boolean;
  readonly error: string;
  readonly info: string;
}

export interface ChallengesActions {
  readonly onSelect: (index: number) => void;
  readonly onPlay: (index: number) => void;
  readonly onReport: (publicId: string) => void;
  readonly onLogin: () => void;
  readonly onBack: () => void;
}

const PANEL =
  'position:absolute;inset:0;display:none;flex-direction:column;align-items:center;' +
  'justify-content:safe center;gap:10px;background:rgba(5,8,16,0.92);text-align:center;' +
  'font-family:system-ui,sans-serif;color:#e8ecf8;padding:16px;box-sizing:border-box;overflow:auto;';
const BUTTON =
  'pointer-events:auto;min-height:44px;padding:8px 16px;border:2px solid #5b6aa8;border-radius:10px;' +
  'background:#1b2540;color:inherit;font:inherit;cursor:pointer;';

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

function button(
  label: string,
  action: string,
  onClick: () => void,
  css = BUTTON,
): HTMLButtonElement {
  const b = el('button', css, label);
  b.type = 'button';
  b.dataset.action = action;
  b.addEventListener('click', onClick);
  return b;
}

export class ChallengesScreen {
  private readonly root = el('div', PANEL);

  constructor(host: HTMLElement) {
    this.root.dataset.screen = 'challenges';
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
    host.append(this.root);
  }

  show(view: ChallengesView, actions: ChallengesActions): void {
    const parts: HTMLElement[] = [el('div', 'font-size:28px;font-weight:800;', 'Retos')];
    parts.push(
      el(
        'div',
        'font-size:13px;opacity:0.85;max-width:460px;',
        'La misma partida para todos: la misma semilla y el mismo inicial a nivel 1. Cuenta tu mejor intento, verificado por el servidor.',
      ),
    );
    const tabs = el('div', 'display:flex;gap:10px;flex-wrap:wrap;justify-content:center;');
    view.cards.forEach((card, index) => {
      const on = index === view.selected;
      const box = el(
        'div',
        `display:flex;flex-direction:column;gap:6px;align-items:center;padding:10px 14px;border-radius:12px;min-width:200px;cursor:pointer;border:3px solid ${on ? '#ffd75a' : '#3a4670'};background:${on ? '#26305a' : '#141a33'};`,
      );
      box.dataset.challenge = String(index);
      box.addEventListener('click', () => actions.onSelect(index));
      const sprite = el('img', 'width:64px;height:64px;image-rendering:pixelated;');
      if (card.starterSprite !== undefined) sprite.src = card.starterSprite;
      sprite.alt = card.starterName;
      box.append(
        el('div', 'font-weight:800;font-size:17px;', card.title),
        sprite,
        el('div', 'font-size:14px;', `Con ${card.starterName}`),
        el('div', 'font-size:12px;opacity:0.8;', card.endsIn),
        el('div', 'font-size:12px;font-weight:700;color:#9fb4ff;', card.mine),
      );
      tabs.append(box);
    });
    parts.push(tabs);
    if (view.needsLogin) {
      parts.push(
        el('div', 'font-size:13px;', 'Inicia sesión para jugar los retos y entrar en el ranking.'),
        button('Iniciar sesión', 'login', actions.onLogin),
      );
    } else if (view.blocked !== '') {
      const note = el('div', 'font-size:13px;color:#ffd75a;max-width:440px;', view.blocked);
      note.dataset.blocked = '';
      parts.push(note);
    } else {
      parts.push(
        button(
          'Jugar este reto',
          'play-challenge',
          () => actions.onPlay(view.selected),
          `${BUTTON}font-size:18px;font-weight:800;`,
        ),
      );
    }
    if (view.error !== '') parts.push(el('div', 'color:#ff9a8a;font-weight:700;', view.error));
    if (view.info !== '') parts.push(el('div', 'color:#9be29b;font-weight:700;', view.info));
    parts.push(this.table(view, actions), button('Volver (M)', 'back', actions.onBack));
    this.root.replaceChildren(...parts);
    this.root.style.display = 'flex';
  }

  private table(view: ChallengesView, actions: ChallengesActions): HTMLElement {
    const box = el('div', 'width:min(520px,94vw);display:flex;flex-direction:column;gap:2px;');
    box.dataset.ranking = '';
    if (view.loading) {
      box.append(el('div', 'opacity:0.8;', 'Cargando el ranking…'));
      return box;
    }
    box.append(
      el(
        'div',
        'font-size:13px;opacity:0.8;margin-bottom:4px;',
        view.total === 0
          ? 'Nadie lo ha jugado todavía. ¡Sé el primero!'
          : `${view.total} ${view.total === 1 ? 'jugador' : 'jugadores'}`,
      ),
    );
    const line = (row: RankRow): HTMLElement => {
      const r = el(
        'div',
        `display:grid;grid-template-columns:44px 1fr auto auto 28px;gap:8px;align-items:center;padding:4px 8px;border-radius:6px;font-size:14px;text-align:left;background:${row.me ? '#3b3416' : '#141a33'};${row.me ? 'outline:2px solid #ffd75a;' : ''}`,
      );
      r.dataset.rankRow = String(row.rank);
      if (row.me) r.dataset.me = '';
      const report = el(
        'button',
        'background:none;border:none;color:#8a93b8;cursor:pointer;font:inherit;padding:0;',
        row.me || !view.canReport ? '' : '⚑',
      );
      report.type = 'button';
      report.title = 'Denunciar este apodo';
      report.setAttribute('aria-label', `Denunciar el apodo ${row.nickname}`);
      if (!row.me && view.canReport)
        report.addEventListener('click', () => actions.onReport(row.publicId));
      r.append(
        el('span', 'font-weight:800;', `#${row.rank}`),
        el('span', 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', row.nickname),
        el('span', 'opacity:0.8;font-size:12px;', row.reached),
        el('span', 'font-weight:700;font-variant-numeric:tabular-nums;', row.score),
        report,
      );
      return r;
    };
    for (const row of view.rows) box.append(line(row));
    if (view.meRow !== null) {
      box.append(el('div', 'text-align:center;opacity:0.6;', '…'), line(view.meRow));
    }
    return box;
  }

  hide(): void {
    this.root.style.display = 'none';
  }

  get visible(): boolean {
    return this.root.style.display !== 'none';
  }
}
