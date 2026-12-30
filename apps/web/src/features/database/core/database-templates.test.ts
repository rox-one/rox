import { describe, expect, it } from 'vitest';
import { DATABASE_TEMPLATES, templateStart } from './database-templates';

describe('templateStart', () => {
  it('gives every template columns the service accepts', () => {
    for (const template of DATABASE_TEMPLATES) {
      const start = templateStart(template, (key) => key);
      const names = [start.titleColumn, ...start.columns.map((c) => c.name)];
      expect(new Set(names).size).toBe(names.length);
      for (const { type, options } of start.columns) {
        // A select column without options accepts nothing.
        expect(type.type === 'select').toBe((options?.length ?? 0) > 0);
        expect(new Set(options).size).toBe(options?.length ?? 0);
      }
    }
  });

  it('names the columns and options through the translator', () => {
    const sales = DATABASE_TEMPLATES[0];
    if (!sales) throw new Error('no templates');
    const start = templateStart(sales, (key) => `<${key}>`);
    expect(start).toMatchObject({
      name: '<drive.salesTemplate>',
      titleColumn: '<drive.fieldCompany>',
      columns: [
        { type: { type: 'select', multi: false } },
        { name: '<drive.fieldAmount>', type: { type: 'number' } },
        { type: { type: 'entity', target: 'USER', multi: false } },
      ],
    });
    expect(start.columns[0]?.options).toContain('<drive.stageWon>');
  });
});
