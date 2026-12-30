import type { Language } from '@app/lib/i18n';
import type { RegisteredSkillSummary } from '@service-storage/skills';
import catchMeUpRu from './ru/catch-me-up.md?raw';
import codeAndDataAnalysisRu from './ru/code-and-data-analysis.md?raw';
import composeRoutinesRu from './ru/compose-routines.md?raw';
import configureAgentRu from './ru/configure-agent.md?raw';
import documentStructuringRu from './ru/document-structuring.md?raw';
import knowledgeBaseFilingRu from './ru/knowledge-base-filing.md?raw';
import meetingActionExtractionRu from './ru/meeting-action-extraction.md?raw';
import researchAndSynthesisRu from './ru/research-and-synthesis.md?raw';
import routineDraftingRu from './ru/routine-drafting.md?raw';
import whatIDidYesterdayRu from './ru/what-i-did-yesterday.md?raw';
import semanticCompressionRu from './ru/semantic-compression.md?raw';
import systemPromptsRu from './ru/system-prompts.md?raw';
import toolPromptOptimizationRu from './ru/tool-prompt-optimization.md?raw';
import brainstormingRu from './ru/brainstorming.md?raw';
import writingPlansRu from './ru/writing-plans.md?raw';
import testDrivenDevelopmentRu from './ru/test-driven-development.md?raw';
import systematicDebuggingRu from './ru/systematic-debugging.md?raw';
import subagentDrivenDevelopmentRu from './ru/subagent-driven-development.md?raw';
import dispatchingParallelAgentsRu from './ru/dispatching-parallel-agents.md?raw';
import verificationBeforeCompletionRu from './ru/verification-before-completion.md?raw';
import requestingCodeReviewRu from './ru/requesting-code-review.md?raw';
import receivingCodeReviewRu from './ru/receiving-code-review.md?raw';
import modernWebGuidanceRu from './ru/modern-web-guidance.md?raw';
import chromeExtensionsRu from './ru/chrome-extensions.md?raw';
import firebaseFirestoreRu from './ru/firebase-firestore.md?raw';
import firebaseAuthBasicsRu from './ru/firebase-auth-basics.md?raw';
import firebaseSecurityRulesAuditorRu from './ru/firebase-security-rules-auditor.md?raw';
import googleAntigravitySdkRu from './ru/google-antigravity-sdk.md?raw';
import gdocsRu from './ru/gdocs.md?raw';
import gsheetsRu from './ru/gsheets.md?raw';
import gdriveRu from './ru/gdrive.md?raw';
import gmailRu from './ru/gmail.md?raw';
import gcalendarRu from './ru/gcalendar.md?raw';
import githubRu from './ru/github.md?raw';
import literatureSearchOpenalexRu from './ru/literature-search-openalex.md?raw';
import pubmedDatabaseRu from './ru/pubmed-database.md?raw';
import cheminformaticsCoreRu from './ru/cheminformatics-core.md?raw';
import hexagonalArchitectureRu from './ru/hexagonal-architecture.md?raw';
import queryWritingRu from './ru/query-writing.md?raw';
import migrationReviewRu from './ru/migration-review.md?raw';
import instrumentationRu from './ru/instrumentation.md?raw';
import postmortemRu from './ru/postmortem.md?raw';
import writingTypescriptUnitTestsRu from './ru/writing-typescript-unit-tests.md?raw';

/**
 * Translations of the skills Rox ships, for reading only. An agent always runs
 * the stored original, whose SHA-256 digest its bindings are pinned to, so a
 * translated body names the digest it was made from and is never shown for
 * another revision.
 */
type BuiltinSkillText = {
  title: string;
  description: string;
  body: {
    sourceSha256: string;
    markdown: string;
    /** `summary` retells a long original instead of translating every line. */
    coverage: 'full' | 'summary';
  };
};

