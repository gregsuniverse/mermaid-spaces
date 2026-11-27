// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DiagramMinimap from '../../src/components/DiagramMinimap';

const status = { level: 'success' as const, message: 'Rendered' };
const view = {
  x: -100,
  y: -100,
  scale: 1,
  width: 1000,
  height: 1000,
  viewportWidth: 400,
  viewportHeight: 400,
};
beforeEach(() => {
  vi.stubGlobal(
    'PointerEvent',
    class extends MouseEvent {
      pointerId: number;
      constructor(type: string, init: PointerEventInit) {
        super(type, init);
        this.pointerId = init.pointerId ?? 1;
      }
    }
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function setup(wholeFits = false) {
  const container = document.createElement('div');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  Object.defineProperty(svg, 'viewBox', {
    value: { baseVal: { x: 0, y: 0, width: 1000, height: 1000 } },
  });
  svg.innerHTML = '<rect width="1000" height="1000"/>';
  container.append(svg);
  const onCenter = vi.fn(),
    onPan = vi.fn(),
    onRegion = vi.fn();
  render(
    <DiagramMinimap
      containerRef={{ current: container }}
      view={wholeFits ? { ...view, x: 0, y: 0, scale: 0.4 } : view}
      status={status}
      dark={true}
      onCenter={onCenter}
      onPan={onPan}
      onRegion={onRegion}
    />
  );
  const button = screen.queryByRole('button', { name: 'Diagram minimap' });
  if (button)
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      width: 162,
      height: 123,
    } as DOMRect);
  const point = (x: number, y: number) => ({
    pointerId: 1,
    button: 0,
    clientX: 24.5 + x * 0.113,
    clientY: 5 + y * 0.113,
  });
  return { button: button as HTMLButtonElement, onCenter, onPan, onRegion, point };
}
describe('minimap interactions', () => {
  it('hides when the complete diagram fits', () => {
    expect(setup(true).button).toBeNull();
  });
  it('clicks center the main canvas on the selected point', () => {
    const m = setup();
    fireEvent.pointerDown(m.button, m.point(300, 400));
    fireEvent.pointerUp(m.button, m.point(300, 400));
    expect(m.onCenter.mock.calls[0][0]).toBeCloseTo(300);
    expect(m.onCenter.mock.calls[0][1]).toBeCloseTo(400);
    expect(m.onRegion).not.toHaveBeenCalled();
  });
  it('draws a zoom rectangle outside the viewport box', () => {
    const m = setup();
    fireEvent.pointerDown(m.button, m.point(600, 600));
    fireEvent.pointerMove(m.button, m.point(900, 900));
    fireEvent.pointerUp(m.button, m.point(900, 900));
    const region = m.onRegion.mock.calls[0][0];
    expect(region.x).toBeCloseTo(600);
    expect(region.y).toBeCloseTo(600);
    expect(region.width).toBeCloseTo(300);
    expect(region.height).toBeCloseTo(300);
    expect(m.onPan).not.toHaveBeenCalled();
  });
  it('drags the viewport box to pan without zooming', () => {
    const m = setup();
    fireEvent.pointerDown(m.button, m.point(200, 200));
    fireEvent.pointerMove(m.button, m.point(300, 400));
    fireEvent.pointerUp(m.button, m.point(300, 400));
    const args = m.onPan.mock.calls[m.onPan.mock.calls.length - 1];
    expect(args?.[0]).toBeCloseTo(200);
    expect(args?.[1]).toBeCloseTo(300);
    expect(m.onRegion).not.toHaveBeenCalled();
  });
  it('allows drawing inside the viewport in selection mode and Escape cancels', () => {
    const m = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Select minimap zoom region' }));
    fireEvent.pointerDown(m.button, m.point(200, 200));
    fireEvent.pointerMove(m.button, m.point(350, 400));
    fireEvent.pointerUp(m.button, m.point(350, 400));
    expect(m.onRegion.mock.calls[0][0].width).toBeCloseTo(150);
    m.onRegion.mockClear();
    fireEvent.pointerDown(m.button, m.point(600, 600));
    fireEvent.pointerMove(m.button, m.point(900, 900));
    fireEvent.keyDown(m.button, { key: 'Escape' });
    fireEvent.pointerUp(m.button, m.point(900, 900));
    expect(m.onRegion).not.toHaveBeenCalled();
  });
});
