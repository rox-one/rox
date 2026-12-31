import { setInterfaceLanguage, t } from '@app/lib/i18n';
import { beforeAll, describe, expect, it } from 'vitest';
import { shownMessage } from './shown-message';

describe('shownMessage', () => {
  beforeAll(() => setInterfaceLanguage('ru'));

  it('finds a message by its English text', () => {
    expect(shownMessage('This CSV is empty.')).toBe(
      t('spreadsheetMessages.thisCsvIsEmpty')
    );
  });

  it('keeps the names and formats the numbers a message carries', () => {
    expect(shownMessage('There is no sheet named “2024”.')).toContain('«2024»');
    const limits = shownMessage(
      'The imported table must fit within 1,048,576 rows and 512 columns.'
    );
    expect(limits).toMatch(/1\s048\s576/);
    expect(limits).toContain('512');
  });

  it.each([1, 3, 25, 1200])('counts %i cells in the plural form', (count) => {
    const text = shownMessage(
      `Pasted ${count} ${count === 1 ? 'cell' : 'cells'}`
    );
    expect(text).toBe(t('spreadsheetMessages.pastedCell', { count }));
  });

  it('translates each of the warnings a download joins', () => {
    const parts = [
      'Newer Excel error values are exported as text.',
      'Some images were missing and are not in the download.',
    ];
    expect(shownMessage(parts.join(' · '))).toBe(
      parts.map(shownMessage).join(' · ')
    );
    expect(shownMessage(parts[0])).not.toBe(parts[0]);
  });

  it('keeps two warnings of one kind apart', () => {
    const omitted = (range: string) =>
      `Merge ${range} was omitted to preserve values entered in its covered cells.`;
    const text = shownMessage(`${omitted('A1:B2')} · ${omitted('C1:D2')}`);
    expect(text).toBe(
      `${shownMessage(omitted('A1:B2'))} · ${shownMessage(omitted('C1:D2'))}`
    );
    expect(text).not.toContain('omitted');
  });

  it('leaves text it does not know as it is', () => {
    expect(shownMessage('Enter a project code · A to Z')).toBe(
      'Enter a project code · A to Z'
    );
    expect(shownMessage('')).toBe('');
  });
});
