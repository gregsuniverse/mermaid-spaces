// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SpaceSharing from '../../src/components/SpaceSharing';

const mocks = vi.hoisted(() => ({
  invoke: vi.fn().mockResolvedValue(undefined),
  save: vi.fn().mockResolvedValue('/share/demo.zip'),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...args: unknown[]) => mocks.invoke(...args) }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ save: (...args: unknown[]) => mocks.save(...args) }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const files = [
  {
    path: '/code/.mermaid-diagrams/flow.mmd',
    relative: '.mermaid-diagrams/flow.mmd',
    document: true,
  },
  { path: '/code/README.md', relative: 'README.md', document: true },
  { path: '/code/app.ts', relative: 'app.ts', document: false },
];
describe('Space ZIP sharing', () => {
  it('exports selected generated documents without selecting code or repository Markdown by default', async () => {
    render(<SpaceSharing id="one" name="Demo" files={files} synced={false} dirty={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Share Space…' }));
    expect(screen.queryByText('app.ts')).toBeNull();
    expect((screen.getByLabelText('README.md') as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Export ZIP…' }));
    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith('export_space_zip', {
        id: 'one',
        name: 'Demo',
        paths: ['/code/.mermaid-diagrams/flow.mmd'],
        destination: '/share/demo.zip',
      })
    );
  });
  it('requires pending edits to be saved before exporting a disk snapshot', () => {
    render(<SpaceSharing id="one" name="Demo" files={files} synced={true} dirty={true} />);
    fireEvent.click(screen.getByRole('button', { name: 'Share Space…' }));
    expect(
      (screen.getByRole('button', { name: 'Export ZIP…' }) as HTMLButtonElement).disabled
    ).toBe(true);
    expect(mocks.invoke).not.toHaveBeenCalled();
  });
});
