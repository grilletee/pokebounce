import type {
  ChallengeMode,
  ChallengesResponse,
  LeaderboardEntry,
  LeaderboardResponse,
} from '../../online';
import type { ChallengesScreen, ChallengesView, RankRow } from '../../ui';
import { messageOf, type OnlineSession } from './session';

/**
 * What the challenges screen does (sprint 6A, block 4): it asks the server for today's daily and
 * weekly challenge and for the ranking of the one selected (public: a guest sees it too), and starts
 * a challenge run through the game (which asks the server for its ticket).
 */
export interface ChallengesOptions {
  readonly name: (species: string) => string;
  readonly sprite: (species: string) => string | undefined;
  /** The phone layout B plays on a wider field: no challenges there (decision 15). */
  readonly wideLayout: boolean;
  readonly onPlay: (mode: Exclude<ChallengeMode, 'free'>, starter: string) => void;
  readonly onLogin: () => void;
  readonly onBack: () => void;
  readonly now: () => number;
}

const score = (n: number): string => n.toLocaleString('es-ES');

export class ChallengesController {
  private data: ChallengesResponse | null = null;
  private readonly boards = new Map<string, LeaderboardResponse>();
  private selected = 0;
  private error = '';
  private info = '';

  constructor(
    private readonly online: OnlineSession,
    private readonly screen: ChallengesScreen,
    private readonly options: ChallengesOptions,
  ) {}

  /** Opens the screen with fresh data (the ranking may have changed since last time). */
  open(): void {
    this.boards.clear();
    this.error = '';
    this.info = '';
    this.render();
    void this.load();
  }

  hide(): void {
    this.screen.hide();
  }

  private challenges() {
    return this.data === null ? [] : [this.data.daily, this.data.weekly];
  }

  private async load(): Promise<void> {
    try {
      this.data ??= await this.online.need().challenges();
      // A day changed while it was open: ask again.
      if (this.data.daily.endsAt <= this.options.now())
        this.data = await this.online.need().challenges();
      const current = this.challenges()[this.selected];
      if (current !== undefined && !this.boards.has(current.id)) {
        this.boards.set(current.id, await this.online.need().leaderboard(current.id));
      }
    } catch (error) {
      this.error = messageOf(error);
    }
    if (this.screen.visible) this.render();
  }

  private row(entry: LeaderboardEntry, me: LeaderboardEntry | null): RankRow {
    return {
      rank: entry.rank,
      publicId: entry.publicId,
      nickname: entry.nickname,
      score: score(entry.score),
      reached: entry.result === 'won' ? 'Victoria' : `Oleada ${entry.wavesCleared + 1}`,
      me: me !== null && me.publicId === entry.publicId,
    };
  }

  private render(): void {
    const list = this.challenges();
    const cloud = this.online.state.kind === 'cloud';
    const now = this.options.now();
    const cards = list.map((c) => {
      const hours = Math.max(1, Math.ceil((c.endsAt - now) / 3_600_000));
      const board = this.boards.get(c.id);
      const me = board?.me ?? null;
      return {
        title: c.mode === 'daily' ? 'Reto diario' : 'Reto semanal',
        starterName: this.options.name(c.starter),
        starterSprite: this.options.sprite(c.starter),
        endsIn: hours >= 48 ? `Termina en ${Math.ceil(hours / 24)} días` : `Termina en ${hours} h`,
        mine: !cloud
          ? ''
          : me === null
            ? board === undefined
              ? ''
              : 'Aún no lo has jugado'
            : `Tu mejor: ${score(me.score)} · puesto ${me.rank}`,
      };
    });
    const current = list[this.selected];
    const board = current === undefined ? undefined : this.boards.get(current.id);
    const me = board?.me ?? null;
    const rows = (board?.entries ?? []).map((e) => this.row(e, me));
    const view: ChallengesView = {
      cards,
      selected: this.selected,
      rows,
      meRow: me !== null && !rows.some((r) => r.me) ? this.row(me, me) : null,
      total: board?.total ?? 0,
      loading: board === undefined && this.error === '',
      blocked: this.options.wideLayout
        ? 'Los retos se juegan con la distribución A del móvil (el campo de siempre). Cámbiala en Ajustes para jugarlos.'
        : '',
      needsLogin: !cloud,
      canReport: cloud,
      error: this.error,
      info: this.info,
    };
    this.screen.show(view, {
      onSelect: (index) => {
        this.selected = index;
        this.render();
        void this.load();
      },
      onPlay: (index) => {
        const c = list[index];
        if (c !== undefined) this.options.onPlay(c.mode, c.starter);
      },
      onReport: (publicId) => {
        this.error = '';
        void this.online
          .need()
          .report(publicId)
          .then(() => {
            this.info = 'Gracias: lo revisaremos.';
          })
          .catch((error: unknown) => {
            this.error = messageOf(error);
          })
          .finally(() => this.render());
      },
      onLogin: this.options.onLogin,
      onBack: this.options.onBack,
    });
  }
}
