import { t } from '@app/lib/i18n';
import { isNativeMobilePlatform } from '@core/mobile/isNativeMobilePlatform';

let layer = 0;

export const MarkdownStackingContext = {
  Base: layer++,
  Highlights: layer++,
  Decorators: layer++,
  Accessories: layer++,
} as const;

export enum MarkdownEditorErrors {
  EMPTY_SOURCE = 'EMPTY_SOURCE',
  JSON_PARSE_ERROR = 'JSON_PARSE_ERROR',
  VERSION_MISMATCH_ERROR = 'VERSION_MISMATCH_ERROR',
  STAGING_VERSION_MISMATCH_ERROR = 'STAGING_VERSION_MISMATCH_ERROR',
}

const MarkdownEditorErrorDescriptions: Record<
  MarkdownEditorErrors,
  () => string
> = {
  [MarkdownEditorErrors.EMPTY_SOURCE]: () => t('noteEditor.errorNoContent'),
  [MarkdownEditorErrors.JSON_PARSE_ERROR]: () => t('noteEditor.errorParse'),
  // The native mobile app has no way to refresh a page, so tell those users to
  // relaunch the app instead.
  [MarkdownEditorErrors.VERSION_MISMATCH_ERROR]: () =>
    isNativeMobilePlatform()
      ? t('noteEditor.errorVersionApp')
      : t('noteEditor.errorVersionWeb'),
  [MarkdownEditorErrors.STAGING_VERSION_MISMATCH_ERROR]: () =>
    'This doc has been updated on an incompatible version of staging. If you are seeing this message, please open the document on staging to edit.',
};

export const getErrorDescription = (
  errorType: MarkdownEditorErrors
): string => {
  return MarkdownEditorErrorDescriptions[errorType]();
};
