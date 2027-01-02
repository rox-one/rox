import { expect, type Locator, type Page, test } from '@playwright/test';
import { pullRequestUrl } from './home-widgets/github-stub';
import {
  message,
  type StubLetter,
  type StubServer,
  type StubSession,
  type StubState,
  stubServer,
} from './home-widgets/stub-server';

const FIXTURE = '/tests/functional/home-widgets/index.html';

const CONTRACT: StubLetter = {
  id: '01a2f000-0000-7000-8000-000000000011',
  subject: 'Договор на подпись',
  sender: 'Отправитель один',
  minutes: 12,
  needsReply: true,
  dueOn: '2020-01-31',
};
const NEWS: StubLetter = {
  id: '01a2f000-0000-7000-8000-000000000012',
  subject: 'Новости недели',
  sender: 'Рассылка',
  minutes: 90,
};

const STEPS = `Собрал сводку по трём отчётам.

## Следующие шаги
1. Сверить цифры
2. Подготовить таблицу`;

const REPORT: StubSession = {
  id: '01a2f000-0000-7000-8000-000000000021',
  name: 'Сводка по отчётам',
  minutes: 5,
  messages: [
    message(0, 'user', 'Собери сводку'),
    message(0, 'agent', STEPS, { stop: { kind: 'end_turn' } }),
  ],
};
const QUESTION: StubSession = {
  id: '01a2f000-0000-7000-8000-000000000022',
  name: 'Очистка черновиков',
  minutes: 9,
  turnState: 'blocked',
  messages: [
    message(0, 'user', 'Разбери черновики'),
    message(0, 'agent', 'Нужно разрешение на запись.', {
      parts: [
        {
          kind: 'tool_approval',
          approvalId: 'approval',
          serverSlug: 'mail',
          serverName: 'Почта',
          toolName: 'UpdateDraft',
          arguments: {},
          requestedBy: null,
          status: 'pending',
        },
      ],
    }),
  ],
};

const state = (changes: Partial<StubState> = {}): StubState => ({
  inboxes: 'connected',
  letters: [CONTRACT, NEWS],
  sessions: [REPORT, QUESTION],
  settings: {
    mail: {
      incoming: true,
      needsReply: true,
      brief: true,
      drafts: true,
      rows: 5,
    },
    sessions: { waiting: true, finished: true, nextSteps: true, rows: 5 },
    tracking: { actions: false, workspace: false },
  },
  draft: { outcome: 'created', draft_id: 'draft' },
  ...changes,
});

async function openHome(
  page: Page,
  changes: Partial<StubState> = {},
  flags?: Record<string, boolean>,
  theme = 'light'
): Promise<StubServer> {
  const server = await stubServer(page, state(changes), flags);
  await page.goto(`${FIXTURE}?theme=${theme}`);
  await expect(page.getByTestId('home-bento-view')).toBeVisible();
  return server;
}

const mail = (page: Page) => page.getByTestId('bento-slot-mail-assistant');
const sessions = (page: Page) => page.getByTestId('bento-slot-session-review');
const session = (page: Page, { name }: StubSession) =>
  sessions(page).getByRole('listitem').filter({ hasText: name });
const section = (page: Page, name: string) =>
  mail(page).getByRole('region', { name });

test.beforeEach(({ page }) =>
  page.setViewportSize({ width: 1280, height: 1000 })
);

test('mail shows the brief, who waits for a reply and the inbox', async ({
  page,
}) => {
  const server = await openHome(page);

  await expect(section(page, 'Бриф')).toContainText(
    '1 письмо ждёт вашего ответа'
  );
  await expect(section(page, 'Ждут вашего ответа')).toContainText(
    CONTRACT.subject
  );
  await expect(section(page, 'Ждут вашего ответа')).not.toContainText(
    NEWS.subject
  );
  await expect(section(page, 'Последние входящие')).toContainText(NEWS.subject);
  await expect(section(page, 'Последние входящие')).toContainText(
    CONTRACT.subject
  );
  expect(server.errors).toEqual([]);
});

test('the draft button saves one draft and sends nothing', async ({ page }) => {
  const server = await openHome(page);
  const prepare = page.getByRole('button', {
    name: `Подготовить черновик ответа: ${CONTRACT.subject}`,
  });
  // The letter is in two lists and has one button.
  await expect(prepare).toHaveCount(1);
  await prepare.click();

  await expect(mail(page)).toContainText(
    'Черновик готов. Письмо не отправлено.'
  );
  await expect(prepare).toHaveCount(0);
  await expect(
    mail(page).getByRole('button', { name: 'Открыть черновик' })
  ).toBeVisible();
  expect(server.drafts).toEqual([CONTRACT.id]);
  expect(server.sent).toEqual([]);
});

