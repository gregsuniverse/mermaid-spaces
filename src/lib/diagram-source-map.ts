export interface SourceRange {
  from: number;
  to: number;
  line: number;
}
interface Entry {
  range: SourceRange;
  label: string;
  key?: string;
  message?: boolean;
}
export interface SourceAnchor {
  element: Element;
  range: SourceRange;
  x: number;
  y: number;
}
export function normalizeLabel(value: string): string {
  return value
    .replace(/<br\s*\/?\s*>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/(?:&#|#)(\d+);/g, (_, n) =>
      Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : ''
    )
    .replace(
      /&(?:amp|lt|gt|quot|apos|nbsp);/g,
      (s) =>
        ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&nbsp;': ' ' })[
          s
        ] ?? s
    )
    .replace(/^["`]+|["`]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
export function sourceEntries(source: string): Entry[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n'),
    entries: Entry[] = [];
  let offset = 0;
  lines.forEach((line, index) => {
    const range = { from: offset, to: offset + line.length, line: index + 1 };
    offset += line.length + 1;
    if (/^\s*%%/.test(line)) return;
    const participant = line.match(/^\s*(?:participant|actor)\s+([\w.-]+)(?:\s+as\s+(.+))?/);
    if (participant) {
      entries.push({
        range,
        key: participant[1],
        label: normalizeLabel(participant[2] ?? participant[1]),
      });
      return;
    }
    const message = line.match(/^\s*[^:\n]*(?:->|-->|-x|-\)|<<|>>)[^:\n]*:\s*(.+)$/);
    if (message) {
      entries.push({ range, label: normalizeLabel(message[1]), message: true });
      return;
    }
    const note = line.match(/^\s*Note\s+[^:]+:\s*(.+)$/i);
    if (note) {
      entries.push({ range, label: normalizeLabel(note[1]) });
      return;
    }
    const block = line.match(/^\s*(?:(?:class|state|subgraph)\s+)?([\w.-]+)\s*\{\s*$/);
    if (block) {
      let end = index + 1;
      for (; end < lines.length; end++) if (/^\s*\}\s*$/.test(lines[end])) break;
      const to = range.from + lines.slice(index, Math.min(end + 1, lines.length)).join('\n').length;
      entries.push({ range: { ...range, to }, key: block[1], label: block[1] });
    }
    const nodes =
      /(?:^|[\s;&>])([A-Za-z_][\w-]*)\s*(?:\[\[?|\(\(?|\{)\s*(?:"([^"]+)"|([^\]\)}\n]+))/g;
    for (const match of line.matchAll(nodes))
      entries.push({ range, key: match[1], label: normalizeLabel(match[2] ?? match[3]) });
    const state = line.match(/^\s*state\s+"([^"]+)"\s+as\s+([\w.-]+)/);
    if (state) entries.push({ range, key: state[2], label: normalizeLabel(state[1]) });
    const edge = line.match(/\|([^|]+)\|/);
    if (edge) entries.push({ range, label: normalizeLabel(edge[1]) });
  });
  return entries;
}
export function mapDiagramSource(svg: SVGSVGElement, source: string): SourceAnchor[] {
  const entries = sourceEntries(source),
    root = svg.getBoundingClientRect();
  const candidates = new Map<string, Entry[]>();
  for (const entry of entries) {
    const list = candidates.get(entry.label) ?? [];
    list.push(entry);
    candidates.set(entry.label, list);
  }
  const labels = Array.from(svg.querySelectorAll('text, .nodeLabel')).filter(
    (el) =>
      !el.closest('[data-note-id], [data-drawing-id]') && !el.querySelector('text, .nodeLabel')
  );
  const messageLabels = Array.from(svg.querySelectorAll('.messageText'));
  const messageCounts = new Map<string, number>();
  const messageUsed = new Map<string, number>();
  for (const element of messageLabels) {
    const label = normalizeLabel(element.textContent ?? '');
    messageCounts.set(label, (messageCounts.get(label) ?? 0) + 1);
  }
  const anchors: SourceAnchor[] = [];
  for (const element of labels) {
    const label = normalizeLabel(element.textContent ?? '');
    if (!label) continue;
    const node = element.closest(
      'g.node, g.actor, g[name], g[data-id], g[class*=classGroup], g[id^=classId-]'
    );
    const id =
      node?.getAttribute('data-id') ||
      node?.getAttribute('name') ||
      node?.id ||
      element.getAttribute('name');
    const rendererKey =
      id && /^(flowchart-|classId-)/.test(id)
        ? id.replace(/^(flowchart-|classId-)/, '').replace(/-\d+$/, '')
        : id;
    let found = id
      ? (entries.find((entry) => entry.key === id) ??
        entries.find((entry) => entry.key === rendererKey))
      : undefined;
    const matches = candidates.get(label) ?? [];
    if (!found && matches.length === 1) found = matches[0];
    if (
      !found &&
      element.matches('.messageText') &&
      matches.every((e) => e.message) &&
      matches.length === messageCounts.get(label)
    ) {
      const used = messageUsed.get(label) ?? 0;
      found = matches[used];
      messageUsed.set(label, used + 1);
    }
    if (!found) continue;
    const box = element.getBoundingClientRect();
    const x = root.width > 0 ? (box.x + box.width / 2 - root.x) / root.width : 0;
    const y = root.height > 0 ? (box.y + box.height / 2 - root.y) / root.height : 0;
    anchors.push({ element: node ?? element, range: found.range, x, y });
    if (node) anchors.push({ element, range: found.range, x, y });
  }
  const arrows = Array.from(svg.querySelectorAll('.messageLine0, .messageLine1'));
  if (arrows.length === messageLabels.length)
    arrows.forEach((element, i) => {
      const anchor = anchors.find((a) => a.element === messageLabels[i]);
      if (anchor) anchors.push({ ...anchor, element });
    });
  return anchors;
}
export function clickedSource(target: Element, anchors: SourceAnchor[]): SourceRange | null {
  for (let element: Element | null = target; element; element = element.parentElement) {
    const match = anchors.find((a) => a.element === element);
    if (match) return match.range;
  }
  return null;
}
export function nearestSource(
  anchors: SourceAnchor[],
  view: {
    x: number;
    y: number;
    scale: number;
    width: number;
    height: number;
    viewportWidth: number;
    viewportHeight: number;
  }
): SourceRange | null {
  let best: SourceRange | null = null,
    distance = Infinity;
  for (const anchor of anchors) {
    const x = view.x + anchor.x * view.width * view.scale,
      y = view.y + anchor.y * view.height * view.scale;
    if (x < 0 || y < 0 || x > view.viewportWidth || y > view.viewportHeight) continue;
    const d = (x - view.viewportWidth / 2) ** 2 + (y - view.viewportHeight / 2) ** 2;
    if (d < distance) {
      distance = d;
      best = anchor.range;
    }
  }
  return best;
}
