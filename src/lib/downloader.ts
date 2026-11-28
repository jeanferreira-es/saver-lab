import { Directory, DownloadTask, File, Paths } from 'expo-file-system';
import { Album, Asset, requestPermissionsAsync } from 'expo-media-library';
import { useSyncExternalStore } from 'react';

import { downloadUrl, type MediaItem, type PostInfo } from './api';
import { removeEntry, updateEntry, upsertEntry, type HistoryEntry } from './history';
import { getSettings } from './settings';
import { tiktokHeaders } from './tiktok-web';
import { tweetId } from './twitter-web';

// Álbuns da galeria: o X tem o seu, as demais redes dividem o outro.
const ALBUM_NAME = 'Saver Lab';
const TWITTER_ALBUM_NAME = 'Lab X';
/** Itens por álbum: cheio, os próximos vão para "<nome> 01", "<nome> 02"... */
const ALBUM_LIMIT = 500;

function downloadsDir() {
  const dir = new Directory(Paths.document, 'downloads');
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export function entryKey(post: PostInfo, item: MediaItem) {
  // A posição de um story muda quando os mais antigos expiram; o id não.
  if (post.kind === 'story') return `story-${item.id}`;
  return `${post.id}-${item.index}`;
}

export type DownloadState =
  /** `totalBytes` é null enquanto o servidor não informa o tamanho (Content-Length). */
  | { status: 'downloading'; bytesWritten: number; totalBytes: number | null }
  | { status: 'error'; error: unknown };

// Estado dos downloads fica fora das telas: trocar de aba ou de tela não
// interrompe nem perde o progresso.
let states: Record<string, DownloadState> = {};
const listeners = new Set<() => void>();

function setState(key: string, state: DownloadState | null) {
  const next = { ...states };
  if (state) next[key] = state;
  else delete next[key];
  states = next;
  listeners.forEach((l) => l());
}

export function useDownloadStates() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => states,
  );
}

/**
 * Inicia o download de um item sem bloquear quem chamou. Chamadas repetidas
 * para um item que já está baixando são ignoradas. A promessa diz se deu certo
 * (nunca rejeita; o erro também fica no estado do item).
 */
export function startDownload(post: PostInfo, item: MediaItem): Promise<boolean> {
  const key = entryKey(post, item);
  if (states[key]?.status === 'downloading') return Promise.resolve(true);
  setState(key, { status: 'downloading', bytesWritten: 0, totalBytes: null });
  let saved = false;
  return downloadItem(
    post,
    item,
    (bytesWritten, totalBytes) => {
      if (!saved) setState(key, { status: 'downloading', bytesWritten, totalBytes });
    },
    // Arquivo salvo e no histórico: o download acabou, mesmo que a galeria ainda esteja em andamento.
    () => {
      saved = true;
      setState(key, null);
    },
  )
    .then(() => {
      setState(key, null);
      return true;
    })
    .catch((error) => {
      console.log('[download] erro ao baixar item', key, error);
      if (!saved) setState(key, { status: 'error', error });
      return saved;
    });
}

/** Rejeita se a promessa não terminar a tempo (ela continua rodando, só deixa de ser esperada). */
function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Baixa um item do post para o armazenamento do app, registra no histórico
 * e (se habilitado) salva na galeria.
 *
 * No iOS a transferência roda numa sessão em segundo plano do sistema: continua
 * com o app minimizado, e o iOS acorda o app ao terminar para concluir o
 * histórico e a galeria. No Android continua enquanto o processo estiver vivo.
 */
