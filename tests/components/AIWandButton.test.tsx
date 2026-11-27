// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AIWandButton from '../../src/components/AIWandButton';

const state = vi.hoisted(() => ({ loaded: true, configured: [] as { id: string }[] }));
vi.mock('../../src/hooks/useConfiguredProviders', () => ({ useConfiguredProviders: () => state }));
afterEach(() => {
  cleanup();
  state.loaded = true;
  state.configured = [];
});
describe('AI wand', () => {
  it('is disabled and explains configuration when no provider is available', () => {
    const onClick = vi.fn();
    render(<AIWandButton active={false} onClick={onClick} />);
    const button = screen.getByRole('button', { name: 'AI assistant' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.parentElement?.title).toContain('Settings → AI');
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
  it('opens the assistant once configured and reflects its open state', () => {
    state.configured = [{ id: 'openai' }];
    const onClick = vi.fn();
    render(<AIWandButton active={true} onClick={onClick} />);
    const button = screen.getByRole('button', { name: 'AI assistant' }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });
  it('stays disabled while credentials are loading', () => {
    state.loaded = false;
    render(<AIWandButton active={false} onClick={vi.fn()} />);
    expect(
      (screen.getByRole('button', { name: 'AI assistant' }) as HTMLButtonElement).disabled
    ).toBe(true);
  });
});
