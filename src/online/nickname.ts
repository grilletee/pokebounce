/**
 * Nicknames (sprint 6A, decision 4: a free nickname with a filter). 3-16 characters: letters (any
 * alphabet, accents and ñ), digits, spaces, `_` and `-`. A filter of words in Spanish and English
 * catches insults, slurs, sexual words and names that pretend to speak for the game; what it misses,
 * players report and a moderator hides (the server keeps `nickname_hidden`). Pure: the client checks
 * as you type and the server checks again, with the same function.
 */

export const NICK_MIN = 3;
export const NICK_MAX = 16;
/** What others see while a moderator keeps a nickname hidden. */
export const HIDDEN_NICKNAME = 'Entrenador oculto';

/** The nickname a new account gets until the player chooses one: `Entrenador 4821`. */
export function defaultNickname(publicId: string): string {
  let n = 0;
  for (let i = 0; i < publicId.length; i++) n = (n * 31 + publicId.charCodeAt(i)) % 10_000;
  return `Entrenador ${String(n).padStart(4, '0')}`;
}

// Words that are blocked only as a whole word (short ones, which hide inside harmless words:
// "computadora", "disputa", "Scunthorpe").
const WHOLE_WORDS = [
  'puta',
  'puto',
  'putas',
  'putos',
  'polla',
  'pene',
  'culo',
  'joder',
  'zorra',
  'nazi',
  'sex',
  'sexo',
  'porn',
  'cunt',
  'dick',
  'cock',
  'cum',
  'tits',
  'slut',
  'whore',
  'fag',
  'rape',
  'kkk',
  'isis',
  'pedo',
  'hdp',
];

// Words that are blocked anywhere in the nickname, spaces and symbols removed (long or unmistakable).
const ANYWHERE = [
  'gilipollas',
  'hijodeputa',
  'hijoputa',
  'maricon',
  'subnormal',
  'mongolo',
  'retrasado',
  'cabron',
  'capullo',
  'mierda',
  'follar',
  'chingar',
  'pendejo',
  'verga',
  'pussy',
  'nigger',
  'nigga',
  'faggot',
  'retard',
  'hitler',
  'porno',
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'motherf',
  'violador',
  'violacion',
  // Names that pretend to speak for the game or its owners.
  'admin',
  'moderador',
  'moderator',
  'oficial',
  'official',
  'soporte',
  'support',
  'nintendo',
  'gamefreak',
];

const LEET: Readonly<Record<string, string>> = {
  '4': 'a',
  '@': 'a',
  '3': 'e',
  '1': 'i',
  '!': 'i',
  '0': 'o',
  '5': 's',
  $: 's',
  '7': 't',
};

/**
 * Lower case, no accents, the usual digit-for-letter tricks undone, and a letter said three times or
 * more said once ("puuuta"). Doubles stay: "polla" is not "pola".
 */
function skeleton(text: string): string {
  const plain = text
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase();
  let out = '';
  for (const ch of plain) out += LEET[ch] ?? ch;
  return out.replace(/(.)\1{2,}/gu, '$1');
}

const WHOLE = new Set(WHOLE_WORDS.map(skeleton));
const SUBSTRINGS = ANYWHERE.map(skeleton);

/** The nickname as it is stored: NFKC (so look-alike letters become plain ones), trimmed, one space. */
export function normalizeNickname(text: string): string {
  return text.normalize('NFKC').trim().replace(/\s+/gu, ' ');
}

export type NicknameCheck =
  | { readonly ok: true; readonly nickname: string }
  | { readonly ok: false; readonly reason: string };

export function checkNickname(text: string): NicknameCheck {
  const nickname = normalizeNickname(text);
  const length = [...nickname].length;
  if (length < NICK_MIN || length > NICK_MAX) {
    return { ok: false, reason: `Tiene que tener entre ${NICK_MIN} y ${NICK_MAX} caracteres.` };
  }
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(nickname)) {
    return {
      ok: false,
      reason:
        'Solo letras, números, espacios, guiones y guiones bajos (y que empiece por letra o número).',
    };
  }
  if (nickname.toLowerCase() === HIDDEN_NICKNAME.toLowerCase()) {
    return { ok: false, reason: 'Ese nombre está reservado.' };
  }
  const words = nickname.split(/[\s_-]+/u).map(skeleton);
  const joined = skeleton(nickname.replace(/[\s_-]+/gu, ''));
  if (words.some((w) => WHOLE.has(w)) || SUBSTRINGS.some((w) => joined.includes(w))) {
    return { ok: false, reason: 'Ese apodo no está permitido. Prueba con otro.' };
  }
  return { ok: true, nickname };
}
