import {
  AlertTriangle,
  ArrowUpRight,
  Highlighter,
  Map as MapIcon,
  Maximize,
  MessageSquarePlus,
  Moon,
  Mouse,
  MoveHorizontal,
  MoveVertical,
  RectangleHorizontal,
  Redo2,
  SquarePercent,
  Sun,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ContextMenu } from 'radix-ui';
import { useEffect, useRef, useState } from 'react';
import { useCanvasTransform } from '../hooks/useCanvasTransform';
import { useDiagramDrawing } from '../hooks/useDiagramDrawing';
import { type MermaidStatus, useMermaid } from '../hooks/useMermaid';
import { useSettings } from '../hooks/useSettings';
import { type DrawingTool, readDrawings, updateDrawing } from '../lib/diagram-drawings';

import { type DiagramNote, readNotes, updateNote } from '../lib/diagram-notes';
import {
  clickedSource,
  mapDiagramSource,
  nearestSource,
  type SourceAnchor,
  type SourceRange,
} from '../lib/diagram-source-map';
import DiagramMinimap from './DiagramMinimap';
import type { EditorHistory } from './EditorView';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';

// ── Props ───────────────────────────────────────────────

interface PreviewViewProps {
  history?: EditorHistory;
  source?: string;
  scrollSync?: boolean;
  onRevealSource?: (range: SourceRange, click: boolean) => void;
  onSourceChange?: (source: string) => void;
  onStatusChange?: (status: MermaidStatus) => void;
}

// ── Component ───────────────────────────────────────────

