/**
 * The account screen (sprint 6A, block 1): logging in with Google or Discord, creating the account
 * (16 or older, the privacy and the terms), the nickname, uploading the guest save once, exporting
 * the data, logging out and deleting the account. It only shows what the app gives it and tells the
 * app what was chosen; every text of a player goes in with `textContent`, never as HTML.
 */

export type AccountView =
  | { readonly kind: 'guest'; readonly dev: boolean; readonly error: string }
  | { readonly kind: 'busy'; readonly message: string }
  | { readonly kind: 'register'; readonly error: string }
  | { readonly kind: 'offline'; readonly message: string }
  | {
      readonly kind: 'cloud';
      readonly nickname: string;
      readonly publicId: string;
      readonly hidden: boolean;
      /** When the nickname may change again ('' = now). */
      readonly nicknameWait: string;
      /** What uploading the guest save would bring (null: nothing to upload, or done already). */
      readonly guestOffer: readonly string[] | null;
      readonly error: string;
      readonly info: string;
    };

export interface AccountActions {
  readonly onSignIn: (provider: 'google' | 'discord', devName?: string) => void;
  readonly onRegister: (ageConfirmed: boolean) => void;
  readonly onCancel: () => void;
  readonly onNickname: (nickname: string) => void;
  /** The problem with a nickname as it is typed ('' = fine), the same check as the server's. */
  readonly checkNickname: (nickname: string) => string;
  readonly onMigrate: () => void;
  readonly onExport: () => void;
  readonly onSignOut: () => void;
  readonly onDelete: () => void;
  readonly onRetry: () => void;
  readonly onBack: () => void;
  readonly privacyUrl: string;
  readonly termsUrl: string;
}

const PANEL =
  'position:absolute;inset:0;display:none;flex-direction:column;align-items:center;' +
  'justify-content:safe center;gap:10px;background:rgba(5,8,16,0.92);text-align:center;' +
  'font-family:system-ui,sans-serif;color:#e8ecf8;padding:16px;box-sizing:border-box;overflow:auto;';
const BUTTON =
  'pointer-events:auto;min-width:220px;min-height:44px;padding:10px 16px;border:2px solid #5b6aa8;' +
  'border-radius:10px;background:#1b2540;color:inherit;font:inherit;cursor:pointer;';
const DANGER = `${BUTTON}border-color:#c0504d;background:#3a1a1f;`;
const BOX = 'max-width:440px;font-size:14px;line-height:1.45;opacity:0.9;';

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

const FIELD =
  'min-height:40px;padding:6px 10px;font:inherit;border-radius:8px;border:2px solid #5b6aa8;';

