import AsyncStorage from '@react-native-async-storage/async-storage';
import { File } from 'expo-file-system';
import { useSyncExternalStore } from 'react';

import type { PostInfo, ProfilePost } from './api';

const KEY = 'profiles:v1';
/** Perfis recentes guardados; favoritos não contam e nunca saem da lista sozinhos. */
const MAX_PROFILES = 30;
const MAX_POSTS = 12;

export type ProfileEntry = {
  username: string;
  fullName: string | null;
  /** Foto do perfil: arquivo local (cópia baixada) ou, se a cópia falhou, a URL da CDN. */
  avatar: string | null;
  /** Quando a foto foi salva: as fotos são renovadas de tempos em tempos. */
  avatarAt?: number;
  /** Publicações já buscadas no app — usadas quando o Instagram não libera o feed. */
  posts: ProfilePost[];
  visitedAt: number;
  /** Marcado pelo usuário: fica numa seção própria da aba Perfis e não é descartado pelo limite. */
  favorite?: boolean;
};

let entries: ProfileEntry[] = [];
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

async function persist() {
  await AsyncStorage.setItem(KEY, JSON.stringify(entries));
}

export async function loadProfiles() {
  if (loaded) return;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    entries = raw ? (JSON.parse(raw) as ProfileEntry[]) : [];
  } catch {
    entries = [];
  }
  loaded = true;
  emit();
}

/** Mantém todos os favoritos e só os recentes mais novos entre os demais. */
function trim(list: ProfileEntry[]) {
  let recent = 0;
  return list.filter((e) => e.favorite || ++recent <= MAX_PROFILES);
}

async function visit(username: string, patch: (current: ProfileEntry) => ProfileEntry) {
  const current = entries.find((e) => e.username === username) ?? {
    username,
    fullName: null,
    avatar: null,
    posts: [],
    visitedAt: 0,
  };
  const next = { ...patch(current), visitedAt: Date.now() };
  entries = trim([next, ...entries.filter((e) => e.username !== username)]);
  emit();
  await persist();
}

/** Registra o autor de um post buscado na aba Baixar. */
export async function recordPost(post: PostInfo) {
  if (!post.username) return;
  const first = post.items[0];
  const item: ProfilePost = {
    id: post.id,
    url: post.url,
    type: post.items.length > 1 ? 'carousel' : (first?.type ?? 'video'),
    thumbnail: first?.thumbnail ?? null,
    caption: post.caption,
    takenAt: null,
  };
  await visit(post.username, (p) => ({
    ...p,
    fullName: p.fullName ?? post.author,
    posts: [item, ...p.posts.filter((x) => x.url !== item.url)].slice(0, MAX_POSTS),
  }));
}

/** Registra a visita a um perfil (aberto na aba Perfis ou autor de um story baixado). */
export async function recordVisit(username: string, fullName?: string | null) {
  await visit(username, (p) => ({ ...p, fullName: p.fullName ?? fullName ?? null }));
}

/** Perfil salvo na lista; null se não estiver nela. */
export function getProfile(username: string): ProfileEntry | null {
  // O Instagram não diferencia maiúsculas no usuário; o que foi digitado na busca pode diferir.
  const key = username.toLowerCase();
  return entries.find((e) => e.username.toLowerCase() === key) ?? null;
}

/** Troca a foto de um perfil da lista sem mudar a ordem (não conta como visita). */
export async function setAvatar(username: string, avatar: string) {
  const profile = getProfile(username);
  if (!profile) return;
  entries = entries.map((e) => (e === profile ? { ...e, avatar, avatarAt: Date.now() } : e));
  emit();
  await persist();
}

/** Marca ou desmarca o perfil como favorito (sem mudar a ordem). Fora da lista, ele entra nela. */
export async function setFavorite(username: string, favorite: boolean) {
  const profile = getProfile(username);
  if (profile) {
    entries = entries.map((e) => (e === profile ? { ...e, favorite } : e));
  } else if (favorite) {
    entries = [{ username, fullName: null, avatar: null, posts: [], visitedAt: Date.now(), favorite }, ...entries];
  } else {
    return;
  }
  // Sem corte aqui: desmarcar um favorito antigo não o faz sumir na hora (sai na próxima visita, se passar do limite).
  emit();
  await persist();
}

/** Apaga a cópia local de uma foto de perfil (URLs remotas são ignoradas). */
export function deleteAvatarFile(uri: string | null | undefined) {
  if (!uri?.startsWith('file:')) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {}
}

export async function removeProfile(username: string) {
  deleteAvatarFile(getProfile(username)?.avatar);
  entries = entries.filter((e) => e.username !== username);
  emit();
  await persist();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useProfiles() {
  return useSyncExternalStore(subscribe, () => entries);
}