test('a draft that failed says so and can be tried again', async ({ page }) => {
  const server = await openHome(page, { draft: 'fail' });
  const prepare = page.getByRole('button', {
    name: `Подготовить черновик ответа: ${CONTRACT.subject}`,
  });
  await prepare.click();
  await expect(mail(page)).toContainText('Черновик не создан.');

  server.state.draft = { outcome: 'created', draft_id: 'draft' };
  await prepare.click();
  await expect(mail(page)).toContainText('Черновик готов.');
  expect(server.drafts).toEqual([CONTRACT.id, CONTRACT.id]);
});

test('OK sends exactly the steps on screen, once', async ({ page }) => {
  const server = await openHome(page);
  const report = session(page, REPORT);
  await expect(report).toContainText('Собрал сводку по трём отчётам.');
  await expect(report.getByRole('list').getByRole('listitem')).toHaveText([
    'Сверить цифры',
    'Подготовить таблицу',
  ]);
  expect(server.prompts).toEqual([]);

  await report.getByRole('button', { name: /^ОК/ }).dblclick();
  await expect(report).toContainText('Отправлено.');
  expect(server.prompts).toHaveLength(1);
  expect(server.prompts[0]).toMatchObject({
    sessionId: REPORT.id,
    request: {
      type: 'prompt',
      prompt:
        'Согласен. Продолжай по этим следующим шагам:\n\n1. Сверить цифры\n2. Подготовить таблицу',
    },
  });
});

test('Change sends nothing without a comment, then the comment and the steps', async ({
  page,
}) => {
  const server = await openHome(page);
  const report = session(page, REPORT);
  await report.getByRole('button', { name: /^Изменить/ }).click();

  const comment = report.getByRole('textbox', {
    name: 'Что изменить или сделать',
  });
  const send = report.getByRole('button', { name: 'Отправить агенту' });
  await expect(comment).toBeFocused();
  await expect(send).toBeDisabled();
  await comment.fill('Сначала покажи таблицу');
  await send.click();

  await expect(report).toContainText('Отправлено.');
  expect(server.prompts).toHaveLength(1);
  const { request } = server.prompts[0]!;
  expect(request).toMatchObject({ type: 'prompt' });
  const prompt = 'prompt' in request ? request.prompt : '';
  expect(prompt).toContain('Сначала покажи таблицу');
  expect(prompt).toContain('1. Сверить цифры\n2. Подготовить таблицу');
});

test('an answer to a result that has changed is not sent', async ({ page }) => {
  const server = await openHome(page);
  const report = session(page, REPORT);
  const approve = report.getByRole('button', { name: /^ОК/ });
  await expect(approve).toBeVisible();

  // Someone answered in the session after this page read it.
  server.state.sessions = [
    {
      ...REPORT,
      messages: [
        ...REPORT.messages,
        message(1, 'user', 'Остановись'),
        message(1, 'agent', 'Остановился.', { stop: { kind: 'end_turn' } }),
      ],
    },
    QUESTION,
  ];
  await approve.click();

  await expect(report).toContainText('Остановился.');
  await expect(report).toContainText(
    'Не отправлено: сессия с тех пор изменилась.'
  );
  expect(server.prompts).toEqual([]);
});

const commandAsk = (
  command: string,
  changes: Partial<StubSession> = {}
): StubSession => ({
  ...QUESTION,
  name: 'Проверка сборки',
  messages: [
    message(0, 'user', 'Проверь сборку'),
    message(0, 'agent', 'Запускаю проверку.', {
      parts: [
        {
          kind: 'tool_use',
          id: 'call',
          name: { kind: 'native', name: 'Bash' },
          status: 'pending',
          detail: { kind: 'terminal', command, output: null, exitCode: null },
        },
        {
          kind: 'permission',
          requestId: 0,
          toolCall: 'call',
          options: [
            { id: 'yes', name: 'Allow', kind: 'allow_once' },
            { id: 'always', name: 'Always allow', kind: 'allow_always' },
            { id: 'no', name: 'Reject', kind: 'reject_once' },
          ],
          outcome: { kind: 'pending' },
        },
      ],
    }),
  ],
  ...changes,
});
const allow = (row: Locator) =>
  row.getByRole('button', { name: /^Разрешить один раз/ });
const deny = (row: Locator) => row.getByRole('button', { name: /^Отклонить/ });

test('a held call is allowed where it is shown with its arguments', async ({
  page,
}) => {
  const server = await openHome(page);
  const question = session(page, QUESTION);
  await expect(question).toContainText('Агент хочет');
  await expect(question.getByRole('button', { name: /^ОК/ })).toHaveCount(0);

  await allow(question).click();
  await expect(question).toContainText('Ваш ответ отправлен.');
  await expect(allow(question)).toHaveCount(0);
  expect(server.approvals).toEqual([
    { approvalId: 'approval', answer: 'approve' },
  ]);
  expect(server.prompts).toEqual([]);

  await question.getByRole('button', { name: 'Открыть сессию' }).click();
  await expect(page.getByTestId('opened')).toHaveText(`agent:${QUESTION.id}`);
});

