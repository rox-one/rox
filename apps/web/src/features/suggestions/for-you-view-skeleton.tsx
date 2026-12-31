import { ViewSkeleton } from '@app/components/view-shell/ViewSkeleton';
import { t } from '@app/lib/i18n';
import { Skeleton } from '@ui';

/** For You while its code loads: the header and suggestion rows. */
export function ForYouViewSkeleton() {
  return (
    <ViewSkeleton.Root asidePreferenceKey="for-you" aside={false}>
      <ViewSkeleton.Main title={t('smallPages.forYou')}>
        <Skeleton.List
          label={t('smallPages.loadingForYou')}
          variant="entity"
          count={8}
          class="px-2"
        />
      </ViewSkeleton.Main>
    </ViewSkeleton.Root>
  );
}
