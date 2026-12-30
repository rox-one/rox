import { EntityActivitySectionConditional } from '@app/features/activity/views/entity-activity-section';
import { t } from '@app/lib/i18n';
import {
  DateValueDisplay,
  OwnerValue,
  SidePanel,
} from '@components/app/side-panel';
import type { Database } from '@service-storage/generated/schemas/database';
import { Skeleton } from '@ui/components/Skeleton';
import { Show } from 'solid-js';

export function DatabaseSidePanelSections(props: {
  databaseId: string;
  database: Database | undefined;
}) {
  return (
    <>
      <SidePanel.Section
        id="details"
        title={t('databaseEditor.details')}
        defaultOpen
        order={10}
      >
        <Show
          when={props.database}
          fallback={
            <Skeleton.Section
              label={t('databaseEditor.loadingDetails')}
              count={2}
            />
          }
        >
          {(database) => (
            <SidePanel.Grid>
              <SidePanel.Row label={t('common.owner')}>
                <OwnerValue ownerId={database().owner_id} />
              </SidePanel.Row>
              <SidePanel.Row label={t('databaseEditor.createdLabel')}>
                <DateValueDisplay value={database().created_at} />
              </SidePanel.Row>
            </SidePanel.Grid>
          )}
        </Show>
      </SidePanel.Section>
      <EntityActivitySectionConditional
        entityId={props.databaseId}
        entityType="DATABASE"
        order={40}
      />
    </>
  );
}