for (const theme of ['light', 'mercury']) {
  test(`a command is denied from the sessions list, ${theme}`, async ({
    page,
  }) => {
    const ask = commandAsk('npm run build -- --force');
    const server = await openHome(
      page,
      { sessions: [REPORT, ask], shown: ['recent-sessions'] },
      undefined,
      theme
    );
    const row = page.getByRole('listitem').filter({ hasText: ask.name });
    await expect(row).toContainText('Агент хочет выполнить эту команду.');
    await expect(row).toContainText('npm run build -- --force');
    await expect(
      allow(page.getByRole('listitem').filter({ hasText: REPORT.name }))
    ).toHaveCount(0);

    await deny(row).click();
    await expect(row).toContainText('Ваш ответ отправлен.');
    expect(server.prompts).toEqual([
      {
        sessionId: ask.id,
        request: {
          type: 'respondToPermission',
          requestId: 0,
          answer: { kind: 'selected', optionId: 'no' },
        },
      },
    ]);
  });
}

test('an answer to a request that changed meanwhile is not sent', async ({
  page,
}) => {
  const server = await openHome(page, { sessions: [commandAsk('ls')] });
  const row = session(page, commandAsk('ls'));
  await expect(allow(row)).toBeVisible();

  // The agent was restarted and counts its requests from zero again.
  server.state.sessions = [commandAsk('rm -rf build')];
  await allow(row).click();
  await expect(row).toContainText('Ничего не отправлено.');
  await expect(row).toContainText('rm -rf build');
  expect(server.prompts).toEqual([]);
});

test('a request that is not whole or not theirs is left to the session', async ({
  page,
}) => {
  const long = commandAsk('echo '.repeat(200));
  const foreign = commandAsk('ls', {
    id: '01a2f000-0000-7000-8000-000000000023',
    name: 'Чужая проверка',
    ownerId: 'macro|other@example.com',
  });
  const server = await openHome(page, { sessions: [long, foreign] });
  for (const stub of [long, foreign]) {
    const row = session(page, stub);
    await expect(row).toContainText('Агент просит разрешение или ответ.');
    await expect(allow(row)).toHaveCount(0);
  }
  await session(page, long)
    .getByRole('button', { name: 'Открыть сессию' })
    .click();
  await expect(page.getByTestId('opened')).toHaveText(`agent:${long.id}`);
  expect(server.prompts).toEqual([]);
});

test('a session is not shown or answered beyond the rights to it', async ({
  page,
}) => {
  await openHome(page, {
    sessions: [
      { ...REPORT, canEdit: false },
      { ...QUESTION, refused: true },
    ],
  });
  const readOnly = session(page, REPORT);
  await expect(readOnly).toContainText(
    'Вы можете читать эту сессию, но не отвечать в ней.'
  );
  await expect(readOnly.getByRole('button', { name: /^ОК/ })).toHaveCount(0);
  await expect(session(page, QUESTION)).toContainText(
    'У вас нет доступа к этой сессии.'
  );
});

test('settings are saved and hold after a reload', async ({ page }) => {
  const server = await openHome(page);
  await expect(section(page, 'Бриф')).toBeVisible();
  await mail(page).getByRole('button', { name: 'Настройки: Почта' }).click();
  await page.getByRole('switch', { name: 'Бриф' }).press('Space');
  await page.getByRole('button', { name: 'Меньше строк' }).click();

  await expect(section(page, 'Бриф')).toHaveCount(0);
  await expect
    .poll(() => server.patches)
    .toEqual([{ mail: { brief: false } }, { mail: { rows: 4 } }]);

  await page.reload();
  await expect(section(page, 'Последние входящие')).toBeVisible();
  await expect(section(page, 'Бриф')).toHaveCount(0);
});

test('Home reports places and states, and use only once it is allowed', async ({
  page,
}) => {
  const server = await openHome(page);
  await expect.poll(() => server.reports.length).toBeGreaterThan(0);
  expect(server.reports.at(-1)).toEqual({
    surface: 'browser',
    actions: [],
    widgets: [
      { id: 'mail-assistant', state: 'ready' },
      { id: 'session-review', state: 'ready' },
    ],
  });

  await mail(page).getByRole('button', { name: 'Настройки: Почта' }).click();
  await page
    .getByRole('switch', { name: 'Как часто я нажимаю кнопки' })
    .press('Space');
  await page.keyboard.press('Escape');
  await section(page, 'Последние входящие')
    .getByRole('button', { name: NEWS.subject })
    .first()
    .click();
  await expect
    .poll(() => server.reports.flatMap(({ actions }) => actions ?? []))
    .toContainEqual({
      widget: 'mail-assistant',
      action: 'open_item',
      count: 1,
    });
});

