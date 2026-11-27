// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCanvasTransform } from '../../src/hooks/useCanvasTransform';

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
    fn(0);
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

function setup() {
  const container = document.createElement('div');
  Object.defineProperties(container, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  const content = document.createElement('div');
  content.getBoundingClientRect = () => ({ width: 200, height: 100 }) as DOMRect;
  container.append(content);
  const hook = renderHook(() => useCanvasTransform({ current: container }, 'actual'));
  act(() => hook.result.current.reapplyTransform());
  const wheel = (options: WheelEventInit) =>
    act(() => {
      container.dispatchEvent(
        new WheelEvent('wheel', { deltaY: 120, cancelable: true, ...options })
      );
    });
  return { ...hook, content, container, wheel };
}

describe('preview scrolling', () => {
  it('pans vertically with Shift without changing zoom', () => {
    const view = setup();
    view.wheel({ shiftKey: true });
    expect(view.content.style.transform).toBe('translate(300px, 130px) scale(1)');
    expect(view.result.current.displayScale).toBe(1);
  });
  it('pans horizontally with Ctrl, even in vertical mode', () => {
    const view = setup();
    act(() => view.result.current.setScrollMode('vertical'));
    view.wheel({ ctrlKey: true });
    expect(view.content.style.transform).toBe('translate(180px, 250px) scale(1)');
  });
  it('handles browsers that remap Shift+wheel to deltaX', () => {
    const view = setup();
    view.wheel({ shiftKey: true, deltaY: 0, deltaX: 90 });
    expect(view.content.style.transform).toBe('translate(300px, 160px) scale(1)');
  });
  it('uses the toolbar mode for unmodified scrolling and normalizes line deltas', () => {
    const view = setup();
    act(() => view.result.current.setScrollMode('horizontal'));
    view.wheel({ deltaY: 3, deltaMode: 1 });
    expect(view.content.style.transform).toBe('translate(252px, 250px) scale(1)');
    act(() => view.result.current.setScrollMode('vertical'));
    view.wheel({ deltaY: 10 });
    expect(view.content.style.transform).toBe('translate(252px, 240px) scale(1)');
  });
  it('keeps ordinary scrolling as zoom by default', () => {
    const view = setup();
    view.wheel({});
    expect(view.result.current.displayScale).toBeLessThan(1);
  });
});

it('preserves zoom and coordinates on a theme-only replacement, and resets for new source', () => {
  const view = setup();
  view.wheel({ deltaY: -120 });
  view.wheel({ ctrlKey: true, deltaY: 60 });
  view.wheel({ shiftKey: true, deltaY: 90 });
  const transform = view.content.style.transform;
  const scale = view.result.current.displayScale;
  const replacement = document.createElement('div');
  replacement.getBoundingClientRect = () => ({ width: 200, height: 100 }) as DOMRect;
  view.container.replaceChildren(replacement);
  act(() => view.result.current.reapplyTransform(true));
  expect(replacement.style.transform).toBe(transform);
  expect(view.result.current.displayScale).toBe(scale);
  act(() => view.result.current.reapplyTransform(false));
  expect(replacement.style.transform).toBe('translate(300px, 250px) scale(1)');
});

it('centers and pans to minimap coordinates while keeping the zoom', () => {
  const view = setup();
  act(() => view.result.current.centerAt(50, 40));
  expect(view.content.style.transform).toBe('translate(350px, 260px) scale(1)');
  act(() => view.result.current.panToOrigin(30, 60));
  expect(view.content.style.transform).toBe('translate(-30px, -60px) scale(1)');
  expect(view.result.current.canvasView).toMatchObject({
    x: -30,
    y: -60,
    width: 200,
    height: 100,
    viewportWidth: 800,
    viewportHeight: 600,
  });
});

it('frames a minimap rectangle with preserved aspect ratio', () => {
  const view = setup();
  act(() => view.result.current.zoomToRegion({ x: 20, y: 10, width: 100, height: 50 }));
  expect(view.content.style.transform).toBe('translate(-160px, 20px) scale(8)');
  expect(view.result.current.displayScale).toBe(8);
  // The region fits the 800x600 viewport; the extra vertical space is centered.
  act(() => view.result.current.zoomToRegion({ x: 1, y: 1, width: 0, height: 50 }));
  expect(view.result.current.displayScale).toBe(8);
});

it('distinguishes actual navigation from source/theme reframing for scroll sync', () => {
  const view = setup();
  const before = view.result.current.canvasView?.navigationId;
  act(() => view.result.current.reapplyTransform(true));
  expect(view.result.current.canvasView?.navigationId).toBe(before);
  view.wheel({ shiftKey: true });
  expect(view.result.current.canvasView?.navigationId).toBeGreaterThan(before ?? 0);
});

it('keeps SVG coordinates fixed when responsive diagrams gain or lose annotation bounds', () => {
  const view = setup();
  function svg(x: number, y: number, width: number, height: number, responsive = false) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    Object.defineProperties(element, {
      viewBox: { value: { baseVal: { x, y, width, height } } },
      width: { value: { baseVal: { value: responsive ? 800 : width } } },
      height: { value: { baseVal: { value: height } } },
    });
    return element;
  }
  const original = svg(0, 0, 200, 100, true);
  view.container.replaceChildren(original);
  act(() => view.result.current.reapplyTransform(false));
  expect(original.getAttribute('width')).toBe('200');
  view.wheel({ deltaY: -120 });
  view.wheel({ ctrlKey: true, deltaY: 60 });
  view.wheel({ shiftKey: true, deltaY: 90 });
  const before = view.result.current.canvasView!;
  for (const bounds of [
    [0, 0, 200, 100],
    [-40, -30, 400, 250],
    [0, 0, 200, 100],
  ]) {
    const [x, y, width, height] = bounds;
    const replacement = svg(x, y, width, height);
    view.container.replaceChildren(replacement);
    act(() => view.result.current.reapplyTransform(true));
    const after = view.result.current.canvasView!;
    expect(after.scale).toBe(before.scale);
    // The same raw diagram point remains at exactly the same screen position,
    // including when an annotation extends the SVG above or left of its origin.
    expect(after.x - x * after.scale).toBeCloseTo(before.x);
    expect(after.y - y * after.scale).toBeCloseTo(before.y);
    expect(Number(replacement.getAttribute('width')) / width).toBeCloseTo(before.scale);
    expect(Number(replacement.getAttribute('height')) / height).toBeCloseTo(before.scale);
  }
});
