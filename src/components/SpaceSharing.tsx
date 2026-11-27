import { invoke } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import { useState } from 'react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';

interface Props {
  id: string;
  name: string;
  files: { path: string; relative: string; document: boolean }[];
  synced: boolean;
  dirty: boolean;
}
export default function SpaceSharing({ id, name, files, synced, dirty }: Props) {
  const [open, setOpen] = useState(false),
    [selected, setSelected] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const documents = files.filter((f) => f.document);
  async function exportZip() {
    setBusy(true);
    setMessage('');
    try {
      const destination = await save({
        defaultPath: `${name.replace(/[^\p{L}\p{N} _-]/gu, '-')}.zip`,
        filters: [{ name: 'Mermaid Space ZIP', extensions: ['zip'] }],
      });
      if (!destination) return;
      await invoke('export_space_zip', { id, name, paths: selected, destination });
      setMessage('ZIP exported. Share this file using your preferred service.');
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button
        size="xs"
        variant="outline"
        className="w-full"
        onClick={() => {
          setSelected(
            documents
              .filter((f) => synced || /^(\.mermaid-diagrams|documents)[/\\]/.test(f.relative))
              .map((f) => f.path)
          );
          setMessage('');
          setOpen(true);
        }}
      >
        Share Space…
      </Button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!busy) setOpen(value);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Share {name}</DialogTitle>
          </DialogHeader>
          <p className="text-sm">
            Export a ZIP snapshot with the saved documents you select. Choose a single diagram to
            share just that file. Notes embedded in diagrams are included.
          </p>
          <p className="text-xs opacity-70">
            Connected source code, machine paths, credentials, caches and recovery drafts are
            excluded. Review Markdown documents before sharing; their own text is included.
          </p>
          {dirty && (
            <p role="alert" className="text-sm text-amber-600 dark:text-amber-300">
              Save or discard pending editor changes before exporting.
            </p>
          )}
          <div className="max-h-64 overflow-auto rounded border p-2">
            {documents.map((f) => (
              <label key={f.path} className="flex items-start gap-2 py-1 text-sm">
                <input
                  type="checkbox"
                  checked={selected.includes(f.path)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...selected, f.path]
                        : selected.filter((path) => path !== f.path)
                    )
                  }
                />
                <span className="break-all">{f.relative}</span>
              </label>
            ))}
            {!documents.length && <p>No saved documents yet.</p>}
          </div>
          <p className="text-xs">
            {selected.length} documents selected. Maximum 500 files, 5 MB per file and 50 MB total.
          </p>
          {message && (
            <p role="status" className="break-words text-sm">
              {message}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>
              Close
            </Button>
            <Button
              disabled={busy || dirty || !selected.length || selected.length > 500}
              onClick={() => void exportZip()}
            >
              {busy ? 'Exporting…' : 'Export ZIP…'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
