// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import RecoveryDrafts from '../../src/components/RecoveryDrafts';
import type { RecoveryDraft } from '../../src/lib/recovery-drafts';

const state = vi.hoisted(() => ({ entries: [] as RecoveryDraft[] }));
vi.mock('../../src/lib/recovery-drafts', () => ({
  changeDrafts: async (change: (entries: RecoveryDraft[]) => RecoveryDraft[]) => {
    state.entries = change(state.entries);
    return state.entries;
  },
}));
afterEach(() => {
  cleanup();
  state.entries = [];
});
describe('recovery lifecycle', () => {
  it('writes the latest unsaved content and removes the draft after saving', async () => {
    const restore = vi.fn();
    const view = render(
      <RecoveryDrafts
        path="/diagram.mmd"
        content="source with note"
        dirty={true}
        onRestore={restore}
      />
    );
    await waitFor(() => expect(state.entries[0]?.content).toBe('source with note'));
    view.rerender(
      <RecoveryDrafts
        path="/diagram.mmd"
        content="source with note"
        dirty={false}
        onRestore={restore}
      />
    );
    await waitFor(() => expect(state.entries).toHaveLength(0));
  });
  it('offers a previous-session draft and removes it only after a successful restore', async () => {
    state.entries = [
      {
        id: 'previous-session',
        path: '/diagram.mmd',
        content: 'unsaved note',
        updated: Date.now(),
      },
    ];
    const restore = vi.fn().mockResolvedValue(true);
    render(<RecoveryDrafts path={null} content="" dirty={false} onRestore={restore} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(state.entries).toHaveLength(0));
    expect(restore).toHaveBeenCalledWith('unsaved note');
  });
});
