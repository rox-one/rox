import type { ResultError } from '@core/util/result';

export const MONTHLY_RUNS_ERROR = 'MONTHLY_RUNS' as const;

/** The scheduler's code for a run past the month's runs of the owner's plan. */
const MONTHLY_RUNS_USED_UP = 'monthly_runs_used_up';

/** A run refused because its owner's plan has no runs left this month. */
export type MonthlyRunsError = ResultError<typeof MONTHLY_RUNS_ERROR>;

export function isMonthlyRunsError(error: unknown): error is MonthlyRunsError {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === MONTHLY_RUNS_ERROR &&
    'message' in error &&
    typeof error.message === 'string'
  );
}

/** Only the refusal of a run past the month's; other 402s are unrelated. */
export async function readMonthlyRunsError(
  response: Response
): Promise<MonthlyRunsError | undefined> {
  if (response.status !== 402) return;
  try {
    const body: unknown = await response.clone().json();
    if (
      typeof body === 'object' &&
      body !== null &&
      'code' in body &&
      body.code === MONTHLY_RUNS_USED_UP &&
      'error' in body &&
      typeof body.error === 'string'
    ) {
      return { code: MONTHLY_RUNS_ERROR, message: body.error };
    }
  } catch {
    // A malformed or non-JSON payment response is not this refusal.
  }
}
