import '@app/lib/i18n/vitest.setup';
import { describe, expect, it } from 'vitest';
import {
  actionFailureText,
  callErrorReason,
  withReadableReason,
} from './call-error-text';

describe('text of a refused extension call', () => {
  it('prefers the message the package wrote for the code', () => {
    expect(actionFailureText('extTeamTasks', 'preset_not_found')).toBe(
      'Create a delegation preset in settings first.'
    );
  });

  it('explains a host code in words', () => {
    expect(actionFailureText('extTeamTasks', 'capability_unavailable')).toBe(
      'The extension could not finish this action: this is not available yet'
    );
  });

  it('never shows an unknown code', () => {
    expect(actionFailureText('extTeamTasks', 'brand_new_code')).toBe(
      'The extension could not finish this action'
    );
    expect(actionFailureText('extTeamTasks', undefined)).toBe(
      'The extension could not finish this action'
    );
    expect(callErrorReason('brand_new_code')).toBeUndefined();
  });

  it('puts a code a package passes as the reason in words, and leaves text alone', () => {
    expect(withReadableReason({ reason: 'permission_denied', n: 1 })).toEqual({
      reason: 'the extension does not have this permission',
      n: 1,
    });
    const text = { reason: 'Disk is full' };
    expect(withReadableReason(text)).toBe(text);
    expect(withReadableReason(undefined)).toBeUndefined();
  });
});
