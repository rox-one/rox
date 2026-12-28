import { Show } from 'solid-js';
import { MonthlyRunsMeter } from './components/monthly-runs';
import { useMonthlyRuns } from './queries/monthly-runs';

/** The person's routine runs this month; nothing until they are known. */
export function RoutineMonthlyRuns(props: { class?: string }) {
  const runs = useMonthlyRuns();
  return (
    <Show when={runs()}>
      {(runs) => <MonthlyRunsMeter runs={runs()} class={props.class} />}
    </Show>
  );
}
