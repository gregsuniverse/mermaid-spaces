// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SpaceTray from '../../src/components/SpaceTray';

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  configured: [{ id: 'openai' }] as { id: string }[],
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...args: unknown[]) => mocks.invoke(...args) }));
vi.mock('@tauri-apps/plugin-dialog', () => ({
  ask: vi.fn().mockResolvedValue(true),
  open: vi.fn().mockResolvedValue('/demo'),
}));
vi.mock('../../src/hooks/useConfiguredProviders', () => ({
  useConfiguredProviders: () => ({ loaded: true, configured: mocks.configured }),
}));
const space = { id: 'p1', name: 'Demo', root: '/demo', source: null };
const files = [
  { path: '/demo/docs/flow.mmd', relative: 'docs/flow.mmd', document: true },
  { path: '/demo/README.md', relative: 'README.md', document: true },
  { path: '/demo/auth.ts', relative: 'auth.ts', document: false },
];
beforeEach(() => {
  mocks.configured = [{ id: 'openai' }];
  mocks.invoke.mockReset().mockImplementation(async (command) => {
    if (command === 'list_spaces') return [space];
    if (command === 'space_files') return files;
    if (command === 'space_context') return 'FILE auth.ts: function login() {}';
    if (command === 'connect_space') return space;
  });
});
afterEach(cleanup);
function setup() {
  const onOpen = vi.fn().mockResolvedValue(undefined),
    onGenerate = vi.fn().mockResolvedValue(undefined);
  render(
    <SpaceTray
      onClose={vi.fn()}
      onOpen={onOpen}
      onNew={vi.fn()}
      onSave={vi.fn()}
      onGenerate={onGenerate}
      hasDocument={true}
      streaming={false}
    />
  );
  return { onOpen, onGenerate };
}
describe('space tray', () => {
  it('lists space diagrams and Markdown and opens a selected document', async () => {
    const view = setup();
    fireEvent.click(await screen.findByRole('button', { name: 'docs/flow.mmd' }));
    await waitFor(() => expect(view.onOpen).toHaveBeenCalledWith('/demo/docs/flow.mmd'));
    expect(screen.getByRole('button', { name: 'README.md' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'auth.ts' })).toBeNull();
  });
  it('asks for type and scope, previews selected code, and only generates on explicit action', async () => {
    const view = setup();
    await screen.findByRole('button', { name: 'docs/flow.mmd' });
    fireEvent.click(screen.getByRole('button', { name: 'Generate from code…' }));
    expect((screen.getByRole('button', { name: 'Generate' }) as HTMLButtonElement).disabled).toBe(
      true
    );
    fireEvent.change(screen.getByLabelText('What should it cover?'), {
      target: { value: 'Login flow' },
    });
    fireEvent.click(screen.getByLabelText('auth.ts'));
    fireEvent.click(screen.getByRole('button', { name: 'Preview code' }));
    await screen.findByText('FILE auth.ts: function login() {}');
    expect(view.onGenerate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    await waitFor(() => expect(view.onGenerate).toHaveBeenCalledOnce());
    expect(view.onGenerate.mock.calls[0][0]).toContain('Login flow');
    expect(view.onGenerate.mock.calls[0][0]).toContain('function login()');
  });
  it('disables generation when no provider is configured', async () => {
    mocks.configured = [];
    setup();
    expect(
      ((await screen.findByRole('button', { name: 'Generate from code…' })) as HTMLButtonElement)
        .disabled
    ).toBe(true);
  });
});
