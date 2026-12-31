/**
 * Published 2.6.0 installers still read the settings of the app Rox grew from;
 * isolating roxd from Macro's binary lookup, environment, and autostart marker
 * landed in 2.7.0. Keep this warning while download-redirects.json serves
 * 2.6.0.
 */
export function OlderAppWarning() {
  return (
    <aside class="rx-section rx-computer-only" aria-label="Внимание">
      <p class="rx-warning">
        <strong>
          Если на компьютере есть или раньше была программа Macro, пока не
          устанавливайте версию 2.6.0.
        </strong>{' '}
        Это касается и macOS, и Windows. При открытии эта версия может запустить
        службу локальных агентов с настройками Macro и подключиться к серверам
        Macro. В следующей версии это исправлено, она появится на этой странице.
        До неё работайте в браузере.
      </p>
    </aside>
  );
}
