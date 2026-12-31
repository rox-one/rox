import { setInterfaceLanguage } from '@app/lib/i18n';
import { afterAll, describe, expect, it } from 'vitest';
import { filterLabel } from './spreadsheet-labels';

describe('filterLabel', () => {
  afterAll(() => setInterfaceLanguage('ru'));

  it('describes values and conditions as the column menu shows them', () => {
    setInterfaceLanguage('en');
    expect(filterLabel({ values: ['a'] })).toBe('1 value');
    expect(filterLabel({ values: ['a'], blanks: true })).toBe('2 values');
    expect(
      filterLabel({
        condition: { operator: 'between', value: '1', value2: '5' },
      })
    ).toBe('Is between 1 and 5');
    expect(filterLabel({ condition: { operator: 'notEmpty' } })).toBe(
      'Is not empty'
    );
  });

  it('follows the interface language', () => {
    setInterfaceLanguage('ru');
    expect(filterLabel({ values: ['a', 'b'], blanks: true })).toBe(
      '3 значения'
    );
  });
});
