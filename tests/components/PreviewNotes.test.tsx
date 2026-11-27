// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
          '<svg><text>Item A</text><g data-note-id="existing"><text>Existing note</text></g></svg>';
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
