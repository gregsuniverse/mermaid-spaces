import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
} from 'react';
import {
  createDrawingElement,
  type DiagramDrawing,
  type DrawingPoint,
  type DrawingTool,
  updateDrawing,
} from '../lib/diagram-drawings';

interface Gesture {
  drawing: DiagramDrawing;
  source: string;
  start: { x: number; y: number };
  pointerId: number;
  element: SVGGElement;
}
export function useDiagramDrawing(
  containerRef: RefObject<HTMLDivElement | null>,
  source: string,
  tool: DrawingTool | null,
  onChange?: (source: string) => void
) {
  const gesture = useRef<Gesture | null>(null);
  const cancel = useCallback(() => {
    gesture.current?.element.remove();
    gesture.current = null;
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Replacing source or tools invalidates an in-progress gesture.
  useEffect(() => {
    cancel();
    return cancel;
  }, [source, tool, cancel]);
  const point = (event: ReactPointerEvent<HTMLElement>): DrawingPoint | null => {
    const matrix = containerRef.current?.querySelector('svg')?.getScreenCTM();
    if (!matrix) return null;
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return { x: p.x, y: p.y };
  };
  function move(event: ReactPointerEvent<HTMLElement>) {
    const g = gesture.current;
    if (!g || g.pointerId !== event.pointerId) return;
    const p = point(event);
    if (!p) return;
    if (g.drawing.tool === 'highlighter' && !g.drawing.highlightMode) {
      const last = g.drawing.points[g.drawing.points.length - 1];
      if (Math.hypot(p.x - last.x, p.y - last.y) > g.drawing.width / 8) {
        if (g.drawing.points.length >= 4000)
          g.drawing.points = g.drawing.points.filter((_, i) => i % 2 === 0);
        g.drawing.points.push(p);
      }
    } else g.drawing.points = [g.drawing.points[0], p];
    const next = createDrawingElement(g.drawing, true);
    next.setAttribute('data-drawing-preview', 'true');
    g.element.replaceWith(next);
    g.element = next;
  }
  return {
    cancel,
    onPointerDownCapture(event: ReactPointerEvent<HTMLElement>) {
      if (!tool || !onChange || event.button !== 0 || gesture.current) return;
      const svg = containerRef.current?.querySelector('svg'),
        p = point(event);
      if (!svg || !p) return;
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      const matrix = svg.getScreenCTM();
      const scale = matrix ? Math.hypot(matrix.a, matrix.b) || 1 : 1;
      const drawing: DiagramDrawing = {
        id: crypto.randomUUID(),
        tool,
        ...(tool === 'highlighter' && (event.ctrlKey || event.shiftKey)
          ? { highlightMode: event.ctrlKey ? ('area' as const) : ('line' as const) }
          : {}),
        points: [p, p],
        color: tool === 'highlighter' ? '#facc15' : tool === 'arrow' ? '#f97316' : '#60a5fa',
        width: Math.max(0.2, Math.min(1000, (tool === 'highlighter' ? 18 : 3) / scale)),
      };
      const element = createDrawingElement(drawing, true);
      element.setAttribute('data-drawing-preview', 'true');
      svg.append(element);
      gesture.current = {
        drawing,
        element,
        source,
        start: { x: event.clientX, y: event.clientY },
        pointerId: event.pointerId,
      };
    },
    onPointerMoveCapture: move,
    onPointerUpCapture(event: ReactPointerEvent<HTMLElement>) {
      const g = gesture.current;
      if (!g || g.pointerId !== event.pointerId) return;
      move(event);
      cancel();
      if (event.currentTarget.hasPointerCapture?.(event.pointerId))
        event.currentTarget.releasePointerCapture(event.pointerId);
      if (
        source === g.source &&
        Math.hypot(event.clientX - g.start.x, event.clientY - g.start.y) >= 3
      )
        onChange?.(updateDrawing(source, g.drawing));
    },
    onPointerCancelCapture: cancel,
    onLostPointerCapture: cancel,
  };
}