test('Home reports nothing about widgets while another page is open', async ({
  page,
}) => {
  const server = await stubServer(page, state());
  await page.clock.install();
  await page.goto(`${FIXTURE}?brief`);
  await expect(page.getByText('Brief')).toBeVisible();
  await page.clock.runFor(10_000);
  expect(server.reports).toEqual([]);

  await page.getByRole('button', { name: 'Widgets' }).click();
  await expect(session(page, REPORT)).toBeVisible();
  await page.clock.runFor(10_000);
  await expect
    .poll(() => server.reports.at(-1)?.widgets)
    .toEqual([
      { id: 'mail-assistant', state: 'ready' },
      { id: 'session-review', state: 'ready' },
    ]);
});

for (const [inboxes, text] of [
  ['none', 'Почтовый ящик не подключён.'],
  ['expired', 'Почтовый ящик нужно подключить заново.'],
  ['refused', 'У вас нет доступа к почте в этом аккаунте.'],
  ['broken', 'Не удалось загрузить'],
] as const) {
  test(`mail with inboxes ${inboxes} says why nothing is shown`, async ({
    page,
  }) => {
    await openHome(page, { inboxes });
    await expect(mail(page)).toContainText(text);
    await expect(mail(page)).not.toContainText(CONTRACT.subject);
  });
}

test('empty lists and mail without Focus say so', async ({ page }) => {
  await openHome(
    page,
    { letters: [], sessions: [] },
    { 'enable-email-focus': false }
  );
  await expect(mail(page)).toContainText('Во входящих пусто.');
  await expect(mail(page)).toContainText('Разбор почты в этом аккаунте');
  await expect(sessions(page)).toContainText('Итогов, которые ждут вас, нет.');
});

test('nothing scrolls sideways on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  await expect(session(page, REPORT)).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

const EARLIER = '2026-12-20T09:00:00Z';
const NOON = new Date('2027-01-11T12:00:00');
/** An instant of the day the meeting tests run in, or of one after it. */
const at = (hour: number, day = 11) =>
  new Date(2027, 0, day, hour).toISOString();

for (const theme of ['light', 'mercury']) {
  test(`meetings say when they start, not when they changed, in the ${theme} theme`, async ({
    page,
  }) => {
    await page.clock.setFixedTime(NOON);
    await openHome(
      page,
      {
        shown: ['today-calendar'],
        meetings: [
          {
            id: 'next',
            title: 'Планёрка завтра',
            start: at(10, 12),
            end: at(11, 12),
          },
          // Edited a minute ago, which says nothing about when it is.
          {
            id: 'today',
            title: 'Созвон',
            start: at(15),
            end: at(16),
            updatedAt: NOON.toISOString(),
          },
          { id: 'now', title: 'Идёт встреча', start: at(11), end: at(13) },
          { id: 'over', title: 'Уже прошла', start: at(8), end: at(9) },
        ],
        calls: [{ id: 'call', name: 'Вчерашний звонок', endedAt: at(9) }],
      },
      undefined,
      theme
    );
    const rows = page
      .getByTestId('today-calendar-widget')
      .getByRole('listitem');
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0)).toContainText('Идёт встреча');
    await expect(rows.nth(0)).toContainText('Сейчас');
    await expect(rows.nth(1)).toContainText('Созвон');
    await expect(rows.nth(1)).toContainText(/(15:00|3)/);
    await expect(rows.nth(2)).toContainText(/Планёрка завтра.*завтра.*10/i);
    await expect(rows.nth(3)).toContainText('3 ч назад');

    await rows.nth(1).getByRole('button').click();
    await expect(page.getByTestId('opened')).toHaveText('component:calendar');
  });

  test(`the team shows names that load after the list, in the ${theme} theme`, async ({
    page,
  }) => {
    const names = Promise.withResolvers<void>();
    await openHome(
      page,
      {
        shown: ['team-online'],
        team: [
          { userId: 'macro|second@example.com', online: true },
          {
            userId: 'macro|third@example.com',
            online: false,
            lastSeenAt: EARLIER,
          },
        ],
        names: {
          'macro|second@example.com': ['Вторая', 'Участница'],
          'macro|third@example.com': ['Третий', 'Участник'],
        },
        namesAfter: names.promise,
      },
      undefined,
      theme
    );
    const rows = page.getByTestId('team-online-widget').getByRole('listitem');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).not.toContainText('Вторая');
    names.resolve();
    await expect(rows.nth(0)).toContainText('Вторая Участница');
    await expect(rows.nth(0)).toContainText('В сети');
    await expect(rows.nth(1)).toContainText('Третий Участник');
    await expect(rows.nth(1)).not.toContainText('В сети');
  });
}

