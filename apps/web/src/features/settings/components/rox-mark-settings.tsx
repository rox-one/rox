import { t } from '@app/lib/i18n';
import { RoxLiveMark } from '@core/component/RoxLiveMark';
import { roxPalettes } from '@core/rox-activity/palettes';
import { roxMarkChoice, setRoxMarkChoice } from '@theme/signals/rox-mark';
import { createMemo } from 'solid-js';
import { SettingsCard, SettingsRow, SettingsSection } from '../primitives';
import { RoxMaterialSettings } from './rox-material-settings';
import { SettingsSelect } from './settings-select';

export function RoxMarkSettings() {
  const paletteOptions = createMemo(() => [
    { id: 'material', name: t('appearance.roxMaterial') },
    ...roxPalettes.map((p) => ({ id: p.name, name: p.name })),
  ]);
  return (
    <SettingsSection
      target="rox-live-mark"
      title={t('appearance.roxMark')}
      description={t('appearance.roxMarkHint')}
      actions={<RoxLiveMark size={48} />}
    >
      <SettingsCard class="@container">
        <RoxMaterialSettings />
        <SettingsRow label={t('appearance.roxPalette')} stackOnNarrow>
          <SettingsSelect
            label={t('appearance.roxPalette')}
            class="min-w-0 w-full @[460px]:w-56"
            value={roxMarkChoice().palette}
            onChange={(palette) => setRoxMarkChoice({ palette })}
            options={paletteOptions()}
          />
        </SettingsRow>
      </SettingsCard>
    </SettingsSection>
  );
}
