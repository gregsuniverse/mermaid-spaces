import {
  AlertTriangle,
  Maximize,
  MessageSquarePlus,
  Moon,
  Mouse,
  MoveHorizontal,
  MoveVertical,
  SquarePercent,
  Sun,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useCanvasTransform } from '../hooks/useCanvasTransform';
import { type MermaidStatus, useMermaid } from '../hooks/useMermaid';
import { useSettings } from '../hooks/useSettings';

import { type DiagramNote, readNotes, updateNote } from '../lib/diagram-notes';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';

// ── Props ───────────────────────────────────────────────

interface PreviewViewProps {
  source?: string;
  onSourceChange?: (source: string) => void;
  onStatusChange?: (status: MermaidStatus) => void;
}

// ── Component ───────────────────────────────────────────

export default function PreviewView({
  source = '',
  onStatusChange,
  onSourceChange,
}: PreviewViewProps) {
  const [noteMode, setNoteMode] = useState(false);
  const [editingNote, setEditingNote] = useState<DiagramNote | null>(null);
  const [noteText, setNoteText] = useState('');
  const noteSource = useRef(source);
  const latestSource = useRef(source);
  latestSource.current = source;
  const lastFrame = useRef<{ source: string; view: string } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const { schedule, status } = useMermaid(containerRef);
  const { isDiagramDark, settings, updateSettings } = useSettings();
  const {
    scrollMode,
    setScrollMode,
    displayScale,
    zoomIn,
    zoomOut,
    resetView,
    fitToViewport,
    fitToWidth,
    reapplyTransform,
  } = useCanvasTransform(containerRef, settings.defaultDiagramView);

  // Schedule render when source changes
  useEffect(() => {
    schedule(source);
  }, [source, schedule]);

  // Report status changes to parent
  useEffect(() => {
    onStatusChange?.(status);
  }, [status, onStatusChange]);

  // Reapply transform after mermaid re-renders the SVG
  useEffect(() => {
    if (status.level === 'success') {
      const previous = lastFrame.current;
      reapplyTransform(
        previous?.source === latestSource.current && previous.view === settings.defaultDiagramView
      );
      lastFrame.current = { source: latestSource.current, view: settings.defaultDiagramView };
    } else if (status.level === 'idle') {
      lastFrame.current = null;
    }
  }, [status, reapplyTransform, settings.defaultDiagramView]);

  function pickNote(e: React.MouseEvent<HTMLDivElement>) {
    if (!onSourceChange || status.level !== 'success') return;
    const target = e.target instanceof Element ? e.target : null;
    const existingId = target?.closest('[data-note-id]')?.getAttribute('data-note-id');
    const existing = readNotes(source).find((note) => note.id === existingId);
    if (existing) {
      noteSource.current = source;
      setEditingNote(existing);
      setNoteText(existing.text);
      setNoteMode(false);
      return;
    }
    if (!noteMode || !target?.closest('svg')) return;
    const svg = containerRef.current?.querySelector('svg');
    const matrix = svg?.getScreenCTM();
    if (!matrix) return;
    const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    const label =
      target.closest('text, .nodeLabel')?.textContent?.trim() ??
      target.closest('.node, g.actor')?.querySelector('text, .nodeLabel')?.textContent?.trim() ??
      '';
    noteSource.current = source;
    setEditingNote({ id: crypto.randomUUID(), x: point.x, y: point.y, anchor: label, text: '' });
    setNoteText('');
    setNoteMode(false);
  }

  const showEmpty = !source.trim().length;
  const showError = status.level === 'error';

  return (
    <div
      className={`relative flex flex-1 flex-col overflow-hidden ${isDiagramDark ? 'bg-slate-900' : 'bg-white'}`}
      style={
        settings.showDotGrid
          ? {
              backgroundImage: `radial-gradient(circle, ${isDiagramDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.08)'} 1px, transparent 1px)`,
              backgroundSize: '24px 24px',
            }
          : undefined
      }
    >
      <button
        type="button"
        title={isDiagramDark ? 'Switch diagram to light mode' : 'Switch diagram to dark mode'}
        aria-label={isDiagramDark ? 'Switch diagram to light mode' : 'Switch diagram to dark mode'}
        onClick={() => updateSettings({ diagramTheme: isDiagramDark ? 'light' : 'dark' })}
        className={`absolute right-3 top-3 z-10 rounded-lg border p-2 shadow-sm ${isDiagramDark ? 'border-neutral-700 bg-neutral-800/90 text-amber-300 hover:bg-neutral-700' : 'border-neutral-200 bg-white/90 text-slate-700 hover:bg-neutral-100'}`}
      >
        {isDiagramDark ? <Sun size={16} /> : <Moon size={16} />}
      </button>
      {onSourceChange && !showEmpty && !showError && (
        <div className="absolute left-3 top-3 z-10 flex items-center gap-2">
          <button
            type="button"
            aria-pressed={noteMode}
            onClick={() => setNoteMode(!noteMode)}
            className="flex items-center gap-1 rounded border border-amber-400 bg-amber-100 px-2 py-1 text-xs text-amber-950 shadow"
          >
            <MessageSquarePlus size={14} />
            {noteMode ? 'Cancel note' : 'Add note'}
          </button>
          {noteMode && (
            <span className="rounded bg-amber-100 px-2 py-1 text-xs text-amber-950">
              Click an item or point in the diagram
            </span>
          )}
        </div>
      )}
      <Dialog
        open={editingNote !== null}
        onOpenChange={(open) => {
          if (!open) setEditingNote(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Diagram note</DialogTitle>
          </DialogHeader>
          <p className="text-sm">
            {editingNote?.anchor
              ? `Attached to: ${editingNote.anchor}`
              : 'Attached to the selected point'}
          </p>
          <textarea
            aria-label="Note text"
            rows={5}
            maxLength={2000}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            className="w-full rounded border p-2 dark:bg-slate-900"
          />
          {source !== noteSource.current && (
            <p className="text-sm text-amber-600">
              The diagram changed. Close this dialog and select the item again.
            </p>
          )}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setEditingNote(null)}>
              Cancel
            </button>
            {editingNote && readNotes(source).some((n) => n.id === editingNote.id) && (
              <button
                type="button"
                disabled={source !== noteSource.current}
                onClick={() => {
                  if (editingNote) onSourceChange?.(updateNote(source, editingNote, true));
                  setEditingNote(null);
                }}
              >
                Delete note
              </button>
            )}
            <button
              type="button"
              disabled={!noteText.trim() || source !== noteSource.current}
              onClick={() => {
                if (editingNote)
                  onSourceChange?.(updateNote(source, { ...editingNote, text: noteText.trim() }));
                setEditingNote(null);
              }}
            >
              Save note
            </button>
          </div>
        </DialogContent>
      </Dialog>
      {/* Render target — useMermaid sets innerHTML here */}
      <div
        ref={containerRef}
        className={`relative flex-1 overflow-hidden ${noteMode ? 'cursor-crosshair' : ''}`}
        onMouseDownCapture={(e) => {
          if (noteMode || (e.target instanceof Element && e.target.closest('[data-note-id]')))
            e.stopPropagation();
        }}
        onClickCapture={pickNote}
      />

      {/* Empty state */}
      {showEmpty && (
        <div className="absolute inset-0 flex items-center justify-center">
          <p className={`text-sm ${isDiagramDark ? 'text-neutral-500' : 'text-neutral-400'}`}>
            Add Mermaid markup to see the preview.
          </p>
        </div>
      )}

      {/* Error state */}
      {showError && status.errorDetails && (
        <div className="absolute inset-0 flex items-center justify-center p-8">
          <div className="flex max-w-lg flex-col items-center gap-3 rounded-xl border border-amber-300/50 bg-amber-50/80 p-5 dark:border-amber-900/50 dark:bg-amber-950/20">
            <AlertTriangle className="h-8 w-8 text-amber-500 dark:text-amber-400" />
            <p className="text-sm font-medium text-amber-700 dark:text-amber-300">
              Mermaid could not render this diagram
            </p>
            <p className="whitespace-pre-wrap text-center text-xs leading-relaxed text-amber-600/75 dark:text-amber-400/60">
              {formatMermaidError(status.errorDetails)}
            </p>
          </div>
        </div>
      )}

      {/* Zoom controls */}
      {!showEmpty && !showError && (
        <div
          className={`absolute bottom-3 right-3 flex items-center gap-1 rounded-lg border px-1 py-0.5 shadow-sm backdrop-blur ${isDiagramDark ? 'border-neutral-700 bg-neutral-800/90' : 'border-neutral-200 bg-white/90'}`}
        >
          <button
            type="button"
            title={`Scrolling mode: ${scrollMode ?? 'zoom'}. Click to cycle zoom, vertical pan, horizontal pan. Shift+scroll pans vertically; Ctrl+scroll pans horizontally.`}
            aria-label={`Scrolling mode: ${scrollMode ?? 'zoom'}`}
            onClick={() =>
              setScrollMode(
                scrollMode === 'zoom'
                  ? 'vertical'
                  : scrollMode === 'vertical'
                    ? 'horizontal'
                    : 'zoom'
              )
            }
            className={`flex items-center justify-center rounded p-1 ${isDiagramDark ? 'text-neutral-300 hover:bg-neutral-700' : 'text-neutral-600 hover:bg-neutral-100'}`}
          >
            {scrollMode === 'vertical' ? (
              <MoveVertical size={14} />
            ) : scrollMode === 'horizontal' ? (
              <MoveHorizontal size={14} />
            ) : (
              <Mouse size={14} />
            )}
          </button>
          <ZoomButton onClick={zoomOut} title="Zoom out" isDark={isDiagramDark}>
            <ZoomOut className="h-3.5 w-3.5" />
          </ZoomButton>
          <span
            className={`min-w-[3rem] text-center text-xs tabular-nums ${isDiagramDark ? 'text-neutral-400' : 'text-neutral-500'}`}
          >
            {Math.round(displayScale * 100)}%
          </span>
          <ZoomButton onClick={zoomIn} title="Zoom in" isDark={isDiagramDark}>
            <ZoomIn className="h-3.5 w-3.5" />
          </ZoomButton>
          <div
            className={`mx-0.5 h-4 w-px ${isDiagramDark ? 'bg-neutral-600' : 'bg-neutral-200'}`}
          />
          {/* A percent sign for the button that sets the readout back to 100,
              beside corners pushed outward for fit. The undo arrow that used to
              sit here said "revert" and the crosshair beside it said "centre on
              a target" — neither described the zoom each button applies. */}
          <ZoomButton onClick={resetView} title="Actual size (100%)" isDark={isDiagramDark}>
            <SquarePercent className="h-3.5 w-3.5" />
          </ZoomButton>
          <ZoomButton onClick={fitToWidth} title="Fit to width" isDark={isDiagramDark}>
            <MoveHorizontal className="h-3.5 w-3.5" />
          </ZoomButton>
          <ZoomButton onClick={fitToViewport} title="Fit to viewport" isDark={isDiagramDark}>
            <Maximize className="h-3.5 w-3.5" />
          </ZoomButton>
        </div>
      )}
    </div>
  );
}

function formatMermaidError(message: string): string {
  // "No diagram type detected matching given configuration for text: <entire source>"
  // Truncate the embedded source text to keep the error readable
  const noTypeMatch = message.match(
    /^No diagram type detected matching given configuration for text:\s*([\s\S]*)/
  );
  if (noTypeMatch) {
    const source = noTypeMatch[1].trim();
    const truncated = source.length > 80 ? `${source.slice(0, 80)}…` : source;
    return `No diagram type detected for: ${truncated}`;
  }

  return message;
}

function ZoomButton({
  onClick,
  title,
  isDark,
  children,
}: {
  onClick: () => void;
  title: string;
  isDark: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`rounded p-1 ${
        isDark
          ? 'text-neutral-400 hover:bg-neutral-700 hover:text-neutral-200'
          : 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-700'
      }`}
    >
      {children}
    </button>
  );
}