/** A working day: something over, something on, something ahead, and late. */
const DAY: Partial<StubState> = {
  meetings: [
    { id: 'now', title: 'Идёт встреча', start: at(11), end: at(13) },
    { id: 'morning', title: 'Планёрка', start: at(9), end: at(10) },
    {
      id: 'trip',
      title: 'Командировка',
      start: '2027-01-11',
      end: '2027-01-12',
      allDay: true,
    },
  ],
  tasks: [
    {
      id: 't1',
      title: 'Отправить смету',
      due: at(17),
      timed: true,
      updatedAt: at(9),
    },
    { id: 't2', title: 'Старый долг', due: at(12, 9), updatedAt: at(9) },
    { id: 't3', title: 'Готово сегодня', completed: true, updatedAt: at(10) },
    { id: 't4', title: 'Готово вчера', completed: true, updatedAt: at(10, 10) },
    { id: 't5', title: 'На завтра', due: at(12, 12), updatedAt: at(9) },
  ],
  sessions: [
    {
      id: 's1',
      name: 'Разбор писем',
      minutes: 0,
      messages: [],
      worked: [at(8), at(10)],
    },
    {
      id: 's2',
      name: 'Ждёт ответа',
      minutes: 0,
      messages: [],
      turnState: 'blocked',
      worked: [at(10), at(11)],
    },
  ],
};

for (const theme of ['light', 'mercury']) {
  test(`the day puts meetings, deadlines and agents on one scale in the ${theme} theme`, async ({
    page,
  }) => {
    await page.clock.setFixedTime(NOON);
    await openHome(page, { ...DAY, shown: ['day-timeline'] }, undefined, theme);
    const day = page.getByTestId('day-timeline-widget');
    const lane = (name: string) =>
      day.getByRole('list', { name }).getByRole('button');
    await expect(lane('Встречи')).toHaveText(['Планёрка', 'Идёт встреча']);
    await expect(lane('Сроки')).toHaveText(['Отправить смету']);
    await expect(lane('Агенты')).toHaveText(['Разбор писем', 'Ждёт ответа']);
    await expect(day.getByText('Старый долг')).toBeVisible();
    await expect(day.getByText('просрочена на 2 дня')).toBeVisible();
    await expect(day.getByText('Командировка')).toBeVisible();
    await expect(day.getByText('На завтра')).toHaveCount(0);

    // What goes on now lies across the line of the present.
    const now = await day.getByTestId('day-now').boundingBox();
    const ongoing = await lane('Встречи').nth(1).boundingBox();
    const over = await lane('Встречи').nth(0).boundingBox();
    const present = now!.x + now!.width / 2;
    expect(ongoing!.x).toBeLessThan(present);
    expect(ongoing!.x + ongoing!.width).toBeGreaterThan(present);
    expect(over!.x + over!.width).toBeLessThan(present);

    await lane('Агенты').first().click();
    await expect(page.getByTestId('opened')).toHaveText('agent:s1');
  });
}

test('the day is a list on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(NOON);
  await openHome(page, { ...DAY, shown: ['day-timeline'] });
  const day = page.getByTestId('day-timeline-widget');
  await expect(day.getByRole('listitem')).toHaveCount(5);
  await expect(day.getByRole('listitem').first()).toContainText('Ждёт ответа');
  await expect(day.getByTestId('day-now')).toBeHidden();
});

test('the summary counts what is done, left and worked on by agents', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(at(18)));
  await openHome(page, { ...DAY, shown: ['day-summary'] });
  const summary = page.getByTestId('day-summary-widget');
  await expect(summary.getByRole('heading', { level: 3 })).toHaveText([
    /1\s*Сделано/,
    /2\s*Перенести/,
    /2\s*Работа агентов/,
  ]);
  await expect(summary.getByRole('listitem')).toContainText([
    'Готово сегодня',
    'Старый долг',
    'Отправить смету',
    'Ждёт ответа',
    'Разбор писем',
  ]);
  await expect(summary.getByText('прошли 2 встречи')).toBeVisible();
});

test('before the evening the summary speaks of what is left', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOON);
  await openHome(page, { ...DAY, shown: ['day-summary'] });
  const summary = page.getByTestId('day-summary-widget');
  await expect(summary.getByText('Осталось на сегодня')).toBeVisible();
  await expect(summary.getByText('Перенести')).toHaveCount(0);
});

