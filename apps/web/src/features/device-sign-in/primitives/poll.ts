import { fireAndForget } from '@core/util/fireAndForget';

/** Runs `check` every `everyMs` until it answers `true` or is stopped. */
export function poll(check: () => Promise<boolean>, everyMs: number) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = async () => {
    const done = await check();
    if (!done && !stopped) schedule();
  };
  const schedule = () => {
    timer = setTimeout(() => fireAndForget(run(), 'device-sign-in'), everyMs);
  };
  schedule();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
