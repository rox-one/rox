import { t } from '@app/lib/i18n';
import type { AccessLevel } from '../core/types';

/** The levels' names, read when shown so they follow the interface language. */
export const LEVEL_LABELS: Readonly<Record<AccessLevel, string>> = {
  get view() {
    return t('accessRequests.levelView');
  },
  get comment() {
    return t('accessRequests.levelComment');
  },
  get edit() {
    return t('accessRequests.levelEdit');
  },
  get owner() {
    return t('accessRequests.levelOwner');
  },
};
