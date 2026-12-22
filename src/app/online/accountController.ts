import type { Profile } from '../../meta';
import { checkNickname, hasGuestProgress, importGuest } from '../../online';
import type { AccountScreen, AccountView } from '../../ui';
import { messageOf, type OnlineSession } from './session';

/**
 * What the account screen does (sprint 6A, block 1): it turns the online session into the view of
 * `ui/accountScreen.ts` and its choices into calls to the server. The guest save is offered for
 * upload with a preview made by the same pure function the server runs (`importGuest`), so what
 * the player confirms is what arrives.
 */
export interface AccountOptions {
  /** The guest save of this browser (`profile.v1`). */
  readonly guestProfile: () => Profile;
  readonly known: (species: string) => boolean;
  readonly classics: readonly string[];
  readonly onBack: () => void;
  readonly privacyUrl: string;
  readonly termsUrl: string;
  readonly now: () => number;
  /** Downloads a JSON file (the export of the data). */
  readonly download: (name: string, json: string) => void;
}

export class AccountController {
  private error = '';
  private info = '';

  constructor(
    private readonly online: OnlineSession,
    private readonly screen: AccountScreen,
    private readonly options: AccountOptions,
  ) {}

  /** Lines that say what uploading the guest save would bring (null: nothing to offer). */
  guestOffer(): readonly string[] | null {
    const state = this.online.state;
    if (state.kind !== 'cloud' || state.player.migrated) return null;
    const guest = this.options.guestProfile();
    if (!hasGuestProgress(guest, this.options.classics)) return null;
    const preview = importGuest(guest, this.options.known, this.options.classics, 1);
    if (preview === null) return null;
    const r = preview.report;
    const lines = [
      `${r.pokemon} Pokémon de tu colección (quedan marcados como «de invitado»).`,
      `${r.coins.kept} monedas${r.coins.kept < r.coins.had ? ` (de ${r.coins.had}: el máximo para ${r.runs} partidas)` : ''}.`,
      `${r.candies.kept} caramelos${r.candies.kept < r.candies.had ? ` (de ${r.candies.had})` : ''}.`,
    ];
    if (r.fragments.had > 0)
      lines.push(`${r.fragments.kept} fragmentos de llave (de ${r.fragments.had}).`);
    if (r.levelsCut > 0)
      lines.push(`${r.levelsCut} Pokémon bajan de nivel: tenían más del que pagan tus partidas.`);
    lines.push(
      'Se suma a lo que ya tengas en la cuenta. Tu guardado de este navegador no se toca.',
    );
    return lines;
  }

  private view(): AccountView {
    const state = this.online.state;
    switch (state.kind) {
      case 'off':
      case 'guest':
        return { kind: 'guest', dev: this.online.auth?.kind === 'dev', error: this.error };
      case 'busy':
        return { kind: 'busy', message: 'Conectando…' };
      case 'offline':
        return { kind: 'offline', message: `${state.message} Mientras, juegas como invitado.` };
      case 'unregistered':
        return { kind: 'register', error: this.error };
      case 'cloud': {
        const free = state.player.nicknameFreeAt;
        const hours = Math.ceil((free - this.options.now()) / 3_600_000);
        return {
          kind: 'cloud',
          nickname: state.player.nickname,
          publicId: state.player.publicId,
          hidden: state.player.nicknameHidden,
          nicknameWait:
            free > this.options.now() ? `Podrás cambiar el apodo dentro de ${hours} h.` : '',
          guestOffer: this.guestOffer(),
          error: this.error,
          info: this.info,
        };
      }
    }
  }

  show(): void {
    this.screen.show(this.view(), {
      onSignIn: (provider, devName) => this.run(() => this.online.signIn(provider, devName)),
      onRegister: (age) =>
        this.run(() => this.online.register(age), '¡Cuenta creada! Ya guardas en la nube.'),
      onCancel: () => this.run(() => this.online.signOut()),
      onNickname: (nickname) =>
        this.run(() => this.online.setNickname(nickname), 'Apodo cambiado.'),
      checkNickname: (nickname) => {
        const checked = checkNickname(nickname);
        return checked.ok ? '' : checked.reason;
      },
      onMigrate: () =>
        this.run(async () => {
          await this.online.migrate(this.options.guestProfile());
        }, 'Progreso subido a tu cuenta.'),
      onExport: () =>
        this.run(async () => {
          const data = await this.online.need().exportData();
          this.options.download('mis-datos.json', JSON.stringify(data, null, 1));
        }, 'Descargado: mis-datos.json'),
      onSignOut: () =>
        this.run(() => this.online.signOut(), 'Sesión cerrada: juegas como invitado.'),
      onDelete: () => this.run(() => this.online.deleteAccount(), 'Cuenta borrada.'),
      onRetry: () => this.run(() => this.online.refresh()),
      onBack: this.options.onBack,
      privacyUrl: this.options.privacyUrl,
      termsUrl: this.options.termsUrl,
    });
  }

  hide(): void {
    this.screen.hide();
  }

  private run(action: () => Promise<void>, done = ''): void {
    this.error = '';
    this.info = '';
    void action()
      .then(() => {
        this.info = done;
      })
      .catch((error: unknown) => {
        this.error = messageOf(error);
      })
      .finally(() => {
        if (this.screen.visible) this.show();
      });
  }
}
