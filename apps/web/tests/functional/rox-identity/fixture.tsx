import '../../../src/index.css';
import { RoxMaterialSettings } from '@app/features/settings/components/rox-material-settings';
import { SettingsCard } from '@app/features/settings/primitives';
import {
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
} from '@app/features/theme/constants';
import { applyTheme } from '@app/features/theme/utils/themeUtils';
import { Language, setInterfaceLanguage } from '@app/lib/i18n';
import { RoxLiveMark } from '@core/component/RoxLiveMark';
import { isTouchDevice } from '@core/mobile/isTouchDevice';
import type { RoxStage } from '@core/rox-activity';
import { createSignal } from 'solid-js';
import { render } from 'solid-js/web';

const root = document.getElementById('root');
if (root) {
  document.documentElement.dataset.touchDevice = String(isTouchDevice());
  applyTheme(DEFAULT_LIGHT_THEME);
  setInterfaceLanguage(Language.en);
  const [stage, setStage] = createSignal<RoxStage>('idle');
  render(
    () => (
      <main class="h-dvh max-w-xl mx-auto overflow-y-auto p-2">
        <SettingsCard class="@container">
          <RoxMaterialSettings />
        </SettingsCard>
        <RoxLiveMark stage={stage()} size={48} />
        <button type="button" onClick={() => applyTheme(DEFAULT_DARK_THEME)}>
          Dark theme
        </button>
        <button type="button" onClick={() => setStage('error')}>
          Fail
        </button>
        <button type="button" onClick={() => setStage('idle')}>
          Settle
        </button>
      </main>
    ),
    root
  );
}
