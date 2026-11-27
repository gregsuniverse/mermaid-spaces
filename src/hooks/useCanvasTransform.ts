import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import type { DiagramView } from './useSettings';

// ── Constants ───────────────────────────────────────────

const ZOOM_MIN = 0.1;
const ZOOM_MAX = 10;
const ZOOM_STEP = 0.25;

// ── Types ───────────────────────────────────────────────

export type ScrollMode = 'zoom' | 'vertical' | 'horizontal';

interface Transform {
  x: number;
  y: number;
  scale: number;
}

// ── Helpers ─────────────────────────────────────────────

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Read the natural (unscaled) dimensions of a freshly-rendered element.
 * For SVGs, reads width/height attributes or viewBox to avoid depending on CSS layout.
 * Falls back to getBoundingClientRect for non-SVG elements.
 * Must be called on a fresh element before any scaling is applied.
 */
function readNaturalSize(el: Element): { width: number; height: number } | null {
  if (el instanceof SVGSVGElement) {
    const w = el.width.baseVal.value;
    const h = el.height.baseVal.value;
    if (w > 0 && h > 0) return { width: w, height: h };

    const vb = el.viewBox.baseVal;
    if (vb.width > 0 && vb.height > 0) return { width: vb.width, height: vb.height };
  }

  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  return { width: rect.width, height: rect.height };
}

// ── Hook ────────────────────────────────────────────────

