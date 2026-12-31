// Anonymous, tab-local handoff across the full-page login redirects. Never
// persist the input URL, source text, user identity, task ID or draft contents.
export type DemoCase = 'support' | 'meeting' | 'contract';
type Arm = 'team' | 'proof';
type Journey = {
  demo?: DemoCase;
  arm?: Arm;
  started: number;
  entered: boolean;
  dismissed: boolean;
  activated: boolean;
};
const key = 'rox.demo.journey.v1';
const lifetime = 24 * 60 * 60 * 1000;

function demoCase(value: unknown) {
  if (value === 'support' || value === 'meeting' || value === 'contract')
    return value;
}
function armOf(value: unknown) {
  if (value === 'team' || value === 'proof') return value;
}
function save(data: Journey) {
  try {
    sessionStorage.setItem(key, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}
export function readJourney(): Journey | undefined {
  try {
    const data = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (!data) return;
    const demo = demoCase(data.demo);
    const arm = armOf(data.arm);
    const started = data.started;
    const age = Date.now() - started;
    if (
      (!demo && !arm) ||
      typeof started !== 'number' ||
      age < 0 ||
      age >= lifetime
    ) {
      sessionStorage.removeItem(key);
      return;
    }
    return {
      demo,
      arm,
      started,
      entered: data.entered === true,
      dismissed: data.dismissed === true,
      activated: data.activated === true,
    };
  } catch {
    return;
  }
}

export function trainingRequested() {
  const state = readJourney();
  return Boolean(state?.demo && !state.dismissed);
}

export function rememberDemoJourney(
  location: Pick<Location, 'search' | 'pathname'> = window.location
) {
  if (!/^\/(?:app\/)?(?:login|signup|onboarding)\/?$/.test(location.pathname))
    return;
  const query = new URLSearchParams(location.search);
  const demo = demoCase(query.get('roxDemo'));
  const arm = armOf(query.get('roxHeadline'));
  if (!demo && !arm) return;
  const old = readJourney();
  if (old && old.arm === arm && old.demo === demo) return;
  save({
    demo,
    arm,
    started: old?.started ?? Date.now(),
    entered: old?.entered ?? false,
    dismissed: false,
    activated: old?.activated ?? false,
  });
}

export type DemoTrack = (
  event: string,
  data: { demo?: DemoCase; arm?: Arm }
) => void;
export function enterDemo(track: DemoTrack) {
  const state = readJourney();
  if (!state) return;
  if (!state.entered && save({ ...state, entered: true }))
    track('rox_demo_signed_in', { demo: state.demo, arm: state.arm });
  return state.dismissed ? undefined : state.demo;
}

export function dismissDemo() {
  const state = readJourney();
  if (state) save({ ...state, dismissed: true });
}

export const sampleTaskKey = (demo: DemoCase) => 'rox-demo-' + demo;

// Registered only while the authenticated application is mounted.
let sink: DemoTrack | undefined;
export function watchFirstTask(track: DemoTrack) {
  sink = track;
  return () => {
    if (sink === track) sink = undefined;
  };
}

export function taskConfirmed(contextKey?: string) {
  if (!sink || contextKey?.startsWith('rox-demo-')) return;
  const state = readJourney();
  if (!state?.entered || state.activated) return;
  if (save({ ...state, activated: true }))
    sink('rox_demo_first_task', { demo: state.demo, arm: state.arm });
}
