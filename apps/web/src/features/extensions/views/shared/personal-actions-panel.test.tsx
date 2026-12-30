import { cleanup, fireEvent, render, screen, waitFor } from '@solidjs/testing-library';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ok } from 'neverthrow';
import { PersonalActionsPanel } from './personal-actions-panel';

const mocks = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), edit: vi.fn(), activate: vi.fn(), revoke: vi.fn() }));
vi.mock('../../queries/personal-actions', () => ({ personalActionClient: () => mocks }));
vi.mock('@queries/auth/use-query-account', () => ({ useQueryAccount: () => () => ({ userId: 'owner', session: 1 }) }));
vi.mock('@queries/auth/account-scope', () => ({ isCurrentQueryAccount: () => true }));
vi.mock('@app/lib/i18n', () => ({ t: (key: string) => key }));
const row = { action_id: '00000000-0000-0000-0000-000000000001', name: 'Select ID',
  recipe: '{"version":"v1","fields":[{"name":"id","value":{"op":"copy","path":["id"]}}]}',
  version: 1, activation_epoch: 0, digest: 'a'.repeat(64), activated_at: null, expires_at: '2027-01-28T00:00:00Z' };

afterEach(() => { cleanup(); vi.clearAllMocks(); });
describe('personal action review', () => {
  it('never activates on list or review; requires explicit exact version confirmation', async () => {
    mocks.list.mockResolvedValue(ok([row]));
    mocks.activate.mockResolvedValue(ok({ ...row, activated_at: '2026-12-28T00:00:00Z', activation_epoch: 1 }));
    render(() => <PersonalActionsPanel profileId="profile" />);
    expect(mocks.list).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('extensions.personalActionsOpen'));
    await waitFor(() => expect(screen.getByText('Select ID')).toBeTruthy());
    expect(mocks.activate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('extensions.personalActionsReview'));
    expect(screen.getByText(row.recipe)).toBeTruthy();
    expect(screen.getByText(row.digest, { exact: false })).toBeTruthy();
    expect(mocks.activate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('extensions.personalActionsActivate'));
    await waitFor(() => expect(mocks.activate).toHaveBeenCalledExactlyOnceWith('profile', row, expect.any(AbortSignal)));
  });
});
