// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readDrawings, updateDrawing } from '../../src/lib/diagram-drawings';
import { readNotes, updateNote } from '../../src/lib/diagram-notes';

const { updateSettings } = vi.hoisted(() => ({ updateSettings: vi.fn() }));
vi.mock('../../src/hooks/useSettings', () => ({
  useSettings: () => ({
    isDiagramDark: false,
    updateSettings,
    settings: { defaultDiagramView: 'fit', showDotGrid: false },
  }),
}));
vi.mock('../../src/hooks/useCanvasTransform', () => ({
  useCanvasTransform: () => ({ displayScale: 1, reapplyTransform: vi.fn() }),
}));
vi.mock('../../src/hooks/useMermaid', async () => {
  const { useEffect } = await import('react');
  const schedule = vi.fn();
  return {
    useMermaid: (ref: { current: HTMLDivElement | null }) => {
      useEffect(() => {
        if (!ref.current) return;
        ref.current.innerHTML =
          '<svg><text>Item A</text><g data-note-id="existing"><text>Existing note</text></g><g data-drawing-id="existing-drawing"><rect data-testid="drawn-rectangle"/></g></svg>';
        const svg = ref.current.querySelector('svg');
        if (svg) svg.getScreenCTM = () => ({ inverse: () => ({}) }) as DOMMatrix;
      }, [ref]);
      return { schedule, status: { level: 'success', message: 'Rendered' } };
    },
  };
});

import PreviewView from '../../src/components/PreviewView';

