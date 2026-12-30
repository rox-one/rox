export const ONBOARDING_STEPS = [
  'welcome',
  'work',
  'personal',
  'tools',
  'team',
  'routines',
] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** How the user left a step; analytics records it and skipping can fork. */
export type StepOutcome = 'completed' | 'skipped';

/** The opening slides that share the story stage's measured handoffs. */
export type StoryStep = Extract<OnboardingStep, 'welcome' | 'tools'>;

export const isStoryStep = (step: OnboardingStep): step is StoryStep =>
  step === 'welcome' || step === 'tools';

export function nextOnboardingStep(
  step: OnboardingStep,
  outcome: StepOutcome
): OnboardingStep {
  // Without a first account, offering a second account would be misleading.
  if (step === 'work' && outcome === 'skipped') return 'tools';
  const index = ONBOARDING_STEPS.indexOf(step);
  return ONBOARDING_STEPS[Math.min(index + 1, ONBOARDING_STEPS.length - 1)];
}

export function previousOnboardingStep(
  step: OnboardingStep
): OnboardingStep | undefined {
  const index = ONBOARDING_STEPS.indexOf(step);
  return index > 0 ? ONBOARDING_STEPS[index - 1] : undefined;
}

/** A step name from an earlier flow that may still appear in links. */
export type LegacyOnboardingStep = 'handle' | 'vision' | 'security' | 'plan';
export type OnboardingStepParam = OnboardingStep | LegacyOnboardingStep;

/** A `?step` value that names a current step or a legacy one to migrate. */
export function parseOnboardingStepParam(
  value: unknown
): OnboardingStepParam | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== 'string') return undefined;
  if (
    raw === 'handle' ||
    raw === 'vision' ||
    raw === 'security' ||
    raw === 'plan'
  )
    return raw;
  return ONBOARDING_STEPS.find((step) => step === raw);
}

/**
 * Where to open the flow: saved progress (including legacy names), then a
 * `?step` link, then welcome. A Google sign-up return is passed in as `work`.
 * `teamSkipped` is set when the viewer already belongs to a team.
 * `hasHandle` is set when the viewer already claimed an `@rox.one` handle.
 */
export function restoreOnboardingStep(
  saved: unknown,
  requestedStep?: unknown,
  options: { teamSkipped?: boolean; hasHandle?: boolean } = {}
): OnboardingStep {
  const teamSkipped = options.teamSkipped ?? false;
  const hasHandle = options.hasHandle ?? false;
  const resumed = resumeSavedStep(saved, teamSkipped, hasHandle);
  if (resumed) return resumed;
  const requested = parseOnboardingStepParam(requestedStep);
  return (
    (requested && resumeSavedStep(requested, teamSkipped, hasHandle)) ??
    'welcome'
  );
}

/** Migrate in-progress sessions from earlier flows without losing OAuth returns. */
function resumeSavedStep(
  saved: unknown,
  teamSkipped: boolean,
  hasHandle: boolean
): OnboardingStep | undefined {
  if (typeof saved !== 'string') return undefined;
  if (
    saved === 'handle' ||
    saved === 'email' ||
    saved === 'vision' ||
    saved === 'security'
  )
    return hasHandle ? 'work' : 'welcome';
  if (saved.startsWith('connect-')) return 'tools';
  // The paid-plan step sat after the team step; resume at its successor.
  if (saved === 'plan' || saved === 'building' || saved === 'summary')
    return teamSkipped ? 'routines' : 'team';
  return ONBOARDING_STEPS.find((step) => step === saved);
}

export type StepProgressOptions = {
  /** Omit `personal` when the work inbox step was skipped. */
  personalSkipped?: boolean;
  /** Omit `team` when the viewer already belongs to a team. */
  teamSkipped?: boolean;
  /** Include `routines` only when routine suggestions are enabled. */
  routinesEnabled?: boolean;
};

export type OnboardingProgressState = {
  steps: OnboardingStep[];
  current: OnboardingStep;
  /** 0-based active index within `steps`. */
  index: number;
  total: number;
};

/** Returns the ordered steps actually shown to this user in onboarding. */
export function visibleOnboardingSteps(
  options: StepProgressOptions = {}
): OnboardingStep[] {
  return ONBOARDING_STEPS.filter((step) => {
    if (step === 'personal' && options.personalSkipped) return false;
    if (step === 'team' && options.teamSkipped) return false;
    if (step === 'routines' && !options.routinesEnabled) return false;
    return true;
  });
}

/** Computes the active step position inside the dynamically filtered flow. */
export function onboardingStepProgress(
  current: OnboardingStep,
  options: StepProgressOptions = {}
): OnboardingProgressState {
  const steps = visibleOnboardingSteps(options);
  const rawIndex = steps.indexOf(current);
  if (rawIndex >= 0) {
    return { steps, current, index: rawIndex, total: steps.length };
  }
  const order = ONBOARDING_STEPS.indexOf(current);
  const precedingCount = steps.filter(
    (step) => ONBOARDING_STEPS.indexOf(step) < order
  ).length;
  return {
    steps,
    current,
    index: Math.min(precedingCount, Math.max(0, steps.length - 1)),
    total: steps.length,
  };
}
