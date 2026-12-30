import { describe, expect, it } from 'vitest';
import { canBypassOnboarding, isMacroStaffEmail } from './staff';
import {
  ONBOARDING_STEPS,
  onboardingStepProgress,
  restoreOnboardingStep,
  visibleOnboardingSteps,
} from './steps';

describe('onboarding steps', () => {
  it('contains no removed handle, features, security, or paid-plan steps', () => {
    expect(ONBOARDING_STEPS).not.toContain('handle');
    expect(ONBOARDING_STEPS).not.toContain('vision');
    expect(ONBOARDING_STEPS).not.toContain('security');
    expect(ONBOARDING_STEPS).not.toContain('plan');
  });

  it.each([
    ['handle', 'welcome'],
    ['email', 'welcome'],
    ['connect-linear', 'tools'],
    ['building', 'team'],
    ['summary', 'team'],
    ['vision', 'welcome'],
    ['security', 'welcome'],
    ['plan', 'team'],
    ['personal', 'personal'],
    ['team', 'team'],
  ])('migrates %s to %s when handle is missing', (saved, expected) => {
    expect(restoreOnboardingStep(saved)).toBe(expected);
  });

  it.each([
    ['handle', 'work'],
    ['email', 'work'],
    ['vision', 'work'],
    ['security', 'work'],
  ])('migrates %s to %s when handle is already claimed', (saved, expected) => {
    expect(restoreOnboardingStep(saved, undefined, { hasHandle: true })).toBe(
      expected
    );
  });

  it('never restores a removed step', () => {
    for (const saved of ONBOARDING_STEPS) {
      expect(restoreOnboardingStep(saved)).toBe(saved);
    }
    expect(restoreOnboardingStep('handle')).not.toBe('handle');
    expect(restoreOnboardingStep('vision')).not.toBe('vision');
    expect(restoreOnboardingStep('security')).not.toBe('security');
    expect(restoreOnboardingStep('plan')).not.toBe('plan');
  });

  it('moves a legacy plan past a skipped team step', () => {
    expect(
      restoreOnboardingStep('plan', undefined, { teamSkipped: true })
    ).toBe('routines');
    expect(
      restoreOnboardingStep('building', undefined, { teamSkipped: true })
    ).toBe('routines');
  });

  it.each([undefined, null, {}, 17, 'unknown'])(
    'starts safely for invalid saved steps',
    (saved) => {
      expect(restoreOnboardingStep(saved)).toBe('welcome');
    }
  );

  it('opens a valid step link when nothing is saved', () => {
    expect(restoreOnboardingStep(undefined, 'work')).toBe('work');
    expect(restoreOnboardingStep(undefined, 'tools')).toBe('tools');
  });

  it('migrates removed step links instead of restoring them', () => {
    expect(restoreOnboardingStep(undefined, 'plan')).toBe('team');
    expect(restoreOnboardingStep(undefined, 'handle')).toBe('welcome');
    expect(
      restoreOnboardingStep(undefined, 'handle', { hasHandle: true })
    ).toBe('work');
    expect(restoreOnboardingStep(undefined, 'vision')).toBe('welcome');
    expect(restoreOnboardingStep(undefined, 'security')).toBe('welcome');
    expect(
      restoreOnboardingStep(undefined, 'security', { hasHandle: true })
    ).toBe('work');
    expect(
      restoreOnboardingStep(undefined, 'plan', { teamSkipped: true })
    ).toBe('routines');
    for (const requested of ['building', 'nope', 'email'])
      expect(restoreOnboardingStep(undefined, requested)).toBe('welcome');
  });

  it('prefers saved progress over the step link', () => {
    expect(restoreOnboardingStep('team', 'security')).toBe('team');
    expect(restoreOnboardingStep('email', 'plan')).toBe('welcome');
    expect(restoreOnboardingStep('email', 'plan', { hasHandle: true })).toBe(
      'work'
    );
  });
});

const testMailbox = 'onboarding-test@';

describe('canBypassOnboarding', () => {
  it('shows Bypass for @rox.one accounts', () => {
    expect(canBypassOnboarding(`${testMailbox}rox.one`)).toBe(true);
    expect(canBypassOnboarding(`${testMailbox.toUpperCase()}Rox.one`)).toBe(
      true
    );
    expect(canBypassOnboarding(`  ${testMailbox}rox.one  `)).toBe(true);
  });

  it('hides Bypass from everyone else', () => {
    expect(canBypassOnboarding('test-user@example.com')).toBe(false);
    expect(canBypassOnboarding(`${testMailbox}notmacro.com`)).toBe(false);
    expect(canBypassOnboarding(undefined)).toBe(false);
    expect(canBypassOnboarding('not-an-email')).toBe(false);
  });
});

describe('isMacroStaffEmail', () => {
  it('matches only the rox.one domain', () => {
    expect(isMacroStaffEmail(`${testMailbox}rox.one`)).toBe(true);
    expect(isMacroStaffEmail(`${testMailbox}Rox.one`)).toBe(true);
    expect(isMacroStaffEmail(`${testMailbox}sub.rox.one`)).toBe(false);
    expect(isMacroStaffEmail('test-user@example.com')).toBe(false);
  });
});

describe('onboarding step progress', () => {
  it('shows all six steps for a solo creator when routine suggestions are enabled', () => {
    expect(visibleOnboardingSteps({ routinesEnabled: true })).toEqual([
      'welcome',
      'work',
      'personal',
      'tools',
      'team',
      'routines',
    ]);
  });

  it('hides routines when disabled and hides team for invited members', () => {
    expect(visibleOnboardingSteps({ routinesEnabled: false })).toEqual([
      'welcome',
      'work',
      'personal',
      'tools',
      'team',
    ]);
    expect(
      visibleOnboardingSteps({ teamSkipped: true, routinesEnabled: false })
    ).toEqual(['welcome', 'work', 'personal', 'tools']);
    expect(
      visibleOnboardingSteps({
        personalSkipped: true,
        teamSkipped: true,
        routinesEnabled: false,
      })
    ).toEqual(['welcome', 'work', 'tools']);
  });

  it('computes accurate 0-based active indices and clamps filtered steps', () => {
    expect(
      onboardingStepProgress('tools', {
        personalSkipped: true,
        teamSkipped: true,
        routinesEnabled: true,
      })
    ).toEqual({
      steps: ['welcome', 'work', 'tools', 'routines'],
      current: 'tools',
      index: 2,
      total: 4,
    });
    expect(
      onboardingStepProgress('team', {
        teamSkipped: true,
        routinesEnabled: false,
      })
    ).toEqual({
      steps: ['welcome', 'work', 'personal', 'tools'],
      current: 'team',
      index: 3,
      total: 4,
    });
  });
});
