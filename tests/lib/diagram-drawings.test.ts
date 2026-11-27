// @vitest-environment jsdom
import mermaid from 'mermaid';
import { describe, expect, it } from 'vitest';
import {
  createDrawingElement,
  type DiagramDrawing,
  readDrawings,
  renderDrawings,
  updateDrawing,
} from '../../src/lib/diagram-drawings';

const drawing: DiagramDrawing = {
  id: 'test',
  tool: 'rectangle',
  points: [
    { x: 20, y: 30 },
    { x: 80, y: 90 },
  ],
  color: '#60a5fa',
  width: 3,
};
const source = 'flowchart LR\nA-->B\n';
describe('drawing annotations', () => {
  it('round trips .mmd metadata without changing Mermaid syntax, and removes only the requested mark', async () => {
    const both = updateDrawing(updateDrawing(source, drawing), {
      ...drawing,
      id: 'second',
      tool: 'arrow',
    });
    expect(readDrawings(both)).toHaveLength(2);
    await expect(mermaid.parse(both)).resolves.toBeTruthy();
    expect(readDrawings(updateDrawing(both, drawing, true)).map((d) => d.id)).toEqual(['second']);
    expect(updateDrawing(both, drawing, true)).toContain(source.trim());
  });
  it('renders each tool as SVG and expands bounds for marks outside the diagram', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    Object.defineProperty(svg, 'viewBox', {
      value: { baseVal: { x: 0, y: 0, width: 100, height: 100 } },
    });
    let text = source;
    for (const tool of ['rectangle', 'arrow', 'highlighter'] as const)
      text = updateDrawing(text, {
        ...drawing,
        id: tool,
        tool,
        points: [
          { x: -30, y: -20 },
          { x: 120, y: 130 },
        ],
      });
    renderDrawings(svg, text);
    expect(svg.querySelectorAll('[data-drawing-id]')).toHaveLength(3);
    expect(svg.querySelector('polygon')).not.toBeNull();
    expect(svg.querySelector('polyline')?.getAttribute('stroke-opacity')).toBe('.35');
    const bounds = svg.getAttribute('viewBox')?.split(' ').map(Number) ?? [];
    expect(bounds[0]).toBeLessThan(-30);
    expect(bounds[1]).toBeLessThan(-20);
    expect(Number(svg.getAttribute('height'))).toBeGreaterThan(150);
  });
  it('ignores malformed or unsafe metadata and renders no raw HTML', () => {
    const bad = `${source}%% @mermaid-spaces-drawing ${JSON.stringify({ ...drawing, color: 'url(https://example.com)' })}\n%% @mermaid-spaces-drawing {broken}\n`;
    expect(readDrawings(bad)).toEqual([]);
    expect(createDrawingElement({ ...drawing, id: '<script>' }).querySelector('script')).toBeNull();
  });
});

it('persists an area highlight as a filled rectangle without the temporary dashed outline', () => {
  const area: DiagramDrawing = { ...drawing, tool: 'highlighter', highlightMode: 'area' };
  const restored = readDrawings(updateDrawing(source, area))[0];
  expect(restored.highlightMode).toBe('area');
  const rect = createDrawingElement(restored).querySelector('rect');
  expect(rect?.getAttribute('fill')).toBe(area.color);
  expect(rect?.getAttribute('fill-opacity')).toBe('.35');
  expect(rect?.getAttribute('stroke')).toBe('none');
  expect(rect?.hasAttribute('stroke-dasharray')).toBe(false);
  expect(rect?.getAttribute('pointer-events')).toBe('all');
});