/** A text field whose keys stay in it (M or R typed here must not leave the screen, as in the dex). */
function field(label: string, data: string): HTMLInputElement {
  const input = el('input', FIELD);
  input.setAttribute('aria-label', label);
  input.dataset[data] = '';
  input.addEventListener('keydown', (e) => e.stopPropagation());
  input.addEventListener('keyup', (e) => e.stopPropagation());
  return input;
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

function link(label: string, href: string): HTMLAnchorElement {
  const a = el('a', 'color:#9fb4ff;', label);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
}

function legalLine(actions: AccountActions): HTMLElement {
  const line = el('div', 'font-size:12px;opacity:0.8;');
  line.dataset.legal = '';
  line.append(
    link('Privacidad', actions.privacyUrl),
    document.createTextNode(' · '),
    link('Términos', actions.termsUrl),
  );
  return line;
}

export class AccountScreen {
  private readonly root = el('div', PANEL);

  constructor(host: HTMLElement) {
    this.root.dataset.screen = 'account';
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
    host.append(this.root);
  }

  show(view: AccountView, actions: AccountActions): void {
    const title = el('div', 'font-size:28px;font-weight:800;', 'Cuenta');
    const parts: HTMLElement[] = [title];
    const error = (text: string): void => {
      if (text === '') return;
      const e = el('div', 'color:#ff9a8a;font-weight:700;max-width:440px;', text);
      e.dataset.error = '';
      parts.push(e);
    };
    if (view.kind === 'busy') {
      parts.push(el('div', BOX, view.message));
    } else if (view.kind === 'offline') {
      parts.push(
        el('div', BOX, view.message),
        button('Reintentar', 'retry', actions.onRetry),
        button('Cerrar sesión', 'sign-out', actions.onSignOut),
      );
    } else if (view.kind === 'guest') {
      parts.push(
        el(
          'div',
          BOX,
          'Inicia sesión para guardar tu progreso en la nube (PC y móvil), y para entrar en el reto diario y semanal con su ranking.',
        ),
        el(
          'div',
          `${BOX}font-size:12px;`,
          'Necesitas tener 16 años o más. Sin cuenta puedes seguir jugando como invitado: tu progreso se queda en este navegador.',
        ),
      );
      error(view.error);
      if (view.dev) {
        const name = field('Nombre del jugador simulado', 'devName');
        name.value = 'ana';
        parts.push(
          el(
            'div',
            `${BOX}font-size:12px;color:#ffd75a;`,
            'Servidor local: el login es simulado (escribe cualquier nombre).',
          ),
          name,
          button('Entrar (simulado)', 'sign-in-dev', () => actions.onSignIn('google', name.value)),
        );
      } else {
        parts.push(
          button('Entrar con Google', 'sign-in-google', () => actions.onSignIn('google')),
          button('Entrar con Discord', 'sign-in-discord', () => actions.onSignIn('discord')),
        );
      }
      parts.push(legalLine(actions));
    } else if (view.kind === 'register') {
      parts.push(el('div', BOX, 'Último paso para crear tu cuenta.'));
      const age = checkbox('Tengo 16 años o más.', 'age');
      const terms = checkbox(
        'He leído y acepto la política de privacidad y los términos.',
        'terms',
      );
      const create = button('Crear cuenta', 'register', () =>
        actions.onRegister(age.input.checked),
      );
      const update = (): void => {
        create.disabled = !(age.input.checked && terms.input.checked);
        create.style.opacity = create.disabled ? '0.5' : '1';
      };
      age.input.addEventListener('change', update);
      terms.input.addEventListener('change', update);
      update();
      parts.push(age.row, terms.row, legalLine(actions));
      error(view.error);
      parts.push(
        el(
          'div',
          `${BOX}font-size:12px;`,
          'Guardamos solo tu apodo, tu progreso y tus puntuaciones. Puedes exportarlo o borrarlo todo cuando quieras.',
        ),
        create,
        button('Cancelar y cerrar sesión', 'cancel', actions.onCancel),
      );
    } else {
      parts.push(this.cloud(view, actions, error));
    }
    parts.push(button('Volver (M)', 'back', actions.onBack));
    this.root.replaceChildren(...parts);
    this.root.style.display = 'flex';
  }

  private cloud(
    view: Extract<AccountView, { kind: 'cloud' }>,
    actions: AccountActions,
    error: (text: string) => void,
  ): HTMLElement {
    const box = el('div', 'display:flex;flex-direction:column;gap:10px;align-items:center;');
    const who = el(
      'div',
      'font-size:18px;font-weight:700;',
      view.hidden ? 'Tu apodo está oculto: elige otro.' : view.nickname,
    );
    who.dataset.nickname = '';
    box.append(who, el('div', 'font-size:12px;opacity:0.7;', `Id público: ${view.publicId}`));
    if (view.info !== '') {
      const info = el('div', 'color:#9be29b;font-weight:700;max-width:440px;', view.info);
      info.dataset.info = '';
      box.append(info);
    }

    // The nickname, checked as it is typed with the same rule as the server.
    const row = el('div', 'display:flex;gap:6px;flex-wrap:wrap;justify-content:center;');
    const input = field('Apodo', 'nicknameInput');
    input.value = view.hidden ? '' : view.nickname;
    input.maxLength = 32;
    const hint = el('div', 'font-size:12px;min-height:16px;color:#ff9a8a;');
    const save = button(
      'Cambiar apodo',
      'nickname',
      () => actions.onNickname(input.value),
      `${BUTTON}min-width:0;`,
    );
    const check = (): void => {
      const problem = actions.checkNickname(input.value);
      hint.textContent = view.nicknameWait !== '' ? view.nicknameWait : problem;
      save.disabled = problem !== '' || view.nicknameWait !== '';
      save.style.opacity = save.disabled ? '0.5' : '1';
    };
    input.addEventListener('input', check);
    check();
    row.append(input, save);
    box.append(row, hint);
    error(view.error);

    if (view.guestOffer !== null) {
      const offer = el(
        'div',
        'max-width:440px;padding:10px;border:2px dashed #ffd75a;border-radius:10px;',
      );
      offer.dataset.guestOffer = '';
      offer.append(
        el(
          'div',
          'font-weight:700;margin-bottom:6px;',
          'Tienes progreso como invitado en este navegador',
        ),
      );
      for (const line of view.guestOffer) offer.append(el('div', 'font-size:13px;', line));
      const confirm = button('Sí, subirlo (solo una vez)', 'migrate-confirm', actions.onMigrate);
      confirm.style.display = 'none';
      const ask = button('Subir mi progreso a la cuenta', 'migrate', () => {
        ask.style.display = 'none';
        confirm.style.display = '';
        offer.append(
          el(
            'div',
            'font-size:12px;margin-top:6px;',
            'Solo se puede hacer una vez por cuenta. ¿Seguimos?',
          ),
        );
      });
      offer.append(ask, confirm);
      box.append(offer);
    }

    const del = button(
      'Borrar mi cuenta',
      'delete',
      () => {
        del.style.display = 'none';
        sure.style.display = 'flex';
      },
      DANGER,
    );
    const sure = el(
      'div',
      'display:none;flex-direction:column;gap:6px;align-items:center;max-width:440px;',
    );
    const typed = field('Escribe BORRAR', 'deleteInput');
    const really = button(
      'Borrar todo para siempre',
      'delete-confirm',
      () => {
        if (typed.value.trim().toUpperCase() === 'BORRAR') actions.onDelete();
      },
      DANGER,
    );
    sure.append(
      el(
        'div',
        'font-size:13px;',
        'Se borran tu cuenta, tu colección, tus monedas y tus puntuaciones. No se puede deshacer. Escribe BORRAR para confirmar.',
      ),
      typed,
      really,
    );
    box.append(
      button('Exportar mis datos', 'export', actions.onExport),
      button('Cerrar sesión', 'sign-out', actions.onSignOut),
      del,
      sure,
      legalLine(actions),
    );
    return box;
  }

  hide(): void {
    this.root.style.display = 'none';
  }

  get visible(): boolean {
    return this.root.style.display !== 'none';
  }
}

function checkbox(label: string, id: string): { row: HTMLElement; input: HTMLInputElement } {
  const row = el(
    'label',
    'display:flex;gap:8px;align-items:center;max-width:440px;text-align:left;cursor:pointer;min-height:44px;',
  );
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.dataset.check = id;
  input.style.cssText = 'width:22px;height:22px;flex:none;';
  row.append(input, document.createTextNode(label));
  return { row, input };
}