const FACTORY = (): Partial<StubState> => {
  const ago = (minutes: number) =>
    new Date(NOON.getTime() - minutes * 60_000).toISOString();
  const run = (
    id: string,
    name: string,
    more: Partial<StubSession> = {}
  ): StubSession => ({
    id,
    name,
    minutes: 0,
    worked: [ago(60), ago(20)],
    messages: [],
    ...more,
  });
  return {
    shown: ['work-factory'],
    sessions: [
      { ...QUESTION, worked: [ago(30), ago(4)] },
      run('runs', 'Ускорить каталог', {
        turnState: 'running',
        harness: 'codex',
        branch: 'web/mobile-speed',
      }),
      run('ended', 'Фильтр по размеру'),
      run('handed', 'Письма о заказе', { pullRequestUrl: pullRequestUrl(94) }),
    ],
    github: [
      {
        number: 218,
        title: 'Новая страница доставки',
        updatedAt: ago(22),
        asksViewer: true,
      },
      {
        number: 94,
        title: 'Письма о статусе заказа',
        updatedAt: ago(9),
        checks: 'failure',
      },
    ],
  };
};
const factory = (page: Page) => page.getByTestId('work-factory-widget');
const stage = (page: Page, name: string) =>
  factory(page).getByRole('region', { name });

test('the factory puts agents and pull requests at their stages', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOON);
  const server = await openHome(page, FACTORY());
  await expect(stage(page, 'Ждут вас').getByRole('listitem')).toHaveText([
    /Очистка черновиков/,
    /acme\/shop #218.*Новая страница доставки.*Нужна ваша проверка/,
  ]);
  await expect(stage(page, 'В работе').getByRole('listitem')).toHaveText(
    /Ускорить каталог.*web\/mobile-speed/
  );
  await expect(stage(page, 'Проверяются').getByRole('listitem')).toHaveText(
    /acme\/shop #94.*Письма о статусе заказа.*Проверки не прошли/
  );
  // The session handed over as the request above is not listed again.
  await expect(stage(page, 'Готово сегодня').getByRole('listitem')).toHaveText(
    /Фильтр по размеру/
  );
  await stage(page, 'Проверяются').getByRole('button').click();
  await expect(page.getByTestId('opened')).toHaveText('pr:pr-94');
  await stage(page, 'В работе').getByRole('button').click();
  await expect(page.getByTestId('opened')).toHaveText('agent:runs');
  expect(server.errors).toEqual([]);
});

test('an agent is answered from the factory', async ({ page }) => {
  await page.clock.setFixedTime(NOON);
  const asks = commandAsk('npm run db:migrate', { minutes: 4 });
  const server = await openHome(page, { ...FACTORY(), sessions: [asks] });
  const waiting = stage(page, 'Ждут вас');
  await expect(waiting).toContainText('npm run db:migrate');
  await allow(waiting).click();
  await expect.poll(() => server.prompts).toHaveLength(1);
  expect(server.prompts[0]?.sessionId).toBe(asks.id);
});

test('without GitHub the factory offers to connect it', async ({ page }) => {
  await page.clock.setFixedTime(NOON);
  await openHome(page, { ...FACTORY(), github: undefined });
  await expect(
    factory(page).getByRole('button', { name: 'Подключить GitHub' })
  ).toBeVisible();
  await expect(
    factory(page).getByRole('button', { name: 'Подключить GitLab' })
  ).toBeVisible();
  await expect(stage(page, 'Проверяются')).toContainText('Подключите GitHub');
  await expect(stage(page, 'В работе')).toContainText('Ускорить каталог');
});

test('a failed GitHub list leaves the agents and says so', async ({ page }) => {
  await page.clock.setFixedTime(NOON);
  await openHome(page, { ...FACTORY(), github: 'broken' });
  await expect(factory(page).getByRole('alert')).toContainText(
    'Не удалось загрузить запросы на слияние',
    { timeout: 20_000 }
  );
  await expect(stage(page, 'В работе')).toContainText('Ускорить каталог');
});

test('GitLab stands beside GitHub and opens its own page', async ({ page }) => {
  await page.clock.setFixedTime(NOON);
  const url = 'https://gitlab.com/acme/stock/-/merge_requests/7';
  await openHome(page, {
    ...FACTORY(),
    gitlab: [
      {
        id: 'gid://gitlab/MergeRequest/7',
        number: 7,
        title: 'Остатки по складам',
        project: 'acme/stock',
        url,
        updatedAt: NOON.toISOString(),
        draft: false,
        conflicts: false,
        owned: true,
        reviewRequested: false,
        pipeline: 'running',
      },
    ],
  });
  await expect(
    factory(page).getByRole('button', { name: /^GitLab/ })
  ).toBeVisible();
  const card = stage(page, 'Проверяются').getByRole('button', {
    name: /acme\/stock #7.*Остатки по складам.*Идут проверки/,
  });
  await page.context().route(url, (route) => route.fulfill({ body: 'GitLab' }));
  const opened = page.waitForEvent('popup');
  await card.click();
  expect((await opened).url()).toBe(url);
});

test('a token GitLab refuses leaves GitHub and the agents', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOON);
  await openHome(page, { ...FACTORY(), gitlab: 'refused' });
  await expect(factory(page).getByRole('alert')).toContainText(
    'Не удалось загрузить запросы на слияние'
  );
  await expect(
    factory(page).getByRole('button', { name: /^GitLab.*войдите снова/ })
  ).toBeVisible();
  await expect(stage(page, 'Проверяются')).toContainText('acme/shop #94');
});

