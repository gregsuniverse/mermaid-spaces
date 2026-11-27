// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import FileAssociations from '../../src/components/settings/FileAssociations';

const mocks = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...args: unknown[]) => mocks.invoke(...args) }));
afterEach(() => {
  cleanup();
  mocks.invoke.mockReset();
});
describe('file associations', () => {
  it('changes the Linux default only after clicking the button', async () => {
    let isDefault = false;
    mocks.invoke.mockImplementation(async (command) => {
      if (command === 'file_association_status')
        return { platform: 'linux', is_default: isDefault };
      isDefault = true;
    });
    render(<FileAssociations />);
    const button = await screen.findByRole('button', { name: 'Set as default viewer' });
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
    expect(mocks.invoke).not.toHaveBeenCalledWith('set_default_diagram_viewer');
    fireEvent.click(button);
    await screen.findByText('This app is your default Mermaid viewer.');
    expect(mocks.invoke).toHaveBeenCalledWith('set_default_diagram_viewer');
  });
  it('guides Mac users through Finder without changing system preferences silently', async () => {
    mocks.invoke.mockResolvedValue({ platform: 'macos', is_default: false });
    render(<FileAssociations />);
    const button = screen.getByRole('button', { name: 'Choose default viewer…' });
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(button);
    await screen.findByText(/In Finder, select a .mmd file/);
    expect(mocks.invoke).not.toHaveBeenCalledWith('set_default_diagram_viewer');
  });
});