export function useCanvasTransform(
  containerRef: RefObject<HTMLDivElement | null>,
  /** Which framing a re-rendered diagram returns to. */
  defaultView: DiagramView = 'fit'
) {
  const tRef = useRef<Transform>({ x: 0, y: 0, scale: 1 });
  const [displayScale, setDisplayScale] = useState(1);
  const [scrollMode, setScrollMode] = useState<ScrollMode>('zoom');
  const dragRef = useRef({ active: false, lastX: 0, lastY: 0 });
  const rafRef = useRef(0);
  const naturalElementRef = useRef<Element | null>(null);
  const naturalSizeRef = useRef<{ width: number; height: number } | null>(null);

  const getContent = useCallback(
    () => containerRef.current?.firstElementChild as HTMLElement | SVGSVGElement | null,
    [containerRef]
  );

  // ── Apply transform to DOM ─────────────────────

  const applyTransform = useCallback(() => {
    const el = getContent();
    if (!el) return;
    const { x, y, scale } = tRef.current;
    const nat = naturalSizeRef.current;

    if (el instanceof SVGSVGElement && nat) {
      // Scale via SVG attributes → browser renders vectors at display resolution.
      // CSS translate-only for panning → compositor-friendly, no rasterization artifacts.
      // Position absolute → SVG doesn't affect flex layout when dimensions change.
      el.setAttribute('width', `${nat.width * scale}`);
      el.setAttribute('height', `${nat.height * scale}`);
      el.style.maxWidth = 'none';
      el.style.position = 'absolute';
      el.style.transform = `translate(${x}px, ${y}px)`;
    } else {
      el.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    }

    el.style.transformOrigin = '0 0';
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      setDisplayScale(tRef.current.scale);
    });
  }, [getContent]);

  // ── Centering helper ───────────────────────────

  const centerContent = useCallback(() => {
    const container = containerRef.current;
    if (!container || !naturalSizeRef.current) return;
    const { width, height } = naturalSizeRef.current;
    const t = tRef.current;
    t.x = (container.clientWidth - width * t.scale) / 2;
    t.y = (container.clientHeight - height * t.scale) / 2;
    applyTransform();
  }, [containerRef, applyTransform]);

  // ── Zoom by step (for toolbar buttons) ─────────

  const zoomByStep = useCallback(
    (step: number) => {
      const container = containerRef.current;
      if (!container) return;
      const t = tRef.current;
      const cx = container.clientWidth / 2;
      const cy = container.clientHeight / 2;
      const newScale = clamp(t.scale + step, ZOOM_MIN, ZOOM_MAX);
      const ratio = newScale / t.scale;
      t.x = cx - ratio * (cx - t.x);
      t.y = cy - ratio * (cy - t.y);
      t.scale = newScale;
      applyTransform();
    },
    [containerRef, applyTransform]
  );

  const zoomIn = useCallback(() => zoomByStep(ZOOM_STEP), [zoomByStep]);
  const zoomOut = useCallback(() => zoomByStep(-ZOOM_STEP), [zoomByStep]);

  const resetView = useCallback(() => {
    tRef.current.scale = 1;
    centerContent();
  }, [centerContent]);

  const fitToViewport = useCallback(() => {
    const container = containerRef.current;
    if (!container || !naturalSizeRef.current) return;
    const { width, height } = naturalSizeRef.current;

    const padding = 64; // 32px visual margin each side
    const availW = container.clientWidth - padding;
    const availH = container.clientHeight - padding;
    const scale = clamp(
      Math.round(Math.min(availW / width, availH / height) * 100) / 100,
      ZOOM_MIN,
      ZOOM_MAX
    );

    const t = tRef.current;
    t.scale = scale;
    t.x = (container.clientWidth - width * scale) / 2;
    t.y = (container.clientHeight - height * scale) / 2;
    applyTransform();
  }, [containerRef, applyTransform]);

  const fitToWidth = useCallback(() => {
    const container = containerRef.current;
    const size = naturalSizeRef.current;
    if (!container || !size) return;
    const scale = clamp((container.clientWidth - 64) / size.width, ZOOM_MIN, ZOOM_MAX);
    tRef.current = {
      scale,
      x: (container.clientWidth - size.width * scale) / 2,
      y: 32,
    };
    applyTransform();
  }, [containerRef, applyTransform]);

  // ── Wheel zoom (cursor-anchored, smooth) ───────

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const t = tRef.current;
      const mode = e.ctrlKey ? 'horizontal' : e.shiftKey ? 'vertical' : scrollMode;
      // Browsers may remap Shift+wheel onto deltaX. Use the dominant axis
      // for constrained panning and normalize line/page-based mouse wheels.
      const unit =
        e.deltaMode === 1
          ? 16
          : e.deltaMode === 2
            ? mode === 'horizontal'
              ? container.clientWidth
              : container.clientHeight
            : 1;
      const delta = (Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * unit;
      if (mode !== 'zoom') {
        if (mode === 'horizontal') t.x -= delta;
        else t.y -= delta;
        applyTransform();
        return;
      }
      const rect = container.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      const factor = Math.pow(0.999, e.deltaY * unit);
      const newScale = clamp(t.scale * factor, ZOOM_MIN, ZOOM_MAX);
      const ratio = newScale / t.scale;

      t.x = mx - ratio * (mx - t.x);
      t.y = my - ratio * (my - t.y);
      t.scale = newScale;
      applyTransform();
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => container.removeEventListener('wheel', handleWheel);
  }, [containerRef, applyTransform, scrollMode]);

  // ── Drag-to-pan ────────────────────────────────

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
      container.style.cursor = 'grabbing';
      container.style.userSelect = 'none';
      e.preventDefault();
    };

    const handleMove = (e: MouseEvent) => {
      const d = dragRef.current;
      if (!d.active) return;
      const t = tRef.current;
      t.x += e.clientX - d.lastX;
      t.y += e.clientY - d.lastY;
      d.lastX = e.clientX;
      d.lastY = e.clientY;
      applyTransform();
    };

    const handleUp = () => {
      if (!dragRef.current.active) return;
      dragRef.current.active = false;
      container.style.cursor = '';
      container.style.userSelect = '';
    };

    container.addEventListener('mousedown', handleDown);
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      container.removeEventListener('mousedown', handleDown);
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [containerRef, applyTransform]);

  // New source uses the preferred framing; a theme-only render keeps the
  // current zoom and translation on the replacement SVG.

  const reapplyTransform = useCallback(
    (preserveView = false) => {
      const el = getContent();
      if (!el) return;
      // Capture natural size from the fresh SVG before any scaling is applied
      if (el !== naturalElementRef.current) {
        naturalSizeRef.current = readNaturalSize(el);
        naturalElementRef.current = el;
      }
      if (preserveView) {
        applyTransform();
        return;
      }
      if (defaultView === 'width') {
        fitToWidth();
        return;
      }
      if (defaultView === 'actual') {
        resetView();
        return;
      }
      fitToViewport();
    },
    [getContent, applyTransform, fitToViewport, fitToWidth, resetView, defaultView]
  );

  // Cleanup RAF on unmount
  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  return {
    scrollMode,
    setScrollMode,
    displayScale,
    zoomIn,
    zoomOut,
    resetView,
    fitToViewport,
    fitToWidth,
    reapplyTransform,
  };
}
