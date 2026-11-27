import { invoke } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';
import { Button } from '../ui/button';
import { SubsectionHeader } from './shared';

export default function FileAssociations() {
  const [status, setStatus] = useState<{ platform: string; is_default: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [guide, setGuide] = useState(false);
  useEffect(() => {
    void invoke<{ platform: string; is_default: boolean }>('file_association_status')
      .then(setStatus)
      .catch(() => setMessage('File associations are available in the desktop app.'));
  }, []);
  async function configure() {
    if (status?.platform !== 'linux') {
      setGuide(true);
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      await invoke('set_default_diagram_viewer');
      setStatus(await invoke('file_association_status'));
      setMessage('Default viewer set for .mmd and .mermaid files.');
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <SubsectionHeader title="File associations" />
      <div className="space-y-3 rounded-lg bg-white p-4 text-sm dark:bg-slate-800/50">
        <p>Open .mmd and .mermaid files in this app when you double-click them.</p>
        <Button
          variant="outline"
          size="sm"
          disabled={!status || busy}
          onClick={() => void configure()}
        >
          {busy
            ? 'Setting default…'
            : status?.platform === 'linux'
              ? status.is_default
                ? 'Set as default again'
                : 'Set as default viewer'
              : 'Choose default viewer…'}
        </Button>
        {status?.platform === 'linux' && status.is_default && (
          <p className="text-xs text-green-700 dark:text-green-300">
            This app is your default Mermaid viewer.
          </p>
        )}
        {message && (
          <p role="status" className="break-words text-xs">
            {message}
          </p>
        )}
        {guide && (
          <div className="space-y-2 text-sm">
            {status?.platform === 'macos' ? (
              <>
                <p>First copy Mermaid Spaces.app into Applications and open it once.</p>
                <p>
                  In Finder, select a .mmd file → Get Info (Command+I) → Open with → choose this app
                  → Change All. Repeat for a .mermaid file.
                </p>
              </>
            ) : (
              <p>
                Right-click a .mmd file → Open with → Choose another app → select this app and
                choose Always. Repeat for a .mermaid file.
              </p>
            )}
            <p className="text-xs opacity-70">
              The operating system controls default apps. This changes Mermaid files only; Markdown
              files keep their existing default.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
