import { SoupListSkeleton } from '@app/features/next-soup/soup-view/soup-list-skeleton';
import { t } from '@app/lib/i18n';

/** A folder before its contents load, at the soup list's row geometry. */
export function ProjectBlockSkeleton() {
  return (
    <div class="size-full overflow-hidden touch:pt-(--mobile-content-inset-top)">
      <SoupListSkeleton label={t('smallPages.loadingFolder')} count={6} />
    </div>
  );
}
