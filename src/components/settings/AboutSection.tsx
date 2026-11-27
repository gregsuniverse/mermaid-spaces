import { ExternalLink } from 'lucide-react';

// ── Constants ────────────────────────────────────────────

const GITHUB_URL = 'https://github.com/gregsuniverse/mermaid-spaces';

// ── Component ─────────────────────────────────────────────

export default function AboutSection() {
  const handleOpenGitHub = async () => {
    try {
      const { openUrl } = await import('@tauri-apps/plugin-opener');
      await openUrl(GITHUB_URL);
    } catch {
      window.open(GITHUB_URL, '_blank');
    }
  };

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
      <img src="/app-icon.png" alt="Mermaid Spaces" className="size-16" />
      <h3 className="text-lg font-semibold">Mermaid Spaces</h3>
      <p className="text-sm text-neutral-500 dark:text-slate-400">Version {__APP_VERSION__}</p>
      <p className="text-sm text-neutral-600 dark:text-slate-300">
        Diagrams, code and ideas in shared Spaces
      </p>
      <p className="text-xs text-neutral-400 dark:text-slate-500">
        MIT · Based on Mermaid Desktop by Martín M.
        <br />
        Mermaid Spaces contributions © 2026 gregsuniverse
      </p>
      <button
        type="button"
        onClick={handleOpenGitHub}
        className="inline-flex items-center gap-1.5 text-sm text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
      >
        <ExternalLink size={14} />
        View on GitHub
      </button>
    </div>
  );
}
