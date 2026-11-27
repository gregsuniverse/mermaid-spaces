export interface RecoveryDraft {
  id: string;
  path: string | null;
  content: string;
  updated: number;
}
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
export function pruneDrafts(drafts: RecoveryDraft[], now = Date.now()): RecoveryDraft[] {
  return drafts
    .filter(
      (d) =>
        d != null &&
        typeof d.id === 'string' &&
        typeof d.content === 'string' &&
        (d.path === null || typeof d.path === 'string') &&
        Number.isFinite(d.updated) &&
        now - d.updated < MAX_AGE
    )
    .sort((a, b) => b.updated - a.updated)
    .slice(0, 10);
}
let storePromise: Promise<
  InstanceType<typeof import('@tauri-apps/plugin-store')['LazyStore']>
> | null = null;
let queue: Promise<unknown> = Promise.resolve();
export function changeDrafts(
  change: (drafts: RecoveryDraft[]) => RecoveryDraft[]
): Promise<RecoveryDraft[]> {
  const operation = queue
    .catch(() => {
      /* A failed write must not block later recovery updates. */
    })
    .then(async () => {
      const { isTauri } = await import('@tauri-apps/api/core');
      if (!isTauri()) return [];
      storePromise ??= import('@tauri-apps/plugin-store').then(
        ({ LazyStore }) => new LazyStore('recovery.json')
      );
      const store = await storePromise;
      const stored = await store.get<RecoveryDraft[]>('drafts');
      const next = pruneDrafts(change(pruneDrafts(Array.isArray(stored) ? stored : [])));
      await store.set('drafts', next);
      await store.save();
      return next;
    });
  queue = operation;
  return operation;
}
