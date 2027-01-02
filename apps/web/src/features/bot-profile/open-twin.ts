import { globalSplitManager } from '@app/signal/splitLayout';

/** Opens what the app has learned about the viewer, beside what they look at. */
export const openTwin = () =>
  globalSplitManager()?.openWithSplit(
    { type: 'component', id: 'living-profile' },
    { activate: true, preferNewSplit: true }
  );
