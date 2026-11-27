export interface DrawingPoint {
  x: number;
  y: number;
}
export type DrawingTool = 'rectangle' | 'arrow' | 'highlighter';
export interface DiagramDrawing {
  id: string;
  tool: DrawingTool;
  points: DrawingPoint[];
  color: string;
  width: number;
  highlightMode?: 'line' | 'area';
}
const PREFIX = '%% @mermaid-spaces-drawing ';
export function readDrawings(source: string): DiagramDrawing[] {
  const result: DiagramDrawing[] = [];
  for (const line of source.split('\n')) {
    if (!line.startsWith(PREFIX)) continue;
    try {
      const d = JSON.parse(line.slice(PREFIX.length));
      if (
        typeof d.id === 'string' &&
        d.id.length <= 120 &&
        ['rectangle', 'arrow', 'highlighter'].includes(d.tool) &&
        (d.highlightMode === undefined ||
          (d.tool === 'highlighter' && ['line', 'area'].includes(d.highlightMode))) &&
        /^#[0-9a-f]{6}$/i.test(d.color) &&
        Number.isFinite(d.width) &&
        d.width > 0 &&
        d.width <= 1000 &&
        Array.isArray(d.points) &&
        d.points.length >= 2 &&
        d.points.length <= 4000 &&
        d.points.every(
          (p: DrawingPoint) =>
            p &&
            Number.isFinite(p.x) &&
            Number.isFinite(p.y) &&
            Math.abs(p.x) <= 1e7 &&
            Math.abs(p.y) <= 1e7
        )
      )
        result.push(d);
    } catch {
      /* Preserve malformed or future annotation metadata as plain source comments. */
    }
  }
  return result;
}
export function updateDrawing(source: string, drawing: DiagramDrawing, remove = false): string {
  const sourceLines = source.split('\n').filter((line) => {
    if (!line.startsWith(PREFIX)) return true;
    try {
      return JSON.parse(line.slice(PREFIX.length)).id !== drawing.id;
    } catch {
      return true;
    }
  });
  const text = sourceLines.join('\n');
  return remove ? text : `${text.replace(/\n*$/, '')}\n${PREFIX}${JSON.stringify(drawing)}\n`;
}
export function createDrawingElement(drawing: DiagramDrawing, preview = false): SVGGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const group = document.createElementNS(ns, 'g');
  group.setAttribute('data-drawing-id', drawing.id);
  const make = (name: string, attributes: Record<string, string>) => {
    const el = document.createElementNS(ns, name);
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
    return el;
  };
  const a = drawing.points[0],
    b = drawing.points[drawing.points.length - 1];
  const stroke = {
    stroke: drawing.color,
    'stroke-width': `${drawing.width}`,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    fill: 'none',
    'pointer-events': 'stroke',
  };
  if (drawing.tool === 'rectangle' || drawing.highlightMode === 'area') {
    group.append(
      make('rect', {
        ...stroke,
        ...(drawing.highlightMode === 'area'
          ? preview
            ? {
                'stroke-width': `${drawing.width / 6}`,
                'stroke-dasharray': `${drawing.width / 3} ${drawing.width / 3}`,
              }
            : {
                fill: drawing.color,
                'fill-opacity': '.35',
                stroke: 'none',
                'pointer-events': 'all',
              }
          : {}),
        x: `${Math.min(a.x, b.x)}`,
        y: `${Math.min(a.y, b.y)}`,
        width: `${Math.abs(b.x - a.x)}`,
        height: `${Math.abs(b.y - a.y)}`,
      })
    );
  } else if (drawing.tool === 'arrow') {
    group.append(
      make('line', { ...stroke, x1: `${a.x}`, y1: `${a.y}`, x2: `${b.x}`, y2: `${b.y}` })
    );
    const angle = Math.atan2(b.y - a.y, b.x - a.x),
      length = drawing.width * 5;
    const left = {
      x: b.x - length * Math.cos(angle - 0.45),
      y: b.y - length * Math.sin(angle - 0.45),
    };
    const right = {
      x: b.x - length * Math.cos(angle + 0.45),
      y: b.y - length * Math.sin(angle + 0.45),
    };
    group.append(
      make('polygon', {
        points: `${b.x},${b.y} ${left.x},${left.y} ${right.x},${right.y}`,
        fill: drawing.color,
      })
    );
  } else {
    group.append(
      make('polyline', {
        ...stroke,
        points: drawing.points.map((p) => `${p.x},${p.y}`).join(' '),
        'stroke-opacity': '.35',
      })
    );
  }
  return group;
}
export function renderDrawings(svg: SVGSVGElement, source: string): void {
  const drawings = readDrawings(source);
  if (!drawings.length) return;
  const vb = svg.viewBox.baseVal;
  let left = vb.x,
    top = vb.y,
    right = vb.x + vb.width,
    bottom = vb.y + vb.height;
  for (const drawing of drawings) {
    svg.append(createDrawingElement(drawing));
    const padding = drawing.width * 6;
    for (const p of drawing.points) {
      left = Math.min(left, p.x - padding);
      top = Math.min(top, p.y - padding);
      right = Math.max(right, p.x + padding);
      bottom = Math.max(bottom, p.y + padding);
    }
  }
  svg.setAttribute('viewBox', `${left} ${top} ${right - left} ${bottom - top}`);
  svg.setAttribute('width', `${right - left}`);
  svg.setAttribute('height', `${bottom - top}`);
}
