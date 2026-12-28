import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ChannelPinnedContacts,
  PINNED_CONTACTS_PREFERENCE_KEY,
} from './ChannelPinnedContacts';

vi.mock('@icon/system/regular/plus.svg', () => ({ default: () => null }));
vi.mock('@icon/system/regular/x.svg', () => ({ default: () => null }));
vi.mock('@icon/system/regular/caret-down.svg', () => ({ default: () => null }));
vi.mock('@icon/system/regular/trash.svg', () => ({ default: () => null }));

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

afterEach(cleanup);

describe('ChannelPinnedContacts', () => {
  it('renders pinned contacts from preference storage and handles selection and unpin', () => {
    localStorage.setItem(
      PINNED_CONTACTS_PREFERENCE_KEY,
      JSON.stringify([
        { id: 'u1', name: 'Анна Петрова', unread: true },
        { id: 'u2', name: 'Иван', unread: false },
      ])
    );

    const onSelect = vi.fn();
    const onUnpin = vi.fn();

    render(() => (
      <ChannelPinnedContacts
        onSelectContact={onSelect}
        onUnpinContact={onUnpin}
      />
    ));

    expect(screen.getByText('АП')).toBeTruthy();
    expect(screen.getByText('ИВ')).toBeTruthy();
    expect(screen.getByLabelText('Непрочитанное')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Анна Петрова' }));
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'u1', name: 'Анна Петрова' })
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Открепить Анна Петрова' })
    );
    expect(onUnpin).toHaveBeenCalledWith('u1');
    expect(screen.queryByRole('button', { name: 'Анна Петрова' })).toBeNull();
  });

  it('shows the add contact button when onAddClick is provided', () => {
    const onAddClick = vi.fn();
    render(() => <ChannelPinnedContacts onAddClick={onAddClick} />);
    fireEvent.click(screen.getByRole('button', { name: 'Закрепить контакт' }));
    expect(onAddClick).toHaveBeenCalledTimes(1);
  });
});
