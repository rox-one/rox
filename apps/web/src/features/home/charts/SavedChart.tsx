import {
  createSavedQuestionSource,
  trackQueryDatabase,
} from '@app/features/database-query/queries/app-query-source';
import { refreshInBackground } from '@queries/database-sql/create-database-sql-query';
import { Show } from 'solid-js';
import { ChartFigure } from './ChartFigure';
import type { ChartStep } from './chart-question';

/** Draws the chart again whenever the database changes; shows nothing. */
function FollowDatabase(props: { id: string; onChange: () => void }) {
  trackQueryDatabase(props.id, props.onChange);
  return null;
}

/** A chart of a saved question, read with the access of who looks at it. */
export default function SavedChart(props: {
  queryId: string;
  databaseId?: string;
  step: ChartStep;
  title: string;
}) {
  const source = createSavedQuestionSource(() => props.queryId);
  return (
    <>
      <Show when={props.databaseId} keyed>
        {(id) => (
          <FollowDatabase
            id={id}
            onChange={() => refreshInBackground(source)}
          />
        )}
      </Show>
      <ChartFigure source={source} step={props.step} title={props.title} />
    </>
  );
}
