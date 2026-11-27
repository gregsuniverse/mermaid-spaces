// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useFileHandling } from '../../src/hooks/useFileHandling';

// The dialogs are the whole subject here: what these tests pin down is that a
// cancelled dialog is reported back to the caller, not swallowed.
const ask = vi.fn();
const showOpenDialog = vi.fn();
const showSaveDialog = vi.fn();
const writeTextFile = vi.fn();
vi.mock('@tauri-apps/plugin-dialog', () => ({
  ask: (...args: unknown[]) => ask(...args),
  open: (...args: unknown[]) => showOpenDialog(...args),
  save: (...args: unknown[]) => showSaveDialog(...args),
}));

const readTextFile = vi.fn();
const stat = vi.fn();
vi.mock('@tauri-apps/plugin-fs', () => ({
  readTextFile: (...args: unknown[]) => readTextFile(...args),
  stat: (...args: unknown[]) => stat(...args),
  writeTextFile: (...args: unknown[]) => writeTextFile(...args),
}));

function setup() {
  return renderHook(() =>
    useFileHandling({
      editorRef: { current: null },
      onContentReplace: vi.fn(),
      isDiagramDark: false,
    })
  );
}

/** Puts the hook in the state the bug needs: a document with unsaved edits. */
async function withDirtyDocument() {
  const view = setup();
  await act(async () => {
    await view.result.current.newFile();
  });
  act(() => {
    view.result.current.markDirty();
  });
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
});

// App clears the AI conversation whenever a new document replaces the old one.
// These all used to resolve to `undefined` whether or not anything happened,
// so cancelling New or Open wiped a conversation about a diagram that was
// still on screen.
describe('useFileHandling reports whether the document was replaced', () => {
  it('returns true when a new file replaces a clean document', async () => {
    const { result } = setup();
    let replaced: boolean | undefined;
    await act(async () => {
      replaced = await result.current.newFile();
    });
    expect(replaced).toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });

  it('returns false when the discard prompt is declined on New', async () => {
    const view = await withDirtyDocument();
    ask.mockResolvedValue(false);

    let replaced: boolean | undefined;
    await act(async () => {
      replaced = await view.result.current.newFile();
    });

    expect(ask).toHaveBeenCalled();
    expect(replaced).toBe(false);
  });

  it('returns true when the discard prompt is accepted on New', async () => {
    const view = await withDirtyDocument();
    ask.mockResolvedValue(true);

    let replaced: boolean | undefined;
    await act(async () => {
      replaced = await view.result.current.newFile();
    });

    expect(replaced).toBe(true);
  });

  it('returns false when the Open dialog is cancelled', async () => {
    const { result } = setup();
    showOpenDialog.mockResolvedValue(null);

    let replaced: boolean | undefined;
    await act(async () => {
      replaced = await result.current.openFile();
    });

    expect(replaced).toBe(false);
    expect(ask).not.toHaveBeenCalled();
  });

  it('returns false when the discard prompt is declined on Open', async () => {
    const view = await withDirtyDocument();
    showOpenDialog.mockResolvedValue('/tmp/diagram.mmd');
    ask.mockResolvedValue(false);

    let replaced: boolean | undefined;
    await act(async () => {
      replaced = await view.result.current.openFile();
    });

    expect(replaced).toBe(false);
    expect(readTextFile).not.toHaveBeenCalled();
  });

  it('returns true when a file is actually opened', async () => {
    const { result } = setup();
    showOpenDialog.mockResolvedValue('/tmp/diagram.mmd');
    stat.mockResolvedValue({ size: 42 });
    readTextFile.mockResolvedValue('graph TD;\n  A-->B;');

    let replaced: boolean | undefined;
    await act(async () => {
      replaced = await result.current.openFile();
    });

    expect(replaced).toBe(true);
  });

  it('returns false when the example load is declined', async () => {
    const view = await withDirtyDocument();
    ask.mockResolvedValue(false);

    let replaced: boolean | undefined;
    await act(async () => {
      replaced = await view.result.current.loadExample('graph TD;');
    });

    expect(replaced).toBe(false);
  });
});

