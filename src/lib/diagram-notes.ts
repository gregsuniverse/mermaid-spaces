export interface DiagramNote {
  id: string;
  x: number;
  y: number;
  anchor: string;
  text: string;
}

const PREFIX = '%% @mermaid-desktop-note ';

export function readNotes(source: string): DiagramNote[] {
  const notes: DiagramNote[] = [];
  for (const line of source.split('\n')) {
    if (!line.startsWith(PREFIX)) continue;
    try {
      const note = JSON.parse(line.slice(PREFIX.length));
      if (
        typeof note.id === 'string' &&
        Number.isFinite(note.x) &&
        Number.isFinite(note.y) &&
        typeof note.anchor === 'string' &&
        typeof note.text === 'string'
      )
        notes.push(note);
    } catch {
      /* Leave malformed metadata untouched in the source. */
    }
  }
  return notes;
}

export function updateNote(source: string, note: DiagramNote, remove = false): string {
  const lines = source.split('\n').filter((line) => {
    if (!line.startsWith(PREFIX)) return true;
    try {
      return JSON.parse(line.slice(PREFIX.length)).id !== note.id;
    } catch {
      return true;
    }
  });
  const updated = lines.join('\n');
  return remove ? updated : `${updated.replace(/\n*$/, '')}\n${PREFIX}${JSON.stringify(note)}\n`;
}

/** Add SVG-only annotations so preview, SVG and PNG exports agree. */
export function renderNotes(svg: SVGSVGElement, source: string): void {
  const notes = readNotes(source);
  if (!notes.length) return;
  const ns = 'http://www.w3.org/2000/svg';
  const vb = svg.viewBox.baseVal;
  let minX = vb.x,
    minY = vb.y,
    right = vb.x + vb.width;
  let bottom = vb.y + vb.height;
  const labels = Array.from(svg.querySelectorAll('text, .nodeLabel'));
  const make = (tag: string, attrs: Record<string, string>, text?: string) => {
    const el = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    if (text !== undefined) el.textContent = text;
    return el;
  };
  for (const note of notes) {
    let { x, y } = note;
    const anchor = note.anchor && labels.find((el) => el.textContent?.trim() === note.anchor);
    if (anchor) {
      const box = anchor.getBoundingClientRect();
      const matrix = svg.getScreenCTM();
      if (matrix) {
        const p = new DOMPoint(box.x + box.width / 2, box.y + box.height / 2).matrixTransform(
          matrix.inverse()
        );
        x = p.x;
        y = p.y;
      }
    }
    const width = Math.max(80, Math.min(260, vb.width - 24));
    const bx = Math.max(vb.x + 8, Math.min(x + 16, vb.x + vb.width - width - 8));
    const by = y + 20;
    const lines: string[] = [];
    for (const line of note.text.split('\n')) {
      // Wrap by characters, including long unbroken URLs/words.
      const count = Math.max(8, Math.floor((width - 20) / 7));
      lines.push(...(line.match(new RegExp(`.{1,${count}}`, 'gu')) ?? ['']));
    }
    const height = lines.length * 18 + 20;
    const group = make('g', {
      'data-note-id': note.id,
      cursor: 'pointer',
      'aria-label': `Note: ${note.text}`,
    });
    group.append(
      make('line', {
        x1: `${x}`,
        y1: `${y}`,
        x2: `${bx}`,
        y2: `${by}`,
        stroke: '#b7791f',
        'stroke-width': '1.5',
      })
    );
    group.append(make('circle', { cx: `${x}`, cy: `${y}`, r: '4', fill: '#fbbf24' }));
    group.append(
      make('rect', {
        x: `${bx}`,
        y: `${by}`,
        width: `${width}`,
        height: `${height}`,
        rx: '6',
        fill: '#fef3c7',
        stroke: '#b7791f',
      })
    );
    const text = make('text', {
      fill: '#422006',
      style: 'fill:#422006;font-size:12px;font-family:sans-serif',
    });
    lines.forEach((line, i) =>
      text.append(
        make('tspan', { x: `${bx + 10}`, y: `${by + 22 + i * 18}`, fill: '#422006' }, line)
      )
    );
    group.append(text);
    svg.append(group);
    minX = Math.min(minX, x - 6, bx - 6);
    minY = Math.min(minY, y - 6, by - 6);
    right = Math.max(right, x + 6, bx + width + 6);
    bottom = Math.max(bottom, y + 6, by + height + 12);
  }
  const height = bottom - minY;
  svg.setAttribute('viewBox', `${minX} ${minY} ${right - minX} ${height}`);
  svg.setAttribute('width', `${right - minX}`);
  svg.setAttribute('height', `${height}`);
}
