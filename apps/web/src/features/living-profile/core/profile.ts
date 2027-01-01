import { PROFILE_AREAS, type ProfileArea, type ProfileSource } from './route';

/** Questions about the person, by area. */
export const TOPICS_BY_AREA = {
  work: ['workRole', 'workCompany', 'workResponsibility', 'workCustomers'],
  goals: ['goalsQuarter', 'goalsWeek', 'goalsYear', 'goalsAvoid'],
  projects: [
    'projectsCurrent',
    'projectsDeadlines',
    'projectsRisks',
    'projectsNext',
  ],
  people: [
    'peopleClosest',
    'peopleSubjects',
    'peopleChannels',
    'peopleReplies',
  ],
  rhythm: ['rhythmFocus', 'rhythmMeetings', 'rhythmMail', 'rhythmRest'],
  voice: ['voiceTone', 'voiceLength', 'voiceWords', 'voiceAudiences'],
  decisions: [
    'decisionsCriteria',
    'decisionsAdvisers',
    'decisionsSpeed',
    'decisionsSettled',
  ],
  rules: ['rulesWithoutAsking', 'rulesAskFirst', 'rulesNever', 'rulesAnswers'],
  skills: ['skillsStrong', 'skillsGrowing', 'skillsDelegated'],
  tools: ['toolsDaily', 'toolsOccasional', 'toolsDropped'],
  promises: ['promisesOwed', 'promisesAwaited'],
  interests: ['interestsReading', 'interestsLearning', 'interestsFollowing'],
} as const satisfies Record<ProfileArea, readonly string[]>;
export type ProfileTopic = (typeof TOPICS_BY_AREA)[ProfileArea][number];

/** Levels of understanding, lowest first. */
export const PROFILE_LEVELS = [
  'acquaintance',
  'habits',
  'connections',
  'foresight',
  'trust',
] as const;
export type ProfileLevel = (typeof PROFILE_LEVELS)[number];

export type Accuracy = { hits: number; checked: number };

export type ProfileFact = {
  id: string;
  topic: ProfileTopic;
  area: ProfileArea;
  text: string;
  /** A guess of the app's, or something the person agreed with. */
  status: 'guess' | 'confirmed';
  /** From 0 to 100. */
  confidence: number;
  sources: readonly ProfileSource[];
  noticedAt: string;
  supportedAt: string;
};

export type ProfileEvidence = {
  source: ProfileSource;
  text: string;
  observedAt: string;
};

export type ProfileChange =
  | 'noticed'
  | 'strengthened'
  | 'weakened'
  | 'refined'
  | 'confirmed'
  | 'corrected'
  | 'told';

export type ProfileHistoryEntry = {
  change: ProfileChange;
  confidence: number;
  changedAt: string;
};

export type Explanation = 'exception' | 'changed';

export type ProfilePrediction = {
  id: string;
  factId: string;
  area: ProfileArea;
  text: string;
  dueAt: string;
  outcome: 'open' | 'hit' | 'miss' | 'unclear';
  outcomeText?: string | null;
  explanation?: Explanation | null;
};

export type AreaProgress = {
  area: ProfileArea;
  facts: number;
  confirmed: number;
  confidence: number;
  gaps: readonly ProfileTopic[];
  accuracy: Accuracy;
};

export type SourceProgress = {
  source: ProfileSource;
  enabled: boolean;
  areas: readonly { area: ProfileArea; facts: number }[];
  accuracy: Accuracy;
};

export type ProfileOverview = {
  settings: {
    sources: readonly ProfileSource[];
    startedAt: string;
    lastReadAt?: string | null;
  };
  facts: number;
  accuracy: Accuracy;
  understanding: {
    level: ProfileLevel;
    factsToNext: number;
    hitsToNext: number;
  };
  areas: readonly AreaProgress[];
  sources: readonly SourceProgress[];
  predictions: readonly ProfilePrediction[];
};

export type ProfileFacts = {
  facts: readonly ProfileFact[];
  forgotten: readonly { id: string; topic: ProfileTopic; text: string }[];
  closedTopics: readonly ProfileTopic[];
};

export type ProfileFactDetail = {
  fact: ProfileFact;
  evidence: readonly ProfileEvidence[];
  history: readonly ProfileHistoryEntry[];
  predictions: readonly ProfilePrediction[];
};

/** What the person switches on before anything is read. */
export const SUGGESTED_SOURCES: readonly ProfileSource[] = [
  'tasks',
  'calendar',
  'documents',
  'agents',
  'github',
];

/** Sources a person switches; what they say themselves is always used. */
export const isSwitchable = (source: ProfileSource) => source !== 'person';

/** The share of true predictions in percent, unknown before the first check. */
export const accuracyPercent = ({ hits, checked }: Accuracy) =>
  checked > 0 ? Math.round((hits / checked) * 100) : undefined;

export const AREA_OF_TOPIC = Object.fromEntries(
  PROFILE_AREAS.flatMap((area) =>
    TOPICS_BY_AREA[area].map((topic) => [topic, area] as const)
  )
) as Record<ProfileTopic, ProfileArea>;

/** Guesses to agree with first: the newest the person has not judged. */
export const unjudged = (facts: readonly ProfileFact[]) =>
  facts
    .filter((fact) => fact.status === 'guess')
    .toSorted((a, b) => Date.parse(b.noticedAt) - Date.parse(a.noticedAt));

/** Facts that go with a source: no other one of them is left switched on. */
export function factsRestingOnlyOn(
  source: ProfileSource,
  facts: readonly ProfileFact[]
): number {
  return facts.filter(
    (fact) =>
      fact.status === 'guess' &&
      fact.sources.length > 0 &&
      fact.sources.every((own) => own === source)
  ).length;
}

const DAY = 86_400_000;
/** From just supported to this many days ago, a line goes from bright to dim. */
const DIM_AFTER_DAYS = 90;

/** 1 for something supported today, 0 for something long unsupported. */
export const freshness = (supportedAt: string, now: Date) =>
  Math.max(
    0,
    1 - (now.getTime() - Date.parse(supportedAt)) / (DIM_AFTER_DAYS * DAY)
  );

/** Up to `count` moments since the start, the last one now. */
export function growthMoments(
  startedAt: string,
  now: Date,
  count: number
): Date[] {
  const start = Date.parse(startedAt);
  const days = (now.getTime() - start) / DAY;
  const steps = Math.min(count, Math.floor(days));
  return Array.from(
    { length: Math.max(0, steps) },
    (_, step) =>
      new Date(start + ((now.getTime() - start) * (step + 1)) / steps)
  );
}