const RU: Record<string, BuiltinSkillText> = {
  'research-and-synthesis': {
    title: 'Исследование и синтез',
    description:
      'Планирует поиск по нескольким источникам, перепроверяет первичные данные и готовит справку, по которой можно принять решение.',
    body: {
      sourceSha256:
        '87639f283ab2c323fcbe8682cd28174b6b9bc74795a187fc1d7b283ff634348b',
      markdown: researchAndSynthesisRu,
      coverage: 'full',
    },
  },
  'document-structuring': {
    title: 'Структурирование документа',
    description:
      'Превращает черновые заметки в чёткие спецификации, записки и технические документы, которые легко просматривать.',
    body: {
      sourceSha256:
        'a49adf83a4a8a2fd5e3c86a184d9658828908661be646a7fec6297a3d2c346ef',
      markdown: documentStructuringRu,
      coverage: 'full',
    },
  },
  'meeting-action-extraction': {
    title: 'Итоги и задачи встречи',
    description:
      'Находит в заметках и расшифровках встреч решения, ответственных, сроки, препятствия и последующие задачи.',
    body: {
      sourceSha256:
        '9e53656d2755810e3696b2dd3e72147b016fb1a48f8b456867d0cf321049cda3',
      markdown: meetingActionExtractionRu,
      coverage: 'full',
    },
  },
  'routine-drafting': {
    title: 'Составление автоматизации',
    description:
      'Проектирует автоматизации по расписанию: понятный запуск, ограниченные входные данные, пробная проверка и краткая сводка.',
    body: {
      sourceSha256:
        '255b77f53e6f680299c8078388c1f1d97f20b747ba578f750eca474c1a36f040',
      markdown: routineDraftingRu,
      coverage: 'full',
    },
  },
  'knowledge-base-filing': {
    title: 'Разбор в базу знаний',
    description:
      'Раскладывает записи из Универсальных входящих по группам Базы знаний: приводит в порядок названия, теги, краткие описания и связи.',
    body: {
      sourceSha256:
        '53bd39828b0d05c9988719bd4ef1a233338cfc2f2fae1d3adcaf42fde64fd951',
      markdown: knowledgeBaseFilingRu,
      coverage: 'full',
    },
  },
  'code-and-data-analysis': {
    title: 'Анализ кода и данных',
    description:
      'Ищет причины ошибок по гипотезам, проверяет SQL и наборы данных, граничные условия и воспроизводимость результата.',
    body: {
      sourceSha256:
        'ac1306e9f478df6555f3674fc8ed94029e6766b74eea1bc3378a2816ede46eeb',
      markdown: codeAndDataAnalysisRu,
      coverage: 'full',
    },
  },
  'catch-me-up': {
    title: 'Что я пропустил',
    description:
      'Рассказывает, что изменилось в почте, сообщениях, задачах и документах с вашего последнего визита.',
    body: {
      sourceSha256:
        '27c7b5555d976c6ecdee56ec8aa85ee56d6736afb769659a016e01cde8d5fb52',
      markdown: catchMeUpRu,
      coverage: 'full',
    },
  },
  'what-i-did-yesterday': {
    title: 'Что я делал вчера',
    description:
      'Собирает по вашей активности итог вчерашнего дня: для планёрки или ежедневной заметки.',
    body: {
      sourceSha256:
        '4f8810638cd812366c267425e9a6d8dbecee66775676ab4ea811134bd9c5036e',
      markdown: whatIDidYesterdayRu,
      coverage: 'full',
    },
  },
  'configure-agent': {
    title: 'Настройка агента',
    description:
      'Создаёт или меняет вашего агента: инструкции, инструменты, приложения и модель.',
    body: {
      sourceSha256:
        '72634ec2655d5eb8b542647ffddc4b00dad333eb34f614b205f6edc1e441e276',
      markdown: configureAgentRu,
      coverage: 'full',
    },
  },
  'compose-routines': {
    title: 'Создание автоматизаций',
    description:
      'Составляет или меняет автоматизацию: запуск по расписанию или событию, шаги агента и шаги с кодом.',
    body: {
      sourceSha256:
        '332c4f05de27c4d0f6020c82559610d75ca702a900a68783d99e8e7588c9e7b5',
      markdown: composeRoutinesRu,
      coverage: 'summary',
    },
  },
  'semantic-compression': {
    title: "Семантическое сжатие",
    description: "Переупаковывает многословные промпты, спецификации и описания инструментов в плотный телеграфный стиль без потери обязательных правил и граничных случаев.",
    body: {
      sourceSha256:
        '65ead0680a5813949dcd6714634f73b6604be12d8d5034afc7c526abe92d2a03',
      markdown: semanticCompressionRu,
      coverage: 'full',
    },
  },
  'system-prompts': {
    title: "Системные промпты",
    description: "Помогает писать чёткие и однозначные системные промпты, описания инструментов и инструкции агентов со структурными тегами и ключевыми словами RFC 2119.",
    body: {
      sourceSha256:
        '7b02f5d31a7f3a2c4c1954a0a44489713033e7d5ab459611dadb5f0522409bbc',
      markdown: systemPromptsRu,
      coverage: 'full',
    },
  },
  'tool-prompt-optimization': {
    title: "Оптимизация описаний инструментов",
    description: "Сверяет текстовые описания ИИ-инструментов с их JSON-схемами, убирая лишние повторы и сохраняя критичные поведенческие правила.",
    body: {
      sourceSha256:
        '4497c9624d0d55478ef818e5b900482a2b2616ac90178414148054bf127b378d',
      markdown: toolPromptOptimizationRu,
      coverage: 'full',
    },
  },
  'brainstorming': {
    title: "Проработка идей",
    description: "Превращает сырые идеи в проверенные проектные решения через точные вопросы, сравнение альтернатив и явные компромиссы.",
    body: {
      sourceSha256:
        '27c4708aa489b6ee447f4dfe79cf736545b5c9be59d8e0ea43894f1524b3078f',
      markdown: brainstormingRu,
      coverage: 'full',
    },
  },
  'writing-plans': {
    title: "Составление планов реализации",
    description: "Формирует конкретные планы работ с точными путями файлов, интерфейсами, командами проверки и чёткими границами задач.",
    body: {
      sourceSha256:
        '50b8110d4b23564fa1e5f33ef576b784184d638216eac297e54438182455632c',
      markdown: writingPlansRu,
      coverage: 'full',
    },
  },
  'test-driven-development': {
    title: "Разработка через тестирование (TDD)",
    description: "Строгий цикл red-green-refactor: сначала падающий поведенческий тест, затем минимальная реализация и чистый рефакторинг.",
    body: {
      sourceSha256:
        'a7ce284bd9716dd369af5f1c24b5fc9585050e025f25898d738df16d6d14e21a',
      markdown: testDrivenDevelopmentRu,
      coverage: 'full',
    },
  },
  'systematic-debugging': {
    title: "Системная отладка",
    description: "Поиск первопричины сбоев, ошибок и нестабильных тестов до внесения любых исправлений.",
    body: {
      sourceSha256:
        '1503cd7f9a163a584dff792ae9d6bf9f3038a6d29ca9715cd0f1fc78f3be7b3c',
      markdown: systematicDebuggingRu,
      coverage: 'full',
    },
  },
  'subagent-driven-development': {
    title: "Разработка через субагентов",
    description: "Выполнение многошаговых планов через изолированных исполнителей, двухэтапное ревью и финальный аудит ветки.",
    body: {
      sourceSha256:
        '9c22f95c1025c84ad7188ab21172342d6171f0501ae09aaaf9166fed72eb9e3f',
      markdown: subagentDrivenDevelopmentRu,
      coverage: 'full',
    },
  },
  'dispatching-parallel-agents': {
    title: "Параллельный запуск агентов",
    description: "Распределяет независимые задачи между параллельными агентами с непересекающимися файлами и общей проверкой результата.",
    body: {
      sourceSha256:
        'f4c91e1d9c5be40ebf31ce548cf25f5b836d28ee44e8ac079a1b665355392e73',
      markdown: dispatchingParallelAgentsRu,
      coverage: 'full',
    },
  },
  'verification-before-completion': {
    title: "Проверка перед завершением",
    description: "Требует свежий вывод команд сборки, тестов и проверок прежде, чем объявлять задачу выполненной или исправленной.",
    body: {
      sourceSha256:
        'd09253dcb3bd9ff8242fe2f47de1e9fa30fc6e57fc48b0bec97ba06cc384c785',
      markdown: verificationBeforeCompletionRu,
      coverage: 'full',
    },
  },
  'requesting-code-review': {
    title: "Запрос код-ревью",
    description: "Готовит компактный и предметный запрос на ревью с точным diff, контекстом, рисками и критериями проверки.",
    body: {
      sourceSha256:
        '111032eda41b25725040b5514683330593126758cc3943e7d2fff20198ba1803',
      markdown: requestingCodeReviewRu,
      coverage: 'full',
    },
  },
  'receiving-code-review': {
    title: "Обработка замечаний код-ревью",
    description: "Техническая проверка замечаний ревью перед правками: сверка с кодом, уточнение неясного и аргументированный ответ.",
    body: {
      sourceSha256:
        '01de065ae53382441aef8e31d843019df727e9f42503dcbc2777ab4f4d7301af',
      markdown: receivingCodeReviewRu,
      coverage: 'full',
    },
  },
  'modern-web-guidance': {
    title: "Современная веб-разработка",
    description: "Актуальные стандарты HTML, CSS, DOM, доступности, безопасности и Core Web Vitals при создании веб-интерфейсов.",
    body: {
      sourceSha256:
        '7801280198db459b8c8f0f6a213c6164848c14764b4e9c281ad396969081ba5a',
      markdown: modernWebGuidanceRu,
      coverage: 'full',
    },
  },
  'chrome-extensions': {
    title: "Расширения Chrome (MV3)",
    description: "Проектирование и проверка расширений Manifest V3: минимальные права, событийный service worker и безопасный обмен сообщениями.",
    body: {
      sourceSha256:
        '6bac4a26e4436fa2b5ce8ffecdcd995b149863b92325dc5624f6d107afd467d2',
      markdown: chromeExtensionsRu,
      coverage: 'full',
    },
  },
  'firebase-firestore': {
    title: "Firebase Firestore",
    description: "Проектирование коллекций Cloud Firestore, составных индексов, ограниченных запросов и безопасных правил доступа.",
    body: {
      sourceSha256:
        'a13004f4af42d0a531880f2e4419338c2aeab2bf6c0dd4906d479a8c9e74a748',
      markdown: firebaseFirestoreRu,
      coverage: 'full',
    },
  },
  'firebase-auth-basics': {
    title: "Основы Firebase Auth",
    description: "Настройка аутентификации Firebase: провайдеры входа, управление сессией, custom claims и серверная проверка токенов.",
    body: {
      sourceSha256:
        '945bf138d2b4dc275838e17fe5a8abbcf36d21a34488e7dda65983bcb355b0e8',
      markdown: firebaseAuthBasicsRu,
      coverage: 'full',
    },
  },
  'firebase-security-rules-auditor': {
    title: "Аудит правил безопасности Firebase",
    description: "Проверка правил Firestore и Cloud Storage на повышение привилегий, обход ролей, дыры в create/update и отсутствие ограничений.",
    body: {
      sourceSha256:
        'c27f5141ce993eb5aa6184a90df5286afcf6575ab7141b874e61e592a2aae79e',
      markdown: firebaseSecurityRulesAuditorRu,
      coverage: 'full',
    },
  },
  'google-antigravity-sdk': {
    title: "Google Antigravity SDK",
    description: "Проектирование, настройка и отладка автономных ИИ-агентов и мультиагентных сценариев на Python SDK Google Antigravity.",
    body: {
      sourceSha256:
        '97c0913d04f758710e71d8e53c5c274ad40ad5911e62e35e43b2a34d8eafc327',
      markdown: googleAntigravitySdkRu,
      coverage: 'full',
    },
  },
  'gdocs': {
    title: "Работа с Google Docs",
    description: "Безопасное чтение, редактирование, форматирование и экспорт Google Docs по явному идентификатору документа.",
    body: {
      sourceSha256:
        'd00decc2f3686f592e75cb83aed288d67a7e860f7dcb02e3079626d688017f5a',
      markdown: gdocsRu,
      coverage: 'full',
    },
  },
  'gsheets': {
    title: "Работа с Google Sheets",
    description: "Точное чтение, анализ, обновление, форматирование и проверка таблиц Google Sheets по ID и диапазонам A1.",
    body: {
      sourceSha256:
        '400d97015f62d147c7da1771346250547f76c970f171f5f284d0be8652b540ce',
      markdown: gsheetsRu,
      coverage: 'full',
    },
  },
  'gdrive': {
    title: "Работа с Google Drive",
    description: "Поиск, организация, экспорт и проверка прав доступа для файлов и папок в Google Drive.",
    body: {
      sourceSha256:
        'd05d17ba06cfcf38f0ea50a77efa5751a215f4e58f27339f28dfba92a00811ca',
      markdown: gdriveRu,
      coverage: 'full',
    },
  },
  'gmail': {
    title: "Работа с Gmail",
    description: "Поиск цепочек, разбор меток, подготовка черновиков и скачивание вложений с защитой перед отправкой писем.",
    body: {
      sourceSha256:
        'a9f4490156e40f34531ec4951e2dca35161110e79281dc6837895d5ed5c8a0f0',
      markdown: gmailRu,
      coverage: 'full',
    },
  },
  'gcalendar': {
    title: "Работа с Google Calendar",
    description: "Проверка расписания, поиск конфликтов и свободных слотов, учёт часовых поясов и безопасное создание встреч.",
    body: {
      sourceSha256:
        '8a2145dd756699157283fca1b3983c8e2d714ce7365dab26d196be14f1563b01',
      markdown: gcalendarRu,
      coverage: 'full',
    },
  },
  'github': {
    title: "Работа с GitHub CLI",
    description: "Работа с pull request, задачами, логами Actions, релизами и поиском по репозиториям через официальный `gh` CLI.",
    body: {
      sourceSha256:
        '37cd1396fc516c2620c8c555b13cc7387f223a883f408aa6b16eea3a5a78a0f5',
      markdown: githubRu,
      coverage: 'full',
    },
  },
  'literature-search-openalex': {
    title: "Поиск литературы в OpenAlex",
    description: "Поиск научных работ, авторов, организаций, DOI, графов цитирования и открытых PDF через OpenAlex.",
    body: {
      sourceSha256:
        '0f83929160550d7f9c510745d94b9a954b7ce1d0204b23b98c2944600ca7cb28',
      markdown: literatureSearchOpenalexRu,
      coverage: 'full',
    },
  },
  'pubmed-database': {
    title: "Поиск в базе PubMed",
    description: "Поиск биомедицинской литературы и клинических исследований в PubMed с получением аннотаций и точных ссылок PMID/DOI.",
    body: {
      sourceSha256:
        '55e676c2ff2424ae78a36f9241c66d4c9e367aa3a9c1baaee35ffec44049fb51',
      markdown: pubmedDatabaseRu,
      coverage: 'full',
    },
  },
  'cheminformatics-core': {
    title: "Основы хемоинформатики",
    description: "Расчёт молекулярных дескрипторов, структурных алертов, состояний ионизации и курация серий соединений с помощью RDKit.",
    body: {
      sourceSha256:
        'dd967740d0437c11b3dd12f3855a048c0a7f08f59a1b5333aebf1c990a79144d',
      markdown: cheminformaticsCoreRu,
      coverage: 'full',
    },
  },
  'hexagonal-architecture': {
    title: "Контроль гексагональной архитектуры",
    description: "Соблюдение границ ports-and-adapters между входными обработчиками, чистым доменным ядром и адаптерами БД/клиентов.",
    body: {
      sourceSha256:
        '1228319d4f1081f389d9726062b945d941eabd2ae304e4e1b8eeb1630ed7ff8d',
      markdown: hexagonalArchitectureRu,
      coverage: 'full',
    },
  },
  'query-writing': {
    title: "Написание SQL-запросов",
    description: "Ограниченные SQL-запросы с опорой на индексы и обязательной проверкой плана `EXPLAIN (ANALYZE, BUFFERS)` перед коммитом.",
    body: {
      sourceSha256:
        '18ae07534def16f46820ab0e340678342b4818efb6e9e31630ceb516f95ab427',
      markdown: queryWritingRu,
      coverage: 'full',
    },
  },
  'migration-review': {
    title: "Ревью миграций БД",
    description: "Проверка SQL-миграций на блокировки, переписывание таблиц, длинные транзакции и совместимость с уже запущенным кодом.",
    body: {
      sourceSha256:
        '077ab2a366fa60ac114ad58898cb09e6c4782e326082c56f5178dab018da9464',
      markdown: migrationReviewRu,
      coverage: 'full',
    },
  },
  'instrumentation': {
    title: "Наблюдаемость и трассировка",
    description: "Подключение сквозных OpenTelemetry-трейсов, замеров этапов, безопасных атрибутов и фиксации ошибок для новых и горячих путей.",
    body: {
      sourceSha256:
        '89250112ba5d82bdd4e5eab33a0813b394510ce7812c58898bc3cc20de4c6cf0',
      markdown: instrumentationRu,
      coverage: 'full',
    },
  },
  'postmortem': {
    title: "Анализ прошлых сбоев и постмортем",
    description: "Поиск похожих инцидентов перед исправлением бага и оформление краткого постмортема с первопричиной и мерами профилактики.",
    body: {
      sourceSha256:
        '020473526c5b1a58104ca3d683f8cb5c158fb8422be9c34f5df6463c100608a4',
      markdown: postmortemRu,
      coverage: 'full',
    },
  },
  'writing-typescript-unit-tests': {
    title: "Модульные тесты на TypeScript",
    description: "Полезные модульные тесты на TypeScript: выделение чистой логики, внедрение зависимостей вместо моков модулей и устойчивые проверки.",
    body: {
      sourceSha256:
        '41e3a143007a54ed1f718232bf621724ebd4ac56e041f4fa081564eda5fe1c83',
      markdown: writingTypescriptUnitTestsRu,
      coverage: 'full',
    },
  },
};

