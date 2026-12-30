import { t } from '@app/lib/i18n';
import type { ArtifactContent, ArtifactItem } from '@rox-one/graphics';
import { Button, Input } from '@ui';
import { InspectorField } from './inspector-field';
import { InspectorSection } from './inspector-section';

export function ArtifactInspector(props: {
  item: ArtifactItem;
  onChange: (content: ArtifactContent) => void;
  position: number;
  count: number;
  onMove: (delta: number) => void;
  onPresent: () => void;
}) {
  return (
    <InspectorSection title={t('canvasEditor.artifact')}>
      <InspectorField label={t('canvasEditor.title')}>
        <Input
          size="sm"
          aria-label={t('canvasEditor.artifactTitle')}
          value={props.item.geometry.title}
          onChange={(event) =>
            props.onChange({ title: event.currentTarget.value })
          }
        />
      </InspectorField>
      <Button variant="ghost" size="sm" onClick={props.onPresent}>
        {t('canvasEditor.present')}
      </Button>
      <InspectorField
        label={t('canvasEditor.presentedPosition', {
          position: props.position,
          total: props.count,
        })}
      >
        <div class="flex gap-1">
          <Button
            variant="ghost"
            size="sm"
            disabled={props.position <= 1}
            onClick={() => props.onMove(-1)}
          >
            {t('canvasEditor.earlier')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={props.position >= props.count}
            onClick={() => props.onMove(1)}
          >
            {t('canvasEditor.later')}
          </Button>
        </div>
      </InspectorField>
    </InspectorSection>
  );
}
