import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatUsd } from '../core/format-usd';
import { Costs } from './ReplaceAppsPage';

vi.mock('../motion/engines', () => ({
  loadAnime: async () => undefined,
  loadSpring: vi.fn(),
  onEngine: vi.fn(),
}));

afterEach(cleanup);

describe('Costs', () => {
  it('removes a retained CRM seat from savings without removing it from the current bill', async () => {
    render(() => <Costs />);
    const seats = screen.getByRole('spinbutton', { name: 'Мест в HubSpot' });
    const price = screen.getByRole('spinbutton', {
      name: /Цена места в HubSpot/,
    });
    fireEvent.input(seats, { target: { value: '1' } });
    fireEvent.input(price, { target: { value: '12.99' } });
    const current = 1125360 - 5 * 12 * 9000 + 12 * 1299;
    const savings = () =>
      document.querySelector('.rx-costs-result strong')!.textContent;
    await vi.waitFor(() => expect(savings()).toBe(formatUsd(current)));
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Оставить HubSpot с Rox' })
    );
    await vi.waitFor(() =>
      expect(savings()).toBe(formatUsd(current - 12 * 1299))
    );
    expect(screen.getByText('Rox Pro · предварительно')).toBeTruthy();
    expect(screen.getByText('Сейчас, в год').textContent).toContain(
      formatUsd(current)
    );
  });
});
