// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useFileWatch } from '../../src/hooks/useFileWatch';

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  callback: null as null | ((e: { type: unknown }) => Promise<void>),
}));
vi.mock('@tauri-apps/plugin-fs', () => ({
  readTextFile: (...args: unknown[]) => mocks.read(...args),
  watch: vi.fn((_path, callback) => {
    mocks.callback = callback;
    return Promise.resolve(vi.fn());
  }),
}));
describe('file watch baselines', () => {
  it('ignores access events and unchanged disk bytes while notes are unsaved; Keep Changes stays dismissed', async () => {
    mocks.callback = null;
    mocks.read.mockReset();
    const view = renderHook(
      ({ source, saved }) => useFileWatch('/test.mmd', source, true, vi.fn(), saved),
      { initialProps: { source: 'original + note', saved: 'original' } }
    );
    await waitFor(() => expect(mocks.callback).not.toBeNull());
    await act(async () => {
      await mocks.callback?.({ type: { access: {} } });
    });
    expect(mocks.read).not.toHaveBeenCalled();
    mocks.read.mockResolvedValue('original');
    await act(async () => {
      await mocks.callback?.({ type: { modify: {} } });
    });
    expect(view.result.current.externallyModified).toBe(false);
    mocks.read.mockResolvedValue('changed elsewhere');
    await act(async () => {
      await mocks.callback?.({ type: { modify: {} } });
    });
    expect(view.result.current.externallyModified).toBe(true);
    act(() => view.result.current.keepChanges());
    await act(async () => {
      await mocks.callback?.({ type: { modify: {} } });
    });
    expect(view.result.current.externallyModified).toBe(false);
    mocks.read.mockResolvedValue('another external change');
    await act(async () => {
      await mocks.callback?.({ type: { modify: {} } });
    });
    expect(view.result.current.externallyModified).toBe(true);
    view.rerender({ source: 'saved note', saved: 'saved note' });
    mocks.read.mockResolvedValue('saved note');
    await act(async () => {
      await mocks.callback?.({ type: { modify: {} } });
    });
    expect(view.result.current.externallyModified).toBe(false);
  });
});
