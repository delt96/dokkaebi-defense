import { FX_KEYS, textureKey } from './fx/atlas';

const BASE = import.meta.env.BASE_URL;
export const SPRITE_IDS: ReadonlySet<string> = new Set(
  Object.keys(import.meta.glob('../public/sprites/*.png')).map(path => path.slice(path.lastIndexOf('/') + 1, -4)),
);

/**
 * Ordinary lane enemies drawn at 24px for the lane, where they stand smaller than units. Scaling the 32px art by
 * 0.75 under nearest filtering drops every fourth row and column, so these have their own drawings.
 */
export const SMALL_IDS: ReadonlySet<string> = new Set(
  Object.keys(import.meta.glob('../public/sprites/small/*.png')).map(path => path.slice(path.lastIndexOf('/') + 1, -4)),
);

/**
 * Lane art for an enemy whose tamed unit (same id) wears other art: 지네각시 the boss keeps its first drawing on the
 * lane, while the unit it is tamed into, on the board and in storage, shows the newer one.
 */
export const ENEMY_IDS: ReadonlySet<string> = new Set(
  Object.keys(import.meta.glob('../public/sprites/enemy/*.png')).map(path => path.slice(path.lastIndexOf('/') + 1, -4)),
);

type ArtFile = { key: string; image: string; atlas?: string };
export const spriteFile = (id: string): ArtFile => ({ key: id, image: `${BASE}sprites/${id}.png` });
/** Texture key of an enemy's 24px lane art. */
export const smallKey = (id: string): string => `small/${id}`;
export const smallFile = (id: string): ArtFile => ({ key: smallKey(id), image: `${BASE}sprites/small/${id}.png` });
/** Texture key of an enemy's own lane art (see ENEMY_IDS). */
export const enemyKey = (id: string): string => `enemy/${id}`;
export const enemyFile = (id: string): ArtFile => ({ key: enemyKey(id), image: `${BASE}sprites/enemy/${id}.png` });
export const FX_FILES: readonly ArtFile[] = FX_KEYS.map(key => ({
  key: textureKey(key), image: `${BASE}fx/${key}.png`, atlas: `${BASE}fx/${key}.json`,
}));

type Art = { image: HTMLImageElement; atlas: object | null };
const loading = new Map<string, Promise<Art>>();

/** Share decoded images and atlas data between the lobby and Phaser, even on a cold cache. */
export function loadArt(file: ArtFile, background = false): Promise<Art> {
  const pending = loading.get(file.key);
  if (pending) return pending;
  const image = new Image();
  image.fetchPriority = background ? 'low' : 'auto';
  image.src = file.image;
  const atlas = file.atlas ? fetch(file.atlas, { priority: background ? 'low' : 'auto' }).then(response => {
    if (!response.ok) throw new Error(`Unable to load ${file.atlas}`);
    return response.json() as Promise<object>;
  }) : Promise.resolve(null);
  const request = Promise.all([image.decode(), atlas]).then(([, data]) => ({ image, atlas: data })).catch(error => {
    loading.delete(file.key);
    throw error;
  });
  loading.set(file.key, request);
  return request;
}

const warm = { done: 0, total: 0 };
const progressListeners = new Set<() => void>();

/** How many of the files warmArt asked for have settled, failed ones included; 0 of 0 when nothing was warmed. */
export function artProgress(): { done: number; total: number } {
  return { ...warm };
}

export function onArtProgress(cb: () => void): () => void {
  progressListeners.add(cb);
  return () => { progressListeners.delete(cb); };
}

export function warmArt(): void {
  const files = [
    ...Array.from(SPRITE_IDS, spriteFile), ...Array.from(SMALL_IDS, smallFile), ...Array.from(ENEMY_IDS, enemyFile), ...FX_FILES,
  ];
  warm.total += files.length;
  for (const file of files) {
    void loadArt(file, true).catch(() => { /* The match loader can retry failed requests. */ }).then(() => {
      warm.done++;
      for (const cb of progressListeners) cb();
    });
  }
}
