/** What «Настроить с помощью» on /sdk puts on the clipboard: everything a coding
    agent needs to set up `@rox-one/sdk` in the reader's project. The code is
    the code of the guide, apps/docs/developers/sdk.mdx; change them together. */
export const SDK_AGENT_PROMPT = `Настрой в моём проекте работу с Rox SDK и проверь, что подключение работает.

## Что это
Rox это рабочее пространство: документы, задачи, каналы, почта, календарь, базы данных, звонки и агенты. Приложение: https://app.rox.one
Rox SDK это пакет @rox-one/sdk для TypeScript и JavaScript, работает в Node.js и Bun. Программа с моим ключом действует от моего имени и видит то же, что и я.

## Документация
Прочитай первую ссылку до начала работы, остальные открывай по мере надобности.
- Руководство по SDK: https://rox.one/docs/developers/sdk
- Полное описание пакета: https://github.com/rox-one/rox/tree/main/packages/sdk#readme (после установки есть и в node_modules/@rox-one/sdk/README.md)
- Примеры: https://github.com/rox-one/rox/tree/main/packages/sdk/examples
- События: https://rox.one/docs/concepts/event-system
- Упоминания: https://rox.one/docs/concepts/mentions
- Вся документация Rox: https://rox.one/docs
Точные имена методов и их параметры бери из типов пакета: node_modules/@rox-one/sdk/dist/src/rox.d.ts и папка entities рядом. Не придумывай методы, которых там нет.

## Что сделать
1. Посмотри, как устроен проект: менеджер пакетов, TypeScript или JavaScript, где лежат переменные окружения. Если проекта нет, создай его в новой папке: npm init -y, затем npm pkg set type=module.
2. Установи пакет тем менеджером, который уже используется, например: npm install @rox-one/sdk. Пакет собран как модуль ES. Если проект на CommonJS, не меняй его целиком, а напиши код для Rox в файле .mts или .mjs.
3. Попроси меня создать ключ: приложение Rox, «Настройки», «Интеграции», «Ключи API», «Создать ключ». Ключ начинается с mak_ и показывается один раз. Я сам положу его в переменную окружения ROX_API_KEY или в файл .env.
4. Проверь, что .env есть в .gitignore, и добавь его, если нет. Добавь в .env.example строку ROX_API_KEY= без значения.
5. Создай файл с проверкой подключения и запусти его. Он только читает:

import { Rox } from '@rox-one/sdk';

const rox = new Rox({});
const me = await rox.users.me();
console.log(await me.email());

new Rox({}) сам берёт ключ из ROX_API_KEY. Сам пакет файл .env не читает: загрузи его так, как принято в проекте, например node --env-file=.env или tsx --env-file=.env. Bun загружает его сам.
6. Если в ответ пришёл мой адрес почты, подключение работает. Скажи мне об этом и спроси, что автоматизировать первым.

## Что умеет SDK
const doc = await rox.documents.create({ name: 'Отчёт', markdown: '# Итоги' });
console.log(doc.webUrl());
const task = await rox.tasks.create({ name: 'Проверить отчёт', assignees: [me], shareWithTeam: false });
for await (const hit of rox.documents.search('отчёт')) console.log(await hit.name(), hit.webUrl());

Новый документ видит только его автор, пока не вызвать doc.setTeamShare(true). Новую задачу без shareWithTeam: false сразу видит вся команда.

Сообщение в канал, msg превращает документ в живое упоминание:
import { msg } from '@rox-one/sdk';
await rox.channels.byId('ID_КАНАЛА').send(msg\`Готово: \${doc}\`);

События приходят по соединению, которое открывает сама программа, публичный адрес не нужен:
rox.events.on('message.posted', async ({ metadata, target }) => {
  if (metadata.sender === me.id) return; // не отвечать самому себе
  if (target.type === 'channel') await target.message.reply('Принято');
});
const stop = await rox.events.listen();

Ещё есть базы данных (rox.databases), формы (rox.forms), календарь (rox.calendar), почта (rox.email), проекты (rox.initiatives) и автоматизации (rox.routines).
Бот действует от своего имени, его токен создают в «Настройки», «Интеграции», «Боты и вебхуки»: new Rox({ auth: { type: 'bot', token: process.env.ROX_BOT_TOKEN } }). В TypeScript сначала проверь, что переменная задана.

## Правила
- Не проси прислать ключ в чат, не печатай его, не записывай в код и не добавляй в репозиторий.
- Не используй ключ в коде, который попадает в браузер.
- Без моего согласия ничего не создавай, не меняй, не удаляй и не отправляй в Rox. Для проверки хватит чтения.
- Методы с пометкой @experimental могут быть закрыты для моего аккаунта и отвечать 403 или 404. Не строй на них основное решение.

## Если что-то не работает
- 401: ключ неверный, удалён или не попал в переменную ROX_API_KEY.
- 403: у меня нет доступа к этому объекту.
- 404: неверный идентификатор, или функция не открыта для аккаунта.
- 429: слишком много запросов, подожди и повтори.
- «Cannot use await at the top level» или ошибка импорта: файл запускается не как модуль ES, см. шаг 2.
Если не помогло, опиши мне точную ошибку без ключа. Сообщить о ней можно здесь: https://github.com/rox-one/rox/issues
`;