export default function PreviewView({
  history,
  source = '',
  scrollSync = false,
  onRevealSource,
  onStatusChange,
  onSourceChange,
}: PreviewViewProps) {
  const [minimapEnabled, setMinimapEnabled] = useState(true);
  const [contextNote, setContextNote] = useState<{
    x: number;
    y: number;
    anchor: string;
    source: string;
    noteId?: string;
    drawingId?: string;
  } | null>(null);
  const openingNote = useRef(false);
  const [drawingTool, setDrawingTool] = useState<DrawingTool | null>(null);
  const [noteMode, setNoteMode] = useState(false);
  const [editingNote, setEditingNote] = useState<DiagramNote | null>(null);
  const [noteText, setNoteText] = useState('');
  const noteSource = useRef(source);
  const latestSource = useRef(source);
  latestSource.current = source;
  const lastFrame = useRef<{ source: string; view: string } | null>(null);
  const sourceAnchors = useRef<SourceAnchor[]>([]);
  const lastNavigation = useRef<number | undefined>(undefined);
  const wasSynced = useRef(false);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const { schedule, status } = useMermaid(containerRef);
  const { isDiagramDark, settings, updateSettings } = useSettings();
  const {
    canvasView,
    centerAt,
    panToOrigin,
    zoomToRegion,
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

  const drawing = useDiagramDrawing(
    containerRef,
    source,
    status.level === 'success' ? drawingTool : null,
    onSourceChange
  );
  const { cancel: cancelDrawing, ...drawingEvents } = drawing;
  useEffect(() => {
    function cancelTools(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        cancelDrawing();
        setDrawingTool(null);
        setNoteMode(false);
      }
    }
    window.addEventListener('keydown', cancelTools);
    return () => window.removeEventListener('keydown', cancelTools);
  }, [cancelDrawing]);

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
      const core = latestSource.current
        .replace(/^%% @(?:mermaid-desktop-note|mermaid-spaces-drawing) .*$/gm, '')
        .trim();
      reapplyTransform(previous?.source === core && previous.view === settings.defaultDiagramView);
      lastFrame.current = { source: core, view: settings.defaultDiagramView };
    } else if (status.level === 'idle') {
      lastFrame.current = null;
    }
  }, [status, reapplyTransform, settings.defaultDiagramView]);

  useEffect(() => {
    if (status.level !== 'success') {
      sourceAnchors.current = [];
      return;
    }
    const svg = containerRef.current?.querySelector('svg');
    sourceAnchors.current = svg ? mapDiagramSource(svg, latestSource.current) : [];
  }, [status]);

  useEffect(() => {
    const enabled = scrollSync && status.level === 'success';
    const changed = canvasView?.navigationId !== lastNavigation.current;
    if (enabled && canvasView && (changed || !wasSynced.current)) {
      const range = nearestSource(sourceAnchors.current, canvasView);
      if (range) onRevealSource?.(range, false);
    }
    if (canvasView) lastNavigation.current = canvasView.navigationId;
    wasSynced.current = scrollSync;
  }, [canvasView, scrollSync, status, onRevealSource]);

  function pickNote(e: React.MouseEvent<HTMLElement>) {
    if (status.level !== 'success' || drawingTool) return;
    const target = e.target instanceof Element ? e.target : null;
    const existingId = target?.closest('[data-note-id]')?.getAttribute('data-note-id');
    const existing = readNotes(source).find((note) => note.id === existingId);
    if (existing && onSourceChange) {
      noteSource.current = source;
      setEditingNote(existing);
      setNoteText(existing.text);
      setNoteMode(false);
      return;
    }
    if (!noteMode) {
      const start = pointerStart.current;
      if (target && (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) < 4)) {
        const range = clickedSource(target, sourceAnchors.current);
        if (range) onRevealSource?.(range, true);
      }
      return;
    }
    if (!target?.closest('svg')) return;
    addNoteAt(e.clientX, e.clientY, target);
  }

  function notePoint(clientX: number, clientY: number, target: Element | null) {
    const svg = containerRef.current?.querySelector('svg');
    const matrix = svg?.getScreenCTM();
    if (!matrix) return null;
    const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
    const label = target?.closest('[data-note-id], [data-drawing-id]')
      ? ''
      : (target?.closest('text, .nodeLabel')?.textContent?.trim() ??
        target
          ?.closest('.node, g.actor, g[name]')
          ?.querySelector('text, .nodeLabel')
          ?.textContent?.trim() ??
        '');
    return {
      x: point.x,
      y: point.y,
      anchor: label,
      source,
      noteId: target?.closest('[data-note-id]')?.getAttribute('data-note-id') ?? undefined,
      drawingId: target?.closest('[data-drawing-id]')?.getAttribute('data-drawing-id') ?? undefined,
    };
  }

  function openNote(point: { x: number; y: number; anchor: string; source: string }) {
    noteSource.current = point.source;
    setEditingNote({
      id: crypto.randomUUID(),
      x: point.x,
      y: point.y,
      anchor: point.anchor,
      text: '',
    });
    setNoteText('');
    setNoteMode(false);
    setDrawingTool(null);
  }

  function addNoteAt(clientX: number, clientY: number, target: Element | null) {
    const point = notePoint(clientX, clientY, target);
    if (point) openNote(point);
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
        <div className="absolute left-3 top-3 z-10 flex flex-col items-center gap-2">
          <button
            type="button"
            aria-pressed={noteMode}
            aria-label={noteMode ? 'Cancel adding note' : 'Add note'}
            title={
              noteMode ? 'Cancel adding note' : 'Add note: click an item or point in the diagram'
            }
            onClick={() => {
              setDrawingTool(null);
              setNoteMode(!noteMode);
            }}
            className="flex items-center gap-1 rounded border border-amber-400 bg-amber-100 p-2 text-xs text-amber-950 shadow"
          >
            <MessageSquarePlus size={16} />
          </button>
          {(
            [
              ['rectangle', RectangleHorizontal, 'Draw rectangle'],
              ['arrow', ArrowUpRight, 'Draw arrow'],
              ['highlighter', Highlighter, 'Highlighter'],
            ] as const
          ).map(([tool, Icon, label]) => (
            <button
              key={tool}
              type="button"
              title={`${label}. ${tool === 'highlighter' ? 'Hold Shift for a straight line; Ctrl for a filled area. ' : ''}Drag on the diagram; Escape exits. Right-click a mark to remove it.`}
              aria-label={label}
              aria-pressed={drawingTool === tool}
              onClick={() => {
                setNoteMode(false);
                setDrawingTool((current) => (current === tool ? null : tool));
              }}
              className={`rounded-lg border p-2 shadow-sm ${drawingTool === tool ? 'border-blue-400 bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200' : 'border-neutral-300 bg-white/90 text-slate-700 dark:border-slate-600 dark:bg-slate-800/90 dark:text-slate-200'}`}
            >
              <Icon size={16} />
            </button>
          ))}
          {history && (
            <>
              <button
                type="button"
                aria-label="Undo edit"
                title="Undo last edit (including drawings and notes)"
                disabled={!history.canUndo}
                onClick={() => {
                  cancelDrawing();
                  history.undo();
                }}
                className="rounded-lg border border-neutral-300 bg-white p-2 text-slate-700 shadow-sm disabled:opacity-40 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
              >
                <Undo2 size={16} />
              </button>
              <button
                type="button"
                aria-label="Redo edit"
                title="Redo last edit (including drawings and notes)"
                disabled={!history.canRedo}
                onClick={() => {
                  cancelDrawing();
                  history.redo();
                }}
                className="rounded-lg border border-neutral-300 bg-white p-2 text-slate-700 shadow-sm disabled:opacity-40 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
              >
                <Redo2 size={16} />
              </button>
            </>
          )}
          {noteMode && (
            <span className="absolute left-0 top-full mt-2 whitespace-nowrap rounded bg-amber-100 px-2 py-1 text-xs text-amber-950">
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
      <ContextMenu.Root>
        <ContextMenu.Trigger
          asChild
          disabled={!onSourceChange || status.level !== 'success'}
          {...drawingEvents}
          onWheelCapture={(event) => {
            if (containerRef.current?.querySelector('[data-drawing-preview]')) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
          onMouseDownCapture={(event) => {
            pointerStart.current = { x: event.clientX, y: event.clientY };
            if (
              noteMode ||
              drawingTool ||
              (event.target instanceof Element && event.target.closest('[data-note-id]'))
            )
              event.stopPropagation();
          }}
          onClickCapture={pickNote}
          onContextMenu={(event) => {
            cancelDrawing();
            const bounds = event.currentTarget.getBoundingClientRect();
            setContextNote(
              notePoint(
                event.clientX || bounds.left + bounds.width / 2,
                event.clientY || bounds.top + bounds.height / 2,
                event.target instanceof Element ? event.target : null
              )
            );
          }}
        >
          <section
            ref={containerRef}
            aria-label="Diagram canvas"
            className={`relative flex-1 overflow-hidden ${noteMode || drawingTool ? 'cursor-crosshair' : ''}`}
          />
        </ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content
            className="z-50 min-w-40 rounded-md border border-neutral-200 bg-white p-1 text-sm text-slate-800 shadow-lg dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
            onCloseAutoFocus={(event) => {
              if (openingNote.current) {
                event.preventDefault();
                openingNote.current = false;
              }
            }}
          >
            <ContextMenu.Item
              disabled={!contextNote || contextNote.source !== source || !onSourceChange}
              className="flex cursor-default select-none items-center gap-2 rounded px-3 py-2 outline-none data-[highlighted]:bg-blue-500/15 data-[disabled]:opacity-40"
              onSelect={() => {
                if (contextNote && contextNote.source === source) {
                  openingNote.current = true;
                  openNote(contextNote);
                }
              }}
            >
              <MessageSquarePlus size={15} />
              Add note
            </ContextMenu.Item>
            <ContextMenu.Item
              disabled={
                !onSourceChange ||
                !contextNote ||
                contextNote.source !== source ||
                (!contextNote.noteId && !contextNote.drawingId)
              }
              className="flex cursor-default select-none items-center gap-2 rounded px-3 py-2 text-red-600 outline-none data-[highlighted]:bg-red-500/10 data-[disabled]:opacity-40 dark:text-red-300"
              onSelect={() => {
                if (!contextNote || contextNote.source !== source) return;
                const note = readNotes(source).find((item) => item.id === contextNote.noteId);
                const mark = readDrawings(source).find((item) => item.id === contextNote.drawingId);
                if (note) onSourceChange?.(updateNote(source, note, true));
                else if (mark) onSourceChange?.(updateDrawing(source, mark, true));
              }}
            >
              <Trash2 size={15} />
              Remove
            </ContextMenu.Item>
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>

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

      {!showEmpty && !showError && minimapEnabled && (
        <DiagramMinimap
          containerRef={containerRef}
          view={canvasView}
          status={status}
          dark={isDiagramDark}
          onCenter={centerAt}
          onPan={panToOrigin}
          onRegion={zoomToRegion}
        />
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
          <ZoomButton
            onClick={() => setMinimapEnabled((enabled) => !enabled)}
            title={
              minimapEnabled
                ? 'Hide minimap'
                : 'Show minimap (when the diagram extends beyond the viewport)'
            }
            pressed={minimapEnabled}
            isDark={isDiagramDark}
          >
            <MapIcon className="h-3.5 w-3.5" />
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
  pressed,
}: {
  onClick: () => void;
  title: string;
  pressed?: boolean;
  isDark: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={pressed}
      className={`rounded p-1 ${
        pressed
          ? isDark
            ? 'bg-blue-500/20 text-blue-300'
            : 'bg-blue-100 text-blue-700'
          : isDark
            ? 'text-neutral-400 hover:bg-neutral-700 hover:text-neutral-200'
            : 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-700'
      }`}
    >
      {children}
    </button>
  );
}
