// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import EditorView, {
  type EditorHistory,
  type EditorViewHandle,
} from '../../src/components/EditorView';
import { DEFAULT_SETTINGS, SettingsContext } from '../../src/hooks/useSettings';

afterEach(cleanup);
describe('editor source navigation', () => {
  it('highlights the requested line without changing source and exposes the sync toggle', () => {
    const change = vi.fn(),
      toggle = vi.fn();
    const settings = {
      settings: DEFAULT_SETTINGS,
      isDiagramDark: false,
      updateSettings: vi.fn(),
      resetSettings: vi.fn(),
    };
    const view = render(
      <SettingsContext.Provider value={settings}>
        <EditorView
          initialText={'flowchart LR\nA[One] --> B[Two]'}
          onChange={change}
          scrollSync={true}
          onToggleScrollSync={toggle}
          revealRequest={{ range: { from: 13, to: 30, line: 2 }, click: true, nonce: 1 }}
        />
      </SettingsContext.Provider>
    );
    expect(view.container.querySelector('.cm-render-source-highlight')?.textContent).toContain(
      'A[One]'
    );
    expect(change).not.toHaveBeenCalled();
    const sync = screen.getByRole('button', { name: 'Follow preview in markup' });
    expect(sync.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(sync);
    expect(toggle).toHaveBeenCalledOnce();
    expect(change).not.toHaveBeenCalled();
  });
});

it('undoes each annotation separately and shares redo history with the editor', () => {
  const ref = createRef<EditorViewHandle>();
  const history = vi.fn<(value: EditorHistory) => void>();
  const change = vi.fn();
  render(
    <SettingsContext.Provider
      value={{
        settings: DEFAULT_SETTINGS,
        isDiagramDark: false,
        updateSettings: vi.fn(),
        resetSettings: vi.fn(),
      }}
    >
      <EditorView
        ref={ref}
        initialText="flowchart LR\nA-->B"
        onChange={change}
        onHistoryChange={history}
      />
    </SettingsContext.Provider>
  );
  const state = () => history.mock.calls[history.mock.calls.length - 1][0];
  expect(state().canUndo).toBe(false);
  const original = ref.current!.getContent();
  const first = original + '\n%% first annotation';
  const second = first + '\n%% second annotation';
  act(() => ref.current!.replaceContent(first));
  act(() => ref.current!.replaceContent(second));
  act(() => state().undo());
  expect(ref.current!.getContent()).toBe(first);
  expect(state().canRedo).toBe(true);
  act(() => state().undo());
  expect(ref.current!.getContent()).toBe(original);
  expect(state().canUndo).toBe(false);
  act(() => state().redo());
  expect(ref.current!.getContent()).toBe(first);
  expect(change).toHaveBeenLastCalledWith(first);
});
