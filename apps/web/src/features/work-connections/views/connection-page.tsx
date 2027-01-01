import {
  SettingsPage,
  SettingsSurface,
} from '@app/features/settings/primitives';
import { t } from '@app/lib/i18n';
import type { JSX } from 'solid-js';
import {
  connectionIcon,
  connectionName,
  connectionPurpose,
} from '../components/connection-identity';
import type { WorkConnectionId } from '../core/work';

/** The frame every connection's screen shares. */
export function ConnectionPage(props: {
  id: WorkConnectionId;
  onBack: () => void;
  children: JSX.Element;
}) {
  return (
    <SettingsPage
      title={connectionName(props.id)}
      icon={connectionIcon(props.id)}
      description={connectionPurpose(props.id)}
      onBack={props.onBack}
      backLabel={t('workConnections.title')}
    >
      <SettingsSurface class="@container p-6">{props.children}</SettingsSurface>
    </SettingsPage>
  );
}
