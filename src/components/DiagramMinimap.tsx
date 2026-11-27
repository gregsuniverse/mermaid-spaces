import { Scan } from 'lucide-react';
import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { CanvasRegion, CanvasView } from '../hooks/useCanvasTransform';
import type { MermaidStatus } from '../hooks/useMermaid';

interface Props {
  containerRef: RefObject<HTMLDivElement | null>;
  view: CanvasView | null;
  status: MermaidStatus;
  dark: boolean;
  onCenter: (x: number, y: number) => void;
  onPan: (x: number, y: number) => void;
  onRegion: (region: CanvasRegion) => void;
}
const WIDTH = 162,
  HEIGHT = 123,
  PADDING = 5;
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
interface Point {
  x: number;
  y: number;
}
interface Gesture {
  pointerId: number;
  start: Point;
  current: Point;
  origin: Point;
  mode: 'pan' | 'region';
  moved: boolean;
}

export default function DiagramMinimap({
  containerRef,
  view,
  status,
  dark,
  onCenter,
  onPan,
  onRegion,
}: Props) {
  const [image, setImage] = useState('');
  const [selectRegion, setSelectRegion] = useState(false);
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (status.level !== 'success') return;
    const svg = containerRef.current?.querySelector('svg');
    if (!svg) {
      setImage('');
      return;
    }
    // A separate SVG image document isolates duplicate Mermaid IDs/CSS and
    // prevents a thumbnail from inheriting the main diagram's pan transform.
    const clone = svg.cloneNode(true) as SVGSVGElement;
    const box = svg.viewBox?.baseVal;
    if (!box || box.width <= 0 || box.height <= 0) {
      setImage('');
      return;
    }
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', `${box.width}`);
    clone.setAttribute('height', `${box.height}`);
    clone.style.position = 'static';
    clone.style.transform = 'none';
    clone.style.maxWidth = 'none';
    clone.style.width = '100%';
    clone.style.height = '100%';
    setImage(
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`
    );
    // Cancel a pending selection if a new diagram/theme replaces the SVG.
    gestureRef.current = null;
    setGesture(null);
  }, [containerRef, status]);

  if (
    !view ||
    !image ||
    view.width <= 0 ||
    view.height <= 0 ||
    view.viewportWidth <= 0 ||
    view.viewportHeight <= 0
  )
    return null;
  const outside =
    view.x < -0.5 ||
    view.y < -0.5 ||
    view.x + view.width * view.scale > view.viewportWidth + 0.5 ||
    view.y + view.height * view.scale > view.viewportHeight + 0.5;
  if (!outside && !gesture) return null;
  const ratio = Math.min((WIDTH - PADDING * 2) / view.width, (HEIGHT - PADDING * 2) / view.height);
  const offset = { x: (WIDTH - view.width * ratio) / 2, y: (HEIGHT - view.height * ratio) / 2 };
  const origin = { x: -view.x / view.scale, y: -view.y / view.scale };
  const left = clamp(origin.x, 0, view.width),
    top = clamp(origin.y, 0, view.height);
  const right = clamp(origin.x + view.viewportWidth / view.scale, 0, view.width);
  const bottom = clamp(origin.y + view.viewportHeight / view.scale, 0, view.height);
  function point(event: ReactPointerEvent<HTMLButtonElement>): Point {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: clamp(
        (((event.clientX - rect.left) * WIDTH) / Math.max(1, rect.width) - offset.x) / ratio,
        0,
        view?.width ?? 0
      ),
      y: clamp(
        (((event.clientY - rect.top) * HEIGHT) / Math.max(1, rect.height) - offset.y) / ratio,
        0,
        view?.height ?? 0
      ),
    };
  }
  function update(event: ReactPointerEvent<HTMLButtonElement>) {
    const previous = gestureRef.current;
    if (!previous || event.pointerId !== previous.pointerId) return null;
    const current = point(event);
    const moved =
      previous.moved ||
      Math.hypot(current.x - previous.start.x, current.y - previous.start.y) * ratio > 3;
    const next = { ...previous, current, moved };
    gestureRef.current = next;
    setGesture(next);
    if (next.mode === 'pan' && moved)
      onPan(next.origin.x + current.x - next.start.x, next.origin.y + current.y - next.start.y);
    return next;
  }
  function end(event: ReactPointerEvent<HTMLButtonElement>, cancel = false) {
    const final = cancel ? gestureRef.current : update(event);
    if (!final || final.pointerId !== event.pointerId) return;
    gestureRef.current = null;
    setGesture(null);
    if (event.currentTarget.hasPointerCapture?.(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    if (cancel) return;
    if (!final.moved) {
      onCenter(final.current.x, final.current.y);
      return;
    }
    if (final.mode === 'region') {
      const region = {
        x: Math.min(final.start.x, final.current.x),
        y: Math.min(final.start.y, final.current.y),
        width: Math.abs(final.current.x - final.start.x),
        height: Math.abs(final.current.y - final.start.y),
      };
      if (region.width * ratio >= 4 && region.height * ratio >= 4) onRegion(region);
      else onCenter(final.current.x, final.current.y);
    }
  }
  const selection =
    gesture?.mode === 'region' && gesture.moved
      ? {
          x: offset.x + Math.min(gesture.start.x, gesture.current.x) * ratio,
          y: offset.y + Math.min(gesture.start.y, gesture.current.y) * ratio,
          width: Math.abs(gesture.current.x - gesture.start.x) * ratio,
          height: Math.abs(gesture.current.y - gesture.start.y) * ratio,
        }
      : null;
  return (
    <div
      className={`absolute bottom-12 right-3 z-20 overflow-hidden rounded-lg border shadow-sm ${dark ? 'border-slate-600 bg-slate-800 text-slate-200' : 'border-slate-300 bg-white text-slate-700'}`}
    >
      <div className="flex items-center justify-between px-2 py-0.5">
        <span className="text-[10px]">Overview</span>
        <button
          type="button"
          title="Select a zoom region anywhere in the overview"
          aria-label="Select minimap zoom region"
          aria-pressed={selectRegion}
          onClick={() => setSelectRegion((value) => !value)}
          className={`rounded p-0.5 ${selectRegion ? 'bg-blue-500/30 text-blue-500' : ''}`}
        >
          <Scan size={13} />
        </button>
      </div>
      <button
        ref={buttonRef}
        type="button"
        aria-label="Diagram minimap"
        title="Click to center. Drag the blue viewport to pan; drag elsewhere to zoom. Enable region selection to draw anywhere. Arrow keys pan; Enter centers the diagram; Escape cancels selection."
        className={`relative block touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${selectRegion ? 'cursor-crosshair' : 'cursor-pointer'}`}
        style={{ width: WIDTH, height: HEIGHT }}
        onClick={(event) => {
          if (event.detail === 0) onCenter(view.width / 2, view.height / 2);
        }}
        onPointerDown={(event) => {
          if (event.button !== 0 || gestureRef.current) return;
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.focus();
          const start = point(event);
          const hit = start.x >= left && start.x <= right && start.y >= top && start.y <= bottom;
          const next: Gesture = {
            pointerId: event.pointerId,
            start,
            current: start,
            origin,
            mode: hit && !selectRegion ? 'pan' : 'region',
            moved: false,
          };
          gestureRef.current = next;
          setGesture(next);
          event.currentTarget.setPointerCapture?.(event.pointerId);
        }}
        onPointerMove={(event) => {
          update(event);
        }}
        onPointerUp={(event) => end(event)}
        onPointerCancel={(event) => end(event, true)}
        onLostPointerCapture={() => {
          gestureRef.current = null;
          setGesture(null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            gestureRef.current = null;
            setGesture(null);
            return;
          }
          const dx = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
          const dy = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
          if (dx || dy) {
            event.preventDefault();
            onPan(
              origin.x + ((dx * view.viewportWidth) / view.scale) * 0.1,
              origin.y + ((dy * view.viewportHeight) / view.scale) * 0.1
            );
          }
        }}
      >
        <img
          alt=""
          draggable={false}
          src={image}
          className="pointer-events-none absolute"
          style={{
            left: offset.x,
            top: offset.y,
            width: view.width * ratio,
            height: view.height * ratio,
          }}
        />
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          width={WIDTH}
          height={HEIGHT}
        >
          {right > left && bottom > top && (
            <rect
              x={offset.x + left * ratio}
              y={offset.y + top * ratio}
              width={(right - left) * ratio}
              height={(bottom - top) * ratio}
              fill="#3b82f633"
              stroke={dark ? '#93c5fd' : '#2563eb'}
              strokeWidth={1.5}
            />
          )}
          {selection && (
            <rect
              {...selection}
              fill="#22c55e44"
              stroke={dark ? '#86efac' : '#15803d'}
              strokeWidth={1.5}
              strokeDasharray="3 2"
            />
          )}
        </svg>
      </button>
    </div>
  );
}
