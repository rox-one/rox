export default {
  title: 'Агенты и код',
  description:
    'Подключите то, где вы уже работаете. Сессии, запросы на слияние и задачи оттуда появятся на Главной.',
  agents: 'Ваши агенты',
  codeHosts: 'Где лежит ваш код',
  steps: 'Шаги подключения',

  otherAgents: 'Другой агент',
  purposeClaudeCode: 'Сессии с вашего компьютера: что идёт и что ждёт ответа.',
  purposeCodex: 'Сессии в облаке OpenAI или на вашем компьютере.',
  purposeCursor: 'Сессии Cursor Cloud: запуск и ход работы прямо в Rox.',
  purposeOtherAgents:
    'Gemini CLI, OpenCode, Windsurf или любой агент с поддержкой ACP.',
  purposeGithub: 'Запросы на слияние, проверки кода и задачи.',
  purposeGitlab: 'Запросы на слияние, проверки кода, сборки и задачи.',

  connect: 'Подключить',
  connecting: 'Подключаем…',
  disconnect: 'Отключить',
  fix: 'Исправить',
  open: 'Открыть',

  statusConnected: 'Подключено',
  statusNotConnected: 'Не подключено',
  statusOffline: 'Компьютер не в сети',
  statusComputerLinked: 'Компьютер привязан',
  statusChooseRepositories: 'Выберите репозитории',
  statusSignInAgain: 'Войдите снова',
  statusTokenRefused: 'Нужен новый токен',
  statusUnknown: 'Пока нет ответа',
  loadFailed: 'Не удалось загрузить подключение. Обновите страницу.',
  computers: {
    one: '{{count}} компьютер',
    few: '{{count}} компьютера',
    many: '{{count}} компьютеров',
    other: '{{count}} компьютера',
  },
  repositories: {
    one: 'Rox видит {{count}} репозиторий.',
    few: 'Rox видит {{count}} репозитория.',
    many: 'Rox видит {{count}} репозиториев.',
    other: 'Rox видит {{count}} репозитория.',
  },

  stepComputer: 'Привяжите компьютер',
  stepComputerHelp:
    'Программа RoxD на вашем компьютере передаёт сессии в Rox. Ключи и файлы остаются у вас.',
  stepComputerDone: {
    one: 'Привязан {{count}} компьютер.',
    few: 'Привязано {{count}} компьютера.',
    many: 'Привязано {{count}} компьютеров.',
    other: 'Привязано {{count}} компьютера.',
  },
  linkComputer: 'Привязать компьютер',
  linkAnother: 'Привязать ещё',
  manageComputers: 'Ваши компьютеры',
  stepSession: 'Передайте сессию в Rox',
  stepSessionHelp:
    'Откройте {{agent}} на этом компьютере и введите команду. Сессия появится в Rox и будет обновляться сама.',
  stepSessionOther:
    'Откройте агента на этом компьютере и введите команду. Она работает в Gemini CLI, OpenCode, Windsurf, Cursor и Antigravity. Другие агенты с ACP выбираются в самой программе RoxD.',
  codexCloud: 'В облаке OpenAI',
  codexComputer: 'На вашем компьютере',

  githubStepAccount: 'Войдите в GitHub',
  githubStepAccountHelp: 'GitHub попросит подтвердить вход и вернёт вас в Rox.',
  githubExpired:
    'Вход в GitHub больше не действует. Войдите снова, чтобы видеть свою работу.',
  githubSignIn: 'Войти через GitHub',
  githubLinked: 'Подключён аккаунт {{account}}.',
  githubStepRepositories: 'Выберите репозитории',
  githubStepRepositoriesHelp:
    'Rox видит только те репозитории, которые вы выберете на GitHub.',
  githubChoose: 'Выбрать на GitHub',
  githubManage: 'Настройки GitHub в Rox',

  gitlabStepToken: 'Создайте токен в GitLab',
  gitlabStepTokenHelp:
    'Название и единственное право read_api уже заполнены. Нажмите там кнопку создания и скопируйте токен.',
  gitlabHost: 'Адрес GitLab',
  gitlabHostInvalid: 'Введите адрес, например gitlab.com.',
  gitlabOpen: 'Открыть GitLab',
  gitlabStepPaste: 'Вставьте токен сюда',
  gitlabToken: 'Токен доступа',
  gitlabTokenHelp:
    'С ним Rox может только читать. Токен хранится в зашифрованном виде и больше нигде не показывается.',
  gitlabConnect: 'Подключить GitLab',
  gitlabConnected: 'GitLab подключён',
  gitlabReplace: 'Заменить токен',
  gitlabExpires: 'Токен действует до {{date}}.',
  gitlabRefused:
    'GitLab больше не принимает этот токен. Создайте новый и замените его.',
  gitlabDisconnectTitle: 'Отключить GitLab?',
  gitlabDisconnectBody:
    'Rox удалит свою копию токена. В самом GitLab токен останется действующим, пока вы не отзовёте его там.',
  gitlabDisconnectFailed: 'Не удалось отключить GitLab',
  gitlabErrorHost:
    'Rox не может открыть этот адрес. Нужен GitLab, доступный из интернета по https.',
  gitlabErrorNotGitlab: 'По этому адресу нет GitLab.',
  gitlabErrorToken:
    'GitLab не принял токен. Проверьте, что он скопирован целиком и не истёк.',
  gitlabErrorScope:
    'Этот токен не может читать проекты. Создайте токен с правом read_api.',
  gitlabErrorOther:
    'Не удалось подключить GitLab. Попробуйте ещё раз через минуту.',
};
