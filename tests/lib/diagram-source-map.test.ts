// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  clickedSource,
  mapDiagramSource,
  nearestSource,
  normalizeLabel,
  sourceEntries,
} from '../../src/lib/diagram-source-map';

function diagram(markup: string) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.innerHTML = markup;
  svg.getBoundingClientRect = () => ({ x: 0, y: 0, width: 1000, height: 1000 }) as DOMRect;
  Array.from(svg.querySelectorAll('text')).forEach((text, i) => {
    text.getBoundingClientRect = () =>
      ({ x: 100, y: 100 + i * 200, width: 100, height: 40 }) as DOMRect;
  });
  return svg;
}
describe('rendered source mapping', () => {
  it('uses exact node IDs to disambiguate labels and hyphenated node names', () => {
    const source = 'flowchart TD\nA[Same]\nB[Same]\nA-long[Other]';
    const svg = diagram(
      '<g class="node" id="flowchart-A-0"><rect/><text>Same</text></g><g class="node" id="flowchart-B-1"><rect/><text>Same</text></g><g class="node" id="flowchart-A-long-2"><rect/><text>Other</text></g>'
    );
    const map = mapDiagramSource(svg, source);
    expect(clickedSource(svg.querySelector('#flowchart-B-1 rect') as Element, map)?.line).toBe(3);
    expect(clickedSource(svg.querySelector('#flowchart-A-long-2 rect') as Element, map)?.line).toBe(
      4
    );
  });
  it('maps duplicate sequence messages in order, including their arrows', () => {
    const source = 'sequenceDiagram\nparticipant UI\nUI->>UI: Retry\nUI->>UI: Retry';
    const svg = diagram(
      '<text class="messageText">Retry</text><path class="messageLine0"/><text class="messageText">Retry</text><path class="messageLine1"/>'
    );
    const map = mapDiagramSource(svg, source);
    expect(clickedSource(svg.querySelector('.messageLine0') as Element, map)?.line).toBe(3);
    expect(clickedSource(svg.querySelector('.messageLine1') as Element, map)?.line).toBe(4);
  });
  it('does not guess between ambiguous unlabelled render IDs', () => {
    const svg = diagram('<text>Same</text>');
    expect(mapDiagramSource(svg, 'flowchart TD\nA[Same]\nB[Same]')).toHaveLength(0);
  });
  it('highlights a declaration block and normalizes CRLF offsets', () => {
    const source = 'classDiagram\r\nclass User {\r\n  +name: String\r\n}\r\n';
    const entry = sourceEntries(source).find((e) => e.key === 'User');
    expect(entry?.range.from).toBe('classDiagram\n'.length);
    expect(source.replace(/\r/g, '').slice(entry?.range.from, entry?.range.to)).toBe(
      'class User {\n  +name: String\n}'
    );
    expect(normalizeLabel('"First<br/>second#59; step"')).toBe('First second; step');
  });
  it('follows the mapped label closest to the viewport center, ignoring offscreen labels', () => {
    const svg = diagram('<text>First</text><text>Second</text>');
    const anchors = mapDiagramSource(svg, 'sequenceDiagram\nUI->>API: First\nUI->>API: Second');
    expect(
      nearestSource(anchors, {
        x: 0,
        y: -200,
        width: 1000,
        height: 1000,
        scale: 1,
        viewportWidth: 300,
        viewportHeight: 240,
      })?.line
    ).toBe(3);
  });
});

it('maps sequence participant shapes using the renderer actor name', () => {
  const svg = diagram('<g class="actor actor-top" name="UI"><rect/><text>Preview UI</text></g>');
  const anchors = mapDiagramSource(svg, 'sequenceDiagram\nparticipant UI as Preview UI');
  expect(clickedSource(svg.querySelector('rect') as Element, anchors)?.line).toBe(2);
});
