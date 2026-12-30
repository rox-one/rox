import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library';
import { afterEach, expect, it, vi } from 'vitest';
import { SignupButton } from './SignupButton';

const { handleCtaClick } = vi.hoisted(() => ({
  handleCtaClick: vi.fn((event: MouseEvent, _name: string) =>
    event.preventDefault()
  ),
}));
vi.mock('../../../app/utils/utilCta', () => ({ handleCtaClick }));

afterEach(() => {
  cleanup();
  handleCtaClick.mockClear();
});

it('counts a signup under the place it was pressed', () => {
  render(() => <SignupButton event="header" />);
  fireEvent.click(screen.getByRole('link', { name: 'Зарегистрироваться' }));
  expect(handleCtaClick).toHaveBeenCalledWith(
    expect.any(MouseEvent),
    'header',
    '/app/signup'
  );
});

it('leaves a click for a new tab to the browser', () => {
  render(() => <SignupButton event="header" />);
  const link = screen.getByRole('link', { name: 'Зарегистрироваться' });
  // jsdom cannot open the address itself.
  link.addEventListener('click', (event) => event.preventDefault());
  fireEvent.click(link, { metaKey: true });
  fireEvent.click(link, { ctrlKey: true });
  expect(handleCtaClick).not.toHaveBeenCalled();
});

it('uses the resumed route for the visible link and keyboard activation', () => {
  sessionStorage.setItem(
    'onboarding-flow-step',
    JSON.stringify({ user: 'sample', step: 'work' })
  );
  try {
    render(() => <SignupButton event="story" demo="contract" />);
    const link = screen.getByRole('link', { name: 'Продолжить настройку' });
    const path = '/app/onboarding?roxDemo=contract';
    expect(link.getAttribute('href')).toBe(path);
    fireEvent.click(link, { detail: 0 });
    expect(handleCtaClick).toHaveBeenCalledWith(
      expect.any(MouseEvent),
      'story',
      path
    );
  } finally {
    sessionStorage.removeItem('onboarding-flow-step');
  }
});
