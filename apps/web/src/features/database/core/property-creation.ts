import { t } from '@app/lib/i18n';
export function isDatabaseNameTaken(
  name: string,
  names: readonly string[]
): boolean {
  const candidate = name.trim().toLocaleLowerCase();
  return names.some(
    (existing) => existing.trim().toLocaleLowerCase() === candidate
  );
}

export function defaultDatabaseColumnName(names: readonly string[]): string {
  const base = t('databaseView.unnamedRecord');
  let name = base;
  let suffix = 2;
  while (isDatabaseNameTaken(name, names)) name = `${base} ${suffix++}`;
  return name;
}

export function defaultFormulaColumnName(names: readonly string[]): string {
  const base = t('databaseEditor.formula');
  let name = base;
  let suffix = 2;
  while (isDatabaseNameTaken(name, names)) name = `${base} ${suffix++}`;
  return name;
}