beforeEach(() => {
  vi.stubGlobal(
    'PointerEvent',
    class extends MouseEvent {
      pointerId = 1;
    }
  );
  vi.stubGlobal(
    'DOMPoint',
    class {
      constructor(
        public x: number,
        public y: number
      ) {}
      matrixTransform() {
        return this;
      }
    }
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const source = 'flowchart LR\nA[Item A]-->B';
describe('preview notes', () => {
  it('switches just the diagram theme with the moon button', () => {
    render(<PreviewView source={source} />);
    fireEvent.click(screen.getByRole('button', { name: 'Switch diagram to dark mode' }));
    expect(updateSettings).toHaveBeenCalledWith({ diagramTheme: 'dark' });
  });
  it('adds a note by clicking a rendered label and marks up the source through the editor callback', () => {
    const change = vi.fn();
    render(<PreviewView source={source} onSourceChange={change} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }));
    fireEvent.click(screen.getByText('Item A'), { clientX: 80, clientY: 40 });
    fireEvent.change(screen.getByRole('textbox', { name: 'Note text' }), {
      target: { value: 'Review this step' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
    const notes = readNotes(change.mock.calls[0][0]);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ anchor: 'Item A', x: 80, y: 40, text: 'Review this step' });
  });

  it('deletes an existing note by clicking its card', () => {
    const change = vi.fn();
    const annotated = updateNote(source, {
      id: 'existing',
      x: 0,
      y: 0,
      anchor: '',
      text: 'Existing note',
    });
    render(<PreviewView source={annotated} onSourceChange={change} />);
    fireEvent.click(screen.getByText('Existing note'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete note' }));
    expect(readNotes(change.mock.calls[0][0])).toEqual([]);
    expect(change.mock.calls[0][0]).toContain(source);
  });
});

it('reveals markup when a diagram label is clicked without requiring note mode', () => {
  const reveal = vi.fn();
  render(<PreviewView source={source} onRevealSource={reveal} />);
  fireEvent.click(screen.getByText('Item A'));
  expect(reveal).toHaveBeenCalledWith(expect.objectContaining({ line: 2 }), true);
});

it('adds a note at the right-click location using the context menu', () => {
  const change = vi.fn();
  render(<PreviewView source={source} onSourceChange={change} />);
  fireEvent.contextMenu(screen.getByText('Item A'), { clientX: 90, clientY: 70 });
  fireEvent.click(screen.getByRole('menuitem', { name: 'Add note' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Note text' }), {
    target: { value: 'Context note' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
  expect(readNotes(change.mock.calls[0][0])[0]).toMatchObject({
    x: 90,
    y: 70,
    text: 'Context note',
  });
});

it('enables Remove only for annotations and removes the specific drawing', () => {
  const change = vi.fn();
  const annotated = updateDrawing(source, {
    id: 'existing-drawing',
    tool: 'rectangle',
    points: [
      { x: 1, y: 1 },
      { x: 5, y: 5 },
    ],
    width: 3,
    color: '#60a5fa',
  });
  render(<PreviewView source={annotated} onSourceChange={change} />);
  fireEvent.contextMenu(screen.getByText('Item A'), { clientX: 10, clientY: 20 });
  expect(screen.getByRole('menuitem', { name: 'Remove' }).getAttribute('aria-disabled')).toBe(
    'true'
  );
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  fireEvent.contextMenu(screen.getByTestId('drawn-rectangle'), { clientX: 10, clientY: 20 });
  fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
  expect(readDrawings(change.mock.calls[0][0])).toEqual([]);
  expect(change.mock.calls[0][0]).toContain(source.trim());
});

it('stores a drawn rectangle only when the pointer gesture is completed', () => {
  const change = vi.fn();
  render(<PreviewView source={source} onSourceChange={change} />);
  fireEvent.click(screen.getByRole('button', { name: 'Draw rectangle' }));
  const canvas = screen.getByRole('region', { name: 'Diagram canvas' });
  fireEvent.pointerDown(canvas, { button: 0, clientX: 10, clientY: 20 });
  fireEvent.pointerMove(canvas, { button: 0, clientX: 100, clientY: 120 });
  expect(change).not.toHaveBeenCalled();
  fireEvent.pointerUp(canvas, { button: 0, clientX: 100, clientY: 120 });
  expect(readDrawings(change.mock.calls[0][0])[0]).toMatchObject({
    tool: 'rectangle',
    points: [
      { x: 10, y: 20 },
      { x: 100, y: 120 },
    ],
  });
});

it.each([
  ['Shift', { shiftKey: true }, 'line'],
  ['Ctrl', { ctrlKey: true }, 'area'],
] as const)(
  'uses %s for constrained highlighting and keeps the area outline temporary',
  (_, modifier, mode) => {
    const change = vi.fn();
    render(<PreviewView source={source} onSourceChange={change} />);
    fireEvent.click(screen.getByRole('button', { name: 'Highlighter' }));
    const canvas = screen.getByRole('region', { name: 'Diagram canvas' });
    fireEvent.pointerDown(canvas, { button: 0, clientX: 10, clientY: 20, ...modifier });
    fireEvent.pointerMove(canvas, { clientX: 40, clientY: 80, ...modifier });
    fireEvent.pointerMove(canvas, { clientX: 100, clientY: 120, ...modifier });
    const preview = canvas.querySelector('[data-drawing-preview]');
    if (mode === 'area') {
      expect(preview?.querySelector('rect')?.getAttribute('stroke-dasharray')).toBeTruthy();
      expect(preview?.querySelector('rect')?.getAttribute('fill')).toBe('none');
    }
    fireEvent.pointerUp(canvas, { clientX: 100, clientY: 120, ...modifier });
    expect(canvas.querySelector('[data-drawing-preview]')).toBeNull();
    expect(readDrawings(change.mock.calls[0][0])[0]).toMatchObject({
      tool: 'highlighter',
      highlightMode: mode,
      points: [
        { x: 10, y: 20 },
        { x: 100, y: 120 },
      ],
    });
  }
);

it('exposes history controls with disabled states and forwards undo and redo', () => {
  const undo = vi.fn(),
    redo = vi.fn();
  const view = render(
    <PreviewView
      source={source}
      onSourceChange={vi.fn()}
      history={{ canUndo: true, canRedo: false, undo, redo }}
    />
  );
  fireEvent.click(screen.getByRole('button', { name: 'Undo edit' }));
  expect(undo).toHaveBeenCalledOnce();
  expect(screen.getByRole('button', { name: 'Redo edit' }).hasAttribute('disabled')).toBe(true);
  view.rerender(
    <PreviewView
      source={source}
      onSourceChange={vi.fn()}
      history={{ canUndo: false, canRedo: true, undo, redo }}
    />
  );
  fireEvent.click(screen.getByRole('button', { name: 'Redo edit' }));
  expect(redo).toHaveBeenCalledOnce();
});