const BY_LANGUAGE: Partial<Record<Language, Record<string, BuiltinSkillText>>> =
  { ru: RU };

type SkillIdentity = Pick<
  RegisteredSkillSummary,
  'scopeKind' | 'slug' | 'title' | 'description'
>;

/** Only a skill Rox ships is translated; a person's own text stays as written. */
function builtinText(
  skill: Pick<RegisteredSkillSummary, 'scopeKind' | 'slug'>,
  language: Language
): BuiltinSkillText | undefined {
  if (skill.scopeKind !== 'system') return undefined;
  return BY_LANGUAGE[language]?.[skill.slug];
}

/** The title and description to show for a skill in the interface language. */
export function skillDisplayText(
  skill: SkillIdentity,
  language: Language
): { title: string; description: string } {
  const { title, description } = builtinText(skill, language) ?? skill;
  return { title, description };
}

export type SkillInstructionsTranslation = Pick<
  BuiltinSkillText['body'],
  'markdown' | 'coverage'
>;

/**
 * - `none`: the language has no translation of this skill, or needs none.
 * - `outdated`: there is one, made from a different text.
 */
export type SkillInstructionsReading =
  | { kind: 'none' }
  | { kind: 'outdated' }
  | ({ kind: 'translated' } & SkillInstructionsTranslation);

export function readSkillInstructions(
  skill: Pick<RegisteredSkillSummary, 'scopeKind' | 'slug'>,
  contentSha256: string,
  language: Language
): SkillInstructionsReading {
  const text = builtinText(skill, language);
  if (!text) return { kind: 'none' };
  const { sourceSha256, markdown, coverage } = text.body;
  if (contentSha256.trim().toLowerCase() !== sourceSha256)
    return { kind: 'outdated' };
  return { kind: 'translated', markdown, coverage };
}
