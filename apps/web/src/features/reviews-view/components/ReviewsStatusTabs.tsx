import { t } from '@app/lib/i18n';
import { isTouchDevice } from '@core/mobile/isTouchDevice';
import CheckCircleIcon from '@icon/system/regular/check-circle.svg';
import GitMergeIcon from '@icon/system/regular/git-merge.svg';
import GitPullRequestIcon from '@icon/system/regular/git-pull-request.svg';
import IssueIcon from '@icon/system/regular/record.svg';
import StackIcon from '@icon/system/regular/stack.svg';
import { Tabs } from '@ui';
import type { ReviewsStatusTabId } from '../reviews-types';

export type ReviewsStatusSubject = 'pull_requests' | 'issues';

/**
 * Open, Closed, or All, left to right. A merged pull request counts as closed.
 */
export function getReviewsStatusTabs(
  subject: ReviewsStatusSubject = 'pull_requests'
) {
  const issues = subject === 'issues';
  return [
    {
      value: 'open',
      label: t('reviewsView.statusOpen'),
      icon: issues ? IssueIcon : GitPullRequestIcon,
    },
    {
      value: 'closed',
      label: t('reviewsView.statusClosed'),
      icon: issues ? CheckCircleIcon : GitMergeIcon,
    },
    {
      value: 'all',
      label: t('reviewsView.statusAll'),
      icon: StackIcon,
    },
  ] as const satisfies readonly {
    value: ReviewsStatusTabId;
    label: string;
    icon: unknown;
  }[];
}

/** Open, Closed, or All pull requests or issues. */
export function ReviewsStatusTabs(props: {
  value: ReviewsStatusTabId | undefined;
  onChange: (value: ReviewsStatusTabId) => void;
  /** What the status belongs to; pull requests by default. */
  subject?: ReviewsStatusSubject;
  /** Icons alone, each named by its tooltip, when the header runs short. */
  iconOnly?: boolean;
  class?: string;
  ref?: (element: HTMLElement) => void;
}) {
  return (
    <Tabs
      ref={props.ref}
      aria-label={
        props.subject === 'issues'
          ? t('reviewsView.issueStatusLabel')
          : t('reviewsView.statusLabel')
      }
      touch="inset"
      fullWidth={isTouchDevice()}
      iconOnly={props.iconOnly}
      class={props.class}
      options={[...getReviewsStatusTabs(props.subject)]}
      value={props.value}
      onChange={props.onChange}
    />
  );
}
