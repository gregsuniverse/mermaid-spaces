import { WandSparkles } from 'lucide-react';
import { useConfiguredProviders } from '../hooks/useConfiguredProviders';

interface AIWandButtonProps {
  onClick: () => void;
  active: boolean;
  disabled?: boolean;
}

export default function AIWandButton({ onClick, active, disabled = false }: AIWandButtonProps) {
  const { configured, loaded } = useConfiguredProviders();
  const ready = loaded && configured.length > 0;
  const title = !loaded
    ? 'Checking AI configuration…'
    : !ready
      ? 'Configure an AI provider in Settings → AI to enable the assistant'
      : active
        ? 'Hide AI assistant'
        : 'Open AI assistant';
  return (
    <span className="absolute bottom-4 right-4 z-10" title={title}>
      <button
        type="button"
        aria-label="AI assistant"
        aria-pressed={active}
        disabled={disabled || !ready}
        onClick={onClick}
        className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-600 text-white shadow-lg ring-1 ring-indigo-400/40 transition hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-400 disabled:cursor-default disabled:opacity-30 disabled:shadow-none"
      >
        <WandSparkles size={22} />
      </button>
    </span>
  );
}
