import { t } from '@app/lib/i18n';
import type { ConnectorStyle } from '@rox-one/graphics';
import { For } from 'solid-js';
import {
  ConnectorEndpointIcon,
  ConnectorRouteIcon,
} from './connector-style-icon';
import { InspectorField } from './inspector-field';
import { InspectorSection } from './inspector-section';
import { InspectorSelect } from './inspector-select';

export function ConnectorInspector(props: {
  value: Partial<ConnectorStyle>;
  onChange: (patch: Partial<ConnectorStyle>) => void;
}) {
  return (
    <InspectorSection title={t('canvasEditor.connection')}>
      <InspectorField label={t('canvasEditor.route')}>
        <InspectorSelect
          label={t('canvasEditor.connectorRoute')}
          value={props.value.route}
          renderIcon={(route) => <ConnectorRouteIcon route={route} />}
          options={[
            { value: 'straight', label: t('canvasEditor.straight') },
            { value: 'stepped', label: t('canvasEditor.elbow') },
            { value: 'smooth', label: t('canvasEditor.routeSmooth') },
          ]}
          onChange={(route) => props.onChange({ route })}
        />
      </InspectorField>
      <div class="grid grid-cols-2 gap-2">
        <For each={['startHead', 'endHead'] as const}>
          {(key) => (
            <InspectorField
              label={
                key === 'startHead'
                  ? t('canvasEditor.start')
                  : t('canvasEditor.connectorEndLabel')
              }
            >
              <InspectorSelect
                label={
                  key === 'startHead'
                    ? t('canvasEditor.connectorStartStyle')
                    : t('canvasEditor.connectorEndStyle')
                }
                value={props.value[key]}
                renderIcon={(head) => (
                  <ConnectorEndpointIcon
                    head={head}
                    start={key === 'startHead'}
                  />
                )}
                options={[
                  { value: 'none', label: t('canvasEditor.none') },
                  { value: 'arrow', label: t('canvasEditor.arrow') },
                  {
                    value: 'arrow-filled',
                    label: t('canvasEditor.filledArrow'),
                  },
                  { value: 'circle', label: t('canvasEditor.dot') },
                  { value: 'circle-small', label: t('canvasEditor.smallDot') },
                ]}
                onChange={(value) => props.onChange({ [key]: value })}
              />
            </InspectorField>
          )}
        </For>
      </div>
    </InspectorSection>
  );
}
