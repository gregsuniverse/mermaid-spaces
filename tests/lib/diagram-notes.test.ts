// @vitest-environment jsdom

import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';
import { type DiagramNote, readNotes, renderNotes, updateNote } from '../../src/lib/diagram-notes';

const diagram = 'sequenceDiagram\nparticipant UI\nUI->>UI: Open preview\n';
const note: DiagramNote = {
  id: 'note-1',
  x: 80,
  y: 50,
  anchor: '',
  text: 'Check this; then retry\nSecond line',
};

describe('diagram annotations', () => {
  it('round trips multiline notes without changing Mermaid syntax', async () => {
    const source = updateNote(diagram, note);
    expect(readNotes(source)).toEqual([note]);
    expect(source.startsWith(diagram)).toBe(true);
    await expect(mermaid.parse(source)).resolves.toBeTruthy();
  });

  it('edits and deletes one note without touching other notes or source comments', () => {
    const source = updateNote(updateNote(`${diagram}%% Keep this comment\n`, note), {
      ...note,
      id: 'note-2',
    });
    const edited = updateNote(source, { ...note, text: 'Updated' });
    expect(readNotes(edited).find((n) => n.id === note.id)?.text).toBe('Updated');
    expect(readNotes(edited)).toHaveLength(2);
    const removed = updateNote(edited, note, true);
    expect(readNotes(removed).map((n) => n.id)).toEqual(['note-2']);
    expect(removed).toContain('%% Keep this comment');
  });

  it('ignores malformed metadata and preserves it when adding notes', () => {
    const source = `${diagram}%% @mermaid-desktop-note {broken}\n`;
    expect(readNotes(source)).toEqual([]);
    expect(updateNote(source, note)).toContain('%% @mermaid-desktop-note {broken}');
  });

  it('renders note text as SVG text and expands the canvas to include it', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    Object.defineProperty(svg, 'viewBox', {
      value: { baseVal: { x: 0, y: 0, width: 400, height: 100 } },
    });
    renderNotes(
      svg,
      updateNote(diagram, { ...note, text: '<script>alert(1)</script>\nReview & approve' })
    );
    expect(svg.querySelector('script')).toBeNull();
    expect(svg.querySelector('[data-note-id="note-1"]')).not.toBeNull();
    expect(svg.textContent).toContain('<script>alert(1)</script>');
    expect(svg.textContent).toContain('Review & approve');
    expect(Number(svg.getAttribute('height'))).toBeGreaterThan(100);
  });
});