async function downloadItem(
  post: PostInfo,
  item: MediaItem,
  onProgress?: (bytesWritten: number, totalBytes: number | null) => void,
  onSaved?: () => void,
): Promise<HistoryEntry> {
  const key = entryKey(post, item);
  const destination = new File(downloadsDir(), `${key}.${item.ext || 'mp4'}`);
  if (destination.exists) destination.delete();

  const url = item.src ?? (await downloadUrl(post.url, item));
  const task = new DownloadTask(url, destination, {
    headers: post.kind === 'tiktok' ? await tiktokHeaders(url) : undefined,
    deferBackgroundSessionCompletion: true,
    onProgress: ({ bytesWritten, totalBytes }) => onProgress?.(bytesWritten, totalBytes > 0 ? totalBytes : null),
  });
  const file = await task.downloadAsync();
  if (!file) throw new Error('Download interrompido.');

  try {
    const entry: HistoryEntry = {
      key,
      postUrl: post.url,
      author: post.author,
      username: post.username,
      caption: post.caption || post.title,
      type: item.type,
      fileUri: file.uri,
      thumbnail: item.thumbnail,
      duration: item.duration,
      sizeBytes: file.size ?? null,
      savedToGallery: false,
      createdAt: Date.now(),
    };
    await upsertEntry(entry);
    onSaved?.();

    if ((await getSettings()).autoSaveToGallery) {
      try {
        await saveToGallery(entry);
        entry.savedToGallery = true;
      } catch (e) {
        // Sem permissão ou galeria indisponível: o arquivo continua disponível na aba Downloads.
        console.log('[galeria] não salvou', key, e);
      }
    }
    return entry;
  } finally {
    // Libera o iOS para suspender o app de novo depois do histórico e da galeria.
    await task.acknowledgeBackgroundCompletionAsync().catch(() => {});
  }
}

/** Nome do álbum de cada volume: o primeiro sem número, depois "<nome> 01", "<nome> 02"... */
function volumeName(base: string, volume: number) {
  return volume === 0 ? base : `${base} ${String(volume).padStart(2, '0')}`;
}

// Último volume em uso de cada álbum: evita contar de novo os volumes já cheios a cada item salvo.
const currentVolume = new Map<string, number>();
// Um item por vez: dois itens salvos juntos não podem criar o mesmo volume novo duas vezes.
let galleryQueue: Promise<unknown> = Promise.resolve();
// Um item que trava (ex.: pedido de permissão que nunca é respondido com o app em segundo plano)
// não pode segurar a fila: depois deste tempo o próximo segue.
const GALLERY_TIMEOUT = 20000;
/** Limite de volumes procurados: evita um laço sem fim se a contagem de itens vier errada. */
const MAX_VOLUMES = 100;

/** Salva o item na galeria e devolve o nome do álbum onde ele ficou (null: fora de álbum). */
export function saveToGallery(entry: HistoryEntry): Promise<string | null> {
  const run = galleryQueue.then(() => addToAlbum(entry));
  galleryQueue = withTimeout(run, GALLERY_TIMEOUT, 'Galeria demorou para responder.').catch(() => {});
  return run;
}

async function addToAlbum(entry: HistoryEntry): Promise<string | null> {
  const { granted } = await requestPermissionsAsync(true);
  if (!granted) throw new Error('Permissão da galeria negada.');

  const base = tweetId(entry.postUrl) ? TWITTER_ALBUM_NAME : ALBUM_NAME;
  let asset: Asset | null = null;
  try {
    for (let volume = currentVolume.get(base) ?? 0; volume < MAX_VOLUMES; volume++) {
      const name = volumeName(base, volume);
      const album = await Album.get(name);
      if (!album) {
        asset = await Asset.create(entry.fileUri);
        await Album.create(name, [asset]);
      } else if ((await album.getAssetCount()) < ALBUM_LIMIT) {
        asset = await Asset.create(entry.fileUri, album);
      } else {
        continue;
      }
      currentVolume.set(base, volume);
      await updateEntry(entry.key, { savedToGallery: true });
      return name;
    }
    throw new Error('Nenhum álbum com espaço.');
  } catch (e) {
    // Com acesso só de gravação (ou álbum inacessível), ler/contar álbuns falha: salva fora de
    // álbum para o arquivo não ficar sem ir para a galeria.
    console.log('[galeria] álbum indisponível, salvando fora dele', e);
    if (!asset) await Asset.create(entry.fileUri);
    await updateEntry(entry.key, { savedToGallery: true });
    return null;
  }
}

export async function deleteDownload(entry: HistoryEntry) {
  try {
    const file = new File(entry.fileUri);
    if (file.exists) file.delete();
  } finally {
    await removeEntry(entry.key);
  }
}
