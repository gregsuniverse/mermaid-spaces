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
