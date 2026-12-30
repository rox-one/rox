import { VIEW_SHELL_TOUR } from '@app/components/view-shell/tour';
import { defineViewTour } from '@app/features/tours/core/view-tour';
import { t } from '@app/lib/i18n';

export const documentsTour = defineViewTour({
  id: 'documents',
  get title() {
    return t('drive.tourTitle');
  },
  connector: { kind: 'mcp', label: 'Notion', apps: ['notion'] },
  video: {
    youtubeId: 'V8wE8Hq5_qw',
    get title() {
      return t('drive.tourVideoTitle');
    },
    duration: '1:09',
  },
  steps: [
    {
      target: VIEW_SHELL_TOUR.aside,
      entry: VIEW_SHELL_TOUR.sidebarToggle,
      get entryLabel() {
        return t('drive.tourSidebarEntry');
      },
      get title() {
        return t('drive.tourIdeasTitle');
      },
      get description() {
        return t('drive.tourIdeasText');
      },
    },
    {
      target: VIEW_SHELL_TOUR.main,
      get title() {
        return t('drive.tourContextTitle');
      },
      get description() {
        return t('drive.tourContextText');
      },
    },
    {
      target: VIEW_SHELL_TOUR.topBar,
      get title() {
        return t('drive.tourTogetherTitle');
      },
      get description() {
        return t('drive.tourTogetherText');
      },
    },
  ],
});
