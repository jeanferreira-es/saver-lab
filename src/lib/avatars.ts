import { Directory, File, Paths } from 'expo-file-system';

import { IG_APP_ID, INSTAGRAM_HOME } from './instagram-web';
import { deleteAvatarFile, getProfile, setAvatar } from './profiles';
import { rememberUserIds } from './user-ids';

/** As URLs da CDN expiram e a foto pode mudar: a cópia local é renovada depois deste tempo. */
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
/** Fotos vistas nos dados do site, para perfis que entrarem na lista depois. */
const SEEN_MAX = 500;
const LOOKUP_TIMEOUT = 10000;
/** O `web_profile_info` tem limite baixo (HTTP 429), o mesmo usado pelos stories: depois dele, espera. */
const RATE_LIMIT_PAUSE = 10 * 60 * 1000;

const seen = new Map<string, string>();
const inFlight = new Set<string>();
// Uma consulta por perfil a cada abertura do app: perfis sem foto não viram consultas repetidas.
const attempted = new Set<string>();
let pausedUntil = 0;
// Uma consulta por vez, para não estourar o limite do Instagram com a lista inteira de uma vez.
let lookupQueue: Promise<unknown> = Promise.resolve();

function isLocal(uri: string) {
  return uri.startsWith('file:');
}

function localExists(uri: string) {
  try {
    return new File(uri).exists;
  } catch {
    return false;
  }
}

/** O perfil está na lista e não tem uma cópia local recente da foto. */
function needsAvatar(username: string) {
  const profile = getProfile(username);
  if (!profile) return false;
  const { avatar, avatarAt } = profile;
  if (!avatar || !isLocal(avatar) || !localExists(avatar)) return true;
  return !avatarAt || Date.now() - avatarAt > MAX_AGE;
}

/** Baixa a foto para o aparelho e grava no perfil. Sem a cópia, fica a URL (vale enquanto não expirar). */
async function store(username: string, url: string) {
  const profile = getProfile(username);
  const key = username.toLowerCase();
  if (!profile || inFlight.has(key)) return;
  inFlight.add(key);
  try {
    const old = profile.avatar;
    let uri: string | null = null;
    try {
      const dir = new Directory(Paths.document, 'avatars');
      dir.create({ intermediates: true, idempotent: true });
      // Nome novo a cada troca: o cache de imagens não continua mostrando a foto antiga.
      const name = `${profile.username.replace(/[^\w.]/g, '_')}-${Date.now()}.jpg`;
      uri = (await File.downloadFileAsync(url, new File(dir, name))).uri;
    } catch (e) {
      console.log('[avatar] não baixou a foto de', username, e);
    }
    // A cópia antiga ainda serve: melhor que trocar por uma URL que vai expirar.
    if (!uri && old && isLocal(old) && localExists(old)) return;
    await setAvatar(profile.username, uri ?? url);
    if (old && old !== uri) deleteAvatarFile(old);
  } finally {
    inFlight.delete(key);
  }
}

/**
 * Fotos de perfil que apareceram nos dados que o site carregou (aba Instagram).
 * Salva as dos perfis da lista e guarda as demais para quando eles entrarem nela.
 */
export function rememberAvatars(found: Record<string, string>) {
  for (const [username, url] of Object.entries(found)) {
    const key = username.toLowerCase();
    seen.delete(key);
    seen.set(key, url);
    if (seen.size > SEEN_MAX) seen.delete(seen.keys().next().value!);
    if (needsAvatar(username)) store(username, url);
  }
}

/** Consulta a foto do perfil no Instagram, com os cookies da sessão do site, se houver. */
async function lookup(username: string): Promise<string | null> {
  if (Date.now() < pausedUntil) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT);
  try {
    const res = await fetch(`${INSTAGRAM_HOME}api/v1/users/web_profile_info/?username=${encodeURIComponent(username)}`, {
      headers: { 'X-IG-App-ID': IG_APP_ID, 'X-Requested-With': 'XMLHttpRequest' },
      signal: controller.signal,
    });
    if (res.status === 429) pausedUntil = Date.now() + RATE_LIMIT_PAUSE;
    if (!res.ok) {
      console.log('[avatar] Instagram respondeu', res.status, 'para', username);
      return null;
    }
    const user = (await res.json())?.data?.user as
      | { id?: string; username?: string; profile_pic_url?: string; profile_pic_url_hd?: string }
      | undefined;
    // O id vem junto: guardado, poupa a consulta quando os stories deste perfil forem baixados.
    if (user?.id && user.username) rememberUserIds({ [user.username]: String(user.id) });
    return user?.profile_pic_url_hd ?? user?.profile_pic_url ?? null;
  } catch (e) {
    console.log('[avatar] falha ao consultar', username, e);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Garante a foto de um perfil da lista: usa a já vista no site ou consulta o Instagram. */
export function ensureAvatar(username: string): Promise<void> {
  if (!needsAvatar(username)) return Promise.resolve();
  const key = username.toLowerCase();
  const known = seen.get(key);
  if (known) return store(username, known);
  if (attempted.has(key)) return Promise.resolve();
  attempted.add(key);
  const run = lookupQueue.then(async () => {
    const url = await lookup(username);
    if (url) await store(username, url);
  });
  lookupQueue = run.catch(() => {});
  return run.catch(() => {});
}
