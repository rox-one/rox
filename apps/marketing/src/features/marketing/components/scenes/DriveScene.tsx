import { For } from 'solid-js';
import { createScene } from './createScene';
import { type FileKind, FilePicture } from './FilePicture';
import { hint } from './hint';
import { Fold, Tick } from './parts';

const KIND_NAMES: Record<FileKind, string> = {
  pdf: 'Документ PDF',
  text: 'Текстовый документ',
  image: 'Изображение',
  sheet: 'Таблица',
};
const FOLDERS: readonly {
  who: string;
  day: string;
  title: string;
  tone: string;
  size: string;
  files: readonly { title: string; kind: FileKind; size: string }[];
}[] = [
  {
    title: 'Запуск',
    who: 'Лена',
    day: 'сегодня в 10:15',
    tone: 'blue',
    size: '18 ГБ',
    files: [
      { title: 'План.docx', kind: 'text', size: '84 КБ' },
      { title: 'Обложка.png', kind: 'image', size: '2,1 МБ' },
      { title: 'Вопросы.docx', kind: 'text', size: '32 КБ' },
    ],
  },
  {
    title: 'Договоры',
    who: 'Марк',
    day: 'сегодня в 9:50',
    tone: 'violet',
    size: '4 ГБ',
    files: [
      { title: 'Версия 2.pdf', kind: 'pdf', size: '84 КБ' },
      { title: 'Подписи.pdf', kind: 'pdf', size: '71 КБ' },
      { title: 'Реестр.xlsx', kind: 'sheet', size: '96 КБ' },
    ],
  },
  {
    title: 'Финансы',
    who: 'Олег',
    day: '11 января',
    tone: 'green',
    size: '9 ГБ',
    files: [
      { title: 'Бюджет.xlsx', kind: 'sheet', size: '58 КБ' },
      { title: 'Счёт.pdf', kind: 'pdf', size: '120 КБ' },
      { title: 'Цены.xlsx', kind: 'sheet', size: '44 КБ' },
    ],
  },
];
/** What takes the place, in percent of the whole terabyte. */
const PLACE = [
  { title: 'Видео и записи', size: '124 ГБ', tone: 'orange', part: 12.4 },
  { title: 'Фотографии', size: '58 ГБ', tone: 'violet', part: 5.8 },
  { title: 'Документы', size: '32 ГБ', tone: 'blue', part: 3.2 },
] as const;

/** A folder opens, a file loads, the file is there. */
const PHASES = 3;

/** The free terabyte, folders that open and a file on its way in. */
export function DriveScene() {
  const scene = createScene({
    steps: FOLDERS.length * PHASES,
    rest: 2,
    interval: 1300,
  });
  const open = () => Math.floor(scene.step() / PHASES);
  const phase = () => scene.step() % PHASES;
  return (
    <div class="rs-panel rs-drive" ref={scene.ref}>
      <div class="rs-place">
        <p>
          <b>214 ГБ</b> <small>занято из 1 ТБ</small>
          <small>навсегда</small>
        </p>
        <div>
          <For each={PLACE}>
            {(item) => (
              <i
                data-tone={item.tone}
                style={{ width: `${item.part}%` }}
                ref={hint({ title: item.title, note: item.size })}
              />
            )}
          </For>
        </div>
      </div>
      <div class="rs-folders">
        <For each={FOLDERS}>
          {(folder, index) => (
            <button
              type="button"
              data-tone={folder.tone}
              aria-pressed={open() === index()}
              onClick={() => scene.go(index() * PHASES + 2)}
              ref={hint({
                title: folder.title,
                note: `Папка, ${folder.size}`,
                rows: [
                  ['Владелец', folder.who],
                  ['Изменена', folder.day],
                ],
              })}
            >
              <span class="rs-folder">
                <i />
                <i />
                <b />
              </span>
              {folder.title}
              <small>{folder.size}</small>
            </button>
          )}
        </For>
      </div>
      <div class="rs-files">
        <For each={FOLDERS}>
          {(folder, index) => (
            <Fold open={open() === index()}>
              <div class="rs-file-tiles">
                <For each={folder.files}>
                  {(file, place) => {
                    const isIn = () => place() !== 1 || phase() === 2;
                    return (
                      <div
                        data-in={isIn()}
                        ref={hint(() => ({
                          title: file.title,
                          note: isIn()
                            ? `${KIND_NAMES[file.kind]}, ${file.size}`
                            : 'Загружается',
                          rows: [
                            ['Папка', folder.title],
                            ['Загрузил', folder.who],
                            ['Изменён', folder.day],
                          ],
                        }))}
                      >
                        <FilePicture kind={file.kind} />
                        <span
                          class="rs-load"
                          data-phase={place() !== 1 ? 2 : phase()}
                        />
                        <p>
                          <span>{file.title}</span>
                          <Tick on={isIn()} />
                        </p>
                        <small>{isIn() ? file.size : 'загрузка'}</small>
                      </div>
                    );
                  }}
                </For>
              </div>
            </Fold>
          )}
        </For>
      </div>
    </div>
  );
}
