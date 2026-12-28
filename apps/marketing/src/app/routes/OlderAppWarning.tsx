/**
 * Rox still reads the settings of the app it grew from, so the release pages
 * warn whoever has had that app. These are their words; keep them the same.
 */
export function OlderAppWarning() {
  return (
    <aside class="rx-section rx-computer-only" aria-label="Внимание">
      <p class="rx-warning">
        <strong>
          Если на компьютере есть или раньше была программа Macro, пока не
          устанавливайте эту версию.
        </strong>{' '}
        Это касается и macOS, и Windows. При открытии Rox может запустить службу
        локальных агентов с настройками Macro и подключиться к серверам Macro.
      </p>
    </aside>
  );
}