describe('Save As', () => {
  function setupSaveAs() {
    return renderHook(() =>
      useFileHandling({
        editorRef: {
          current: { getContent: () => 'flowchart LR\nA-->B', replaceContent: vi.fn() },
        },
        onContentReplace: vi.fn(),
        isDiagramDark: false,
      })
    );
  }

  it('writes to the chosen copy and uses that path for subsequent saves', async () => {
    const view = setupSaveAs();
    stat.mockResolvedValue({ size: 20 });
    readTextFile.mockResolvedValue('flowchart LR\nA-->B');
    await act(async () => {
      await view.result.current.openFilePath('/original.mmd');
    });
    showSaveDialog.mockResolvedValue('/copy.mmd');
    writeTextFile.mockResolvedValue(undefined);
    await act(async () => {
      await view.result.current.saveFileAs();
    });
    expect(writeTextFile).toHaveBeenCalledWith('/copy.mmd', 'flowchart LR\nA-->B');
    expect(view.result.current.filePath).toBe('/copy.mmd');
    showSaveDialog.mockClear();
    await act(async () => {
      await view.result.current.saveFile();
    });
    expect(showSaveDialog).not.toHaveBeenCalled();
    expect(writeTextFile).toHaveBeenLastCalledWith('/copy.mmd', 'flowchart LR\nA-->B');
  });

  it('keeps the original path and unsaved changes when cancelled', async () => {
    const view = setupSaveAs();
    stat.mockResolvedValue({ size: 20 });
    readTextFile.mockResolvedValue('flowchart LR\nA-->B');
    await act(async () => {
      await view.result.current.openFilePath('/original.mmd');
    });
    act(() => view.result.current.markDirty());
    showSaveDialog.mockResolvedValue(null);
    await act(async () => {
      await view.result.current.saveFileAs();
    });
    expect(writeTextFile).not.toHaveBeenCalled();
    expect(view.result.current.filePath).toBe('/original.mmd');
    expect(view.result.current.isDirty).toBe(true);
  });
});

describe('opening recent files', () => {
  it('preserves unsaved changes when the discard prompt is declined', async () => {
    const view = await withDirtyDocument();
    ask.mockResolvedValue(false);
    stat.mockClear();
    await act(async () => {
      expect(await view.result.current.openRecentFile('/recent.mmd')).toBe(false);
    });
    expect(stat).not.toHaveBeenCalled();
    expect(view.result.current.isDirty).toBe(true);
  });
  it('opens the recent file after confirmation through the normal file guards', async () => {
    const view = await withDirtyDocument();
    ask.mockResolvedValue(true);
    stat.mockResolvedValue({ size: 10 });
    readTextFile.mockResolvedValue('flowchart LR\nA-->B');
    await act(async () => {
      expect(await view.result.current.openRecentFile('/recent.mmd')).toBe(true);
    });
    expect(view.result.current.filePath).toBe('/recent.mmd');
    expect(view.result.current.isDirty).toBe(false);
  });
});

it('restores a recovery draft as an unsaved diagram without overwriting the original', async () => {
  const view = setup();
  await act(async () => {
    expect(await view.result.current.restoreDraft('flowchart LR\nA-->B')).toBe(true);
  });
  expect(view.result.current.hasDocument).toBe(true);
  expect(view.result.current.filePath).toBeNull();
  expect(view.result.current.isDirty).toBe(true);
  expect(writeTextFile).not.toHaveBeenCalled();
});

it('keeps edits made during an asynchronous save marked as unsaved', async () => {
  let content = 'snapshot being saved';
  const view = renderHook(() =>
    useFileHandling({
      editorRef: { current: { getContent: () => content, replaceContent: vi.fn() } },
      onContentReplace: vi.fn(),
      isDiagramDark: false,
    })
  );
  showSaveDialog.mockResolvedValue('/copy.mmd');
  writeTextFile.mockImplementationOnce(async () => {
    content = 'new edit during save';
  });
  await act(async () => {
    await view.result.current.saveFile();
  });
  expect(view.result.current.savedContent).toBe('snapshot being saved');
  expect(view.result.current.isDirty).toBe(true);
});

it('pauses autosave instead of overwriting an externally changed shared document', async () => {
  let content = 'original';
  const view = renderHook(() =>
    useFileHandling({
      editorRef: { current: { getContent: () => content, replaceContent: vi.fn() } },
      onContentReplace: vi.fn(),
      isDiagramDark: false,
    })
  );
  stat.mockResolvedValue({ size: 8 });
  readTextFile.mockResolvedValue('original');
  await act(async () => {
    await view.result.current.openFilePath('/shared.mmd');
  });
  content = 'local edit';
  act(() => view.result.current.markDirty());
  readTextFile.mockResolvedValue('collaborator edit');
  writeTextFile.mockClear();
  await act(async () => {
    await view.result.current.autoSaveFile();
  });
  expect(writeTextFile).not.toHaveBeenCalled();
  expect(view.result.current.isDirty).toBe(true);
});