test('the day at a glance greets and counts', async ({ page }) => {
  await page.clock.setFixedTime(NOON);
  await openHome(page, { ...DAY, ...FACTORY(), shown: ['day-hero'] });
  const hero = page.getByTestId('day-hero-widget');
  await expect(hero.getByRole('heading')).toHaveText(/^Добрый день/);
  await expect(hero.getByRole('button')).toHaveText([
    /2\s*Ждут вас/,
    /1\s*В работе/,
    /^11.*Идёт встреча/,
    /Готово сегодня/,
  ]);
  await expect(hero).toContainText('2 задачи со сроком');
  await hero.getByRole('button', { name: /Ждут вас/ }).click();
  await expect(page.getByTestId('opened')).toContainText('agents');
});

const steps = (page: Page) => page.getByTestId('first-steps-widget');

test('on a phone the first steps are one row to swipe', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page, {
    ...DAY,
    account: { documents: 0 },
    shown: ['first-steps'],
  });
  const items = steps(page).locator('ol > li');
  await expect(items).toHaveCount(4);
  await expect(items.first()).toBeInViewport({ ratio: 1 });
  await expect(items.last()).not.toBeInViewport();
  await items.last().scrollIntoViewIfNeeded();
  await expect(items.last()).toBeInViewport({ ratio: 0.9 });
  const sizes = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    innerWidth,
  ]);
  expect(sizes[0]).toBe(sizes[1]);
});

test('a new person claims an address and connects what they use', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOON);
  const account = { documents: 0, taken: 'anna' };
  await openHome(page, { ...DAY, account, shown: ['first-steps'] });
  await expect(steps(page)).toContainText('1 ТБ уже ваш');

  const name = steps(page).getByRole('textbox', { name: 'Ваше имя в адресе' });
  const claim = steps(page).getByRole('button', { name: 'Занять' });
  await name.fill('..');
  await expect(steps(page).getByRole('alert')).toBeVisible();
  await expect(claim).toBeDisabled();
  await name.fill('anna');
  await claim.click();
  await expect(page.getByText(/Имя занято/)).toBeVisible();
  await name.fill('anna.l');
  await claim.click();
  await expect(steps(page)).toContainText('Этот адрес ваш');
  await expect(steps(page)).toContainText('anna.l@rox.one');

  await expect(
    steps(page).getByRole('button', { name: 'Подключить GitHub' })
  ).toBeVisible();
});

test('a Home nobody arranged opens on the day and hides the steps for good', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOON);
  const server = await openHome(page, {
    ...DAY,
    unarranged: true,
    account: { documents: 0 },
  });
  const slots = page.locator('[data-testid^="bento-slot-"]');
  const first = async () =>
    (
      await slots.evaluateAll((all) =>
        all.map((slot) => slot.getAttribute('data-testid'))
      )
    ).slice(0, 4);
  await expect(steps(page)).toBeVisible();
  expect(await first()).toEqual([
    'bento-slot-day-hero',
    'bento-slot-ask-rox',
    'bento-slot-first-steps',
    'bento-slot-work-factory',
  ]);
  await steps(page).getByRole('button', { name: 'Скрыть шаги' }).click();
  await expect(steps(page)).toBeHidden();
  await page.reload();
  await expect(page.getByTestId('day-hero-widget')).toBeVisible();
  await expect(steps(page)).toBeHidden();
  expect(server.layouts).toEqual([]);
  expect(server.dismissed).toEqual(['home-first-steps']);
});

test('an arranged Home drops the steps from its arrangement', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOON);
  const server = await openHome(page, {
    ...DAY,
    account: { handle: 'anna', documents: 3 },
    shown: ['first-steps', 'day-hero'],
  });
  await steps(page).getByRole('button', { name: 'Скрыть шаги' }).click();
  await expect(steps(page)).toBeHidden();
  expect(
    server.layouts.at(-1)?.widgets.filter(({ enabled }) => enabled)
  ).toEqual([{ id: 'day-hero', enabled: true, span: 'full' }]);
});

const profile = (page: Page) => page.getByTestId('bento-slot-living-profile');

test('the profile asks about one guess and moves on once it is right', async ({
  page,
}) => {
  const stub = {
    started: true,
    guesses: [
      { id: 'first', text: 'Встречи ставите после обеда' },
      { id: 'second', text: 'По пятницам встреч не берёте' },
    ],
    confirmed: [],
  };
  const server = await openHome(page, {
    shown: ['living-profile'],
    profile: stub,
  });
  await expect(profile(page)).toContainText('Сбылось догадок: 7 из 9');
  await expect(profile(page)).toContainText('Встречи ставите после обеда');

  await profile(page).getByRole('button', { name: 'Верно' }).click();
  await expect(profile(page)).toContainText('По пятницам встреч не берёте');
  await expect(profile(page)).not.toContainText('Встречи ставите после обеда');
  expect(stub.confirmed).toEqual(['first']);
  expect(server.errors).toEqual([]);
});

