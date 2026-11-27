import { useEffect, useRef, useState } from 'react';
import { changeDrafts, type RecoveryDraft } from '../lib/recovery-drafts';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';

interface Props {
  path: string | null;
  content: string;
  dirty: boolean;
  onRestore: (content: string) => Promise<boolean>;
}
export default function RecoveryDrafts({ path, content, dirty, onRestore }: Props) {
  const session = useRef(crypto.randomUUID());
  const [drafts, setDrafts] = useState<RecoveryDraft[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let cancelled = false;
    changeDrafts((entries) => entries)
      .then((entries) => {
        if (!cancelled && entries.length) {
          setDrafts(entries);
          setOpen(true);
        }
      })
      .catch((error) => console.warn('Could not load recovery drafts', error));
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    const id = session.current;
    const timer = setTimeout(
      () => {
        void changeDrafts((entries) => {
          const others = entries.filter((entry) => entry.id !== id);
          return dirty ? [{ id, path, content, updated: Date.now() }, ...others] : others;
        }).catch((error) => console.warn('Could not save recovery draft', error));
      },
      dirty ? 500 : 0
    );
    return () => clearTimeout(timer);
  }, [path, content, dirty]);
  async function finish(draft: RecoveryDraft, restore: boolean) {
    setBusy(true);
    try {
      if (restore && !(await onRestore(draft.content))) return;
      await changeDrafts((entries) => entries.filter((entry) => entry.id !== draft.id));
      const remaining = drafts.filter((entry) => entry.id !== draft.id);
      setDrafts(remaining);
      if (!remaining.length) setOpen(false);
    } catch (error) {
      console.warn('Could not update recovery draft', error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Recover unsaved diagrams</DialogTitle>
        </DialogHeader>
        <p className="text-sm">
          Restore a draft as an unsaved diagram, then use Save As. Drafts expire after seven days.
        </p>
        <div className="max-h-80 space-y-3 overflow-auto">
          {drafts.map((draft) => (
            <div
              key={draft.id}
              className="rounded border border-neutral-300 p-3 dark:border-slate-600"
            >
              <p className="break-all text-sm">{draft.path ?? 'Untitled diagram'}</p>
              <p className="text-xs opacity-70">{new Date(draft.updated).toLocaleString()}</p>
              <div className="mt-2 flex gap-4">
                <button type="button" disabled={busy} onClick={() => void finish(draft, true)}>
                  Restore
                </button>
                <button type="button" disabled={busy} onClick={() => void finish(draft, false)}>
                  Discard draft
                </button>
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
