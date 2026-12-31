import { catchToResult } from '@core/util/result';
import { createSignal } from 'solid-js';

export type SnoozeError =
  | { kind: 'past' }
  | { kind: 'failed' }
  | { kind: 'partial'; saved: number; total: number; remaining: number };

/** Keep failures in the picker so a rejected write can be retried. */
export function createSnoozeController<Item>(options: {
  items: readonly Item[];
  saveItems: (
    items: readonly Item[],
    until: string
  ) => Promise<readonly Item[]>;
  onSaved: (until: string, count: number) => void;
  now?: () => number;
}) {
  const [pending, setPending] = createSignal(false);
  const [error, setError] = createSignal<SnoozeError>();
  const [remainingItems, setRemainingItems] = createSignal(options.items);
  const remainingCount = () => remainingItems().length;
  const submit = async (until: Date) => {
    if (pending() || !remainingCount()) return;
    if (
      !Number.isFinite(until.getTime()) ||
      until.getTime() <= (options.now?.() ?? Date.now())
    ) {
      setError({ kind: 'past' });
      return;
    }
    setPending(true);
    setError(undefined);
    const deadline = until.toISOString();
    const items = remainingItems();
    const result = await catchToResult(() =>
      options.saveItems(items, deadline)
    );
    if (result.isOk()) {
      setRemainingItems(result.value);
    }
    setPending(false);
    if (remainingCount()) {
      const saved = options.items.length - remainingCount();
      setError(
        saved
          ? {
              kind: 'partial',
              saved,
              total: options.items.length,
              remaining: remainingCount(),
            }
          : { kind: 'failed' }
      );
      return;
    }
    options.onSaved(deadline, items.length);
  };
  return { pending, error, remainingCount, submit };
}