test('without consent the profile only offers to learn more', async ({
  page,
}) => {
  let answer = () => {};
  const after = new Promise<void>((resolve) => {
    answer = resolve;
  });
  const server = await openHome(page, {
    shown: ['living-profile'],
    profile: { started: false, guesses: [], confirmed: [], after },
  });
  await expect(
    profile(page).getByRole('status', { name: 'Загрузка' })
  ).toBeVisible();
  answer();
  await expect(profile(page)).toContainText(
    'До вашего согласия он ничего не читает.'
  );
  await profile(page).getByRole('button', { name: 'Подробнее' }).click();
  await expect(page.getByTestId('opened')).toContainText('living-profile');
  expect(server.errors).toEqual([]);
});

const chartForm = (page: Page) =>
  page.getByRole('dialog', { name: 'График из базы' });

async function pickIn(form: Locator, field: string, option: string) {
  await form.getByRole('button', { name: field }).click();
  await form.page().getByRole('option', { name: option, exact: true }).click();
}

async function newChart(page: Page) {
  await page.getByRole('button', { name: 'Настроить', exact: true }).click();
  await page
    .getByRole('button', { name: 'Показать на Главной: График из базы' })
    .click();
}

test('a chart of a database is made, saved and drawn again after a reload', async ({
  page,
}) => {
  await page.clock.setFixedTime(NOON);
  const server = await openHome(page, {
    shown: ['day-hero'],
    orders: [
      { paid: at(9), amount: 1200, source: 'Сайт' },
      { paid: at(10, 4), amount: 300, source: 'Почта' },
      { paid: at(10, 5), amount: 200, source: 'Сайт' },
      // Before the twelve weeks a chart by weeks shows.
      { paid: '2025-06-01T09:00:00Z', amount: 5000 },
    ],
  });
  await newChart(page);
  const form = chartForm(page);
  await expect(form.getByRole('heading')).toHaveCount(1);
  await expect(form.getByText('11 янв.: 1', { exact: true })).toBeAttached();
  await pickIn(form, 'Что считать', 'Сумма: Выручка');
  await expect(
    form.getByText('11 янв.: 1 200', { exact: true })
  ).toBeAttached();
  await form.getByRole('textbox').fill('Выручка "за" неделю');
  await form.getByRole('button', { name: 'Добавить на Главную' }).click();
  await expect(form).toBeHidden();
  await page.getByRole('button', { name: 'Готово', exact: true }).click();

  const made = page.getByRole('region', { name: 'Выручка "за" неделю' });
  await expect(made.getByText('1 700', { exact: true })).toBeVisible();
  const [question] = server.questions;
  expect(
    server.layouts.at(-1)?.widgets.filter(({ enabled }) => enabled)
  ).toContainEqual({
    id: `chart-week-${question?.id}`,
    enabled: true,
    span: '1/2',
  });
  await page.reload();
  await expect(made.getByText('1 700', { exact: true })).toBeVisible();
  await expect(made.getByText('4 янв.: 500', { exact: true })).toBeAttached();
  await made.getByRole('button', { name: 'Открыть базу' }).click();
  await expect(page.getByTestId('opened')).toHaveText(/^database:/);
  expect(server.errors).toEqual([]);
});

test('a chart by a choice adds up what each choice holds', async ({ page }) => {
  await page.clock.setFixedTime(NOON);
  const server = await openHome(page, {
    shown: ['day-hero'],
    orders: [
      { paid: at(9), amount: 1200, source: 'Сайт' },
      { paid: at(10), amount: 200, source: 'Сайт' },
      { paid: at(11), amount: 300 },
    ],
  });
  await newChart(page);
  const form = chartForm(page);
  await pickIn(form, 'По чему разбить', 'Откуда');
  const rows = form.getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toHaveText(/^Сайт\s*2\s*67\s*%$/);
  await expect(rows.last()).toHaveText(/^Не указано\s*1\s*33\s*%$/);
  await expect(form.getByRole('button', { name: 'Один столбик' })).toHaveCount(
    0
  );
  await form.getByRole('button', { name: 'Отмена' }).click();
  await expect(form).toBeHidden();
  expect(server.questions).toEqual([]);
});

test('a person without databases is told where to make one', async ({
  page,
}) => {
  await openHome(page, { shown: ['day-hero'] });
  await newChart(page);
  await expect(chartForm(page).getByRole('status')).toContainText(
    'У вас пока нет баз'
  );
  await chartForm(page).getByRole('button', { name: 'Закрыть' }).click();
  await expect(chartForm(page)).toBeHidden();
});
