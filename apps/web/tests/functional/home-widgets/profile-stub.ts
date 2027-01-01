import type { Route } from '@playwright/test';
import { PROFILE_AREAS } from '../../../src/features/living-profile/core/route';
import type {
  LivingProfileFactDetail,
  LivingProfileFacts,
  LivingProfileState,
} from '../../../src/lib/service-clients/service-auth/generated/schemas';

const PATH = '/auth/user/living-profile';
const LEARNED = '2026-01-05T09:00:00Z';

type StubGuess = { id: string; text: string };

export type StubProfile = {
  /** The person agreed to have a profile. */
  started: boolean;
  guesses: StubGuess[];
  confirmed: string[];
  /** Holds the answers back until it resolves, as a slow server does. */
  after?: Promise<void>;
};

const overview = (stub: StubProfile): LivingProfileState => ({
  profile: stub.started
    ? {
        settings: {
          sources: ['calendar'],
          startedAt: LEARNED,
          lastReadAt: LEARNED,
        },
        facts: stub.guesses.length,
        accuracy: { hits: 7, checked: 9 },
        understanding: {
          level: 'acquaintance',
          factsToNext: 20,
          hitsToNext: 0,
        },
        areas: PROFILE_AREAS.map((area) => ({
          area,
          facts: area === 'rhythm' ? stub.guesses.length : 0,
          confirmed: 0,
          confidence: area === 'rhythm' ? 70 : 0,
          gaps: [],
          accuracy: { hits: 0, checked: 0 },
        })),
        sources: [],
        growth: [],
        predictions: [],
      }
    : null,
});

const facts = (stub: StubProfile): LivingProfileFacts => ({
  facts: stub.guesses.map(({ id, text }) => ({
    id,
    text,
    area: 'rhythm',
    topic: 'rhythmMeetings',
    status: stub.confirmed.includes(id) ? 'confirmed' : 'guess',
    confidence: 70,
    sources: ['calendar'],
    noticedAt: LEARNED,
    supportedAt: LEARNED,
  })),
  forgotten: [],
  closedTopics: [],
});

const detail = (stub: StubProfile, id: string): LivingProfileFactDetail => ({
  fact: facts(stub).facts.find((fact) => fact.id === id)!,
  evidence: [],
  history: [],
  predictions: [],
});

/** Answers a request about the profile; `false` when it is about another. */
export async function answerProfile(
  route: Route,
  stub: StubProfile
): Promise<boolean> {
  const { pathname } = new URL(route.request().url());
  if (!pathname.startsWith(PATH)) return false;
  await stub.after;
  const fact = /\/facts\/([^/]+)$/.exec(pathname);
  if (fact) {
    if (route.request().method() === 'PUT') stub.confirmed.push(fact[1]!);
    await route.fulfill({ json: detail(stub, fact[1]!) });
    return true;
  }
  const json = pathname.endsWith('/facts') ? facts(stub) : overview(stub);
  await route.fulfill({ json });
  return true;
}
