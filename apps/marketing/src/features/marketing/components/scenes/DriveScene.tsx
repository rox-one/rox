import Pdf from '@icon/system/regular/file-pdf.svg';
import Text from '@icon/system/regular/file-text.svg';
import Image from '@icon/system/regular/image.svg';
import Sheet from '@icon/system/regular/table.svg';
import { For } from 'solid-js';
import { createScene } from './createScene';
import { hint } from './hint';
import { Fold, Tick } from './parts';

const KINDS = { pdf: Pdf, text: Text, image: Image, sheet: Sheet };
const KIND_NAMES = {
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
  files: readonly { title: string; kind: keyof typeof KINDS; size: string }[];
}[] = [
  {
    title: 'Запуск',
    who: 'Лена',
    day: 'сегодня в 10:15',
    tone: 'blue',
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
    files: [
      { title: 'Версия 2.pdf', kind: 'pdf', size: '84 КБ' },
      { title: 'Приложение.pdf', kind: 'pdf', size: '96 КБ' },
      { title: 'Подписи.pdf', kind: 'pdf', size: '71 КБ' },
    ],
  },
  {
    title: 'Финансы',
    who: 'Олег',
    day: '11 января',
    tone: 'green',
    files: [
      { title: 'Бюджет.xlsx', kind: 'sheet', size: '58 КБ' },
      { title: 'Счёт.pdf', kind: 'pdf', size: '120 КБ' },
      { title: 'Цены.xlsx', kind: 'sheet', size: '44 КБ' },
    ],
  },
];
/** A folder opens, a file loads, the file is there. */
const PHASES = 3;

/** Folders that open under the pointer, and a file on its way in. */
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
                note: `Папка, файлов: ${folder.files.length}`,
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
            </button>
          )}
        </For>
      </div>
      <div class="rs-files">
        <For each={FOLDERS}>
          {(folder, index) => (
            <Fold open={open() === index()}>
              <For each={folder.files}>
                {(file, place) => (
                  <p
                    ref={hint(() => ({
                      title: file.title,
                      note:
                        place() !== 1 || phase() === 2
                          ? `${KIND_NAMES[file.kind]}, ${file.size}`
                          : 'Загружается',
                      rows: [
                        ['Папка', folder.title],
                        ['Загрузил', folder.who],
                        ['Изменён', folder.day],
                      ],
                    }))}
                  >
                    {KINDS[file.kind]({
                      width: 14,
                      height: 14,
                      'aria-hidden': 'true',
                    })}
                    <span>{file.title}</span>
                    <small>{file.size}</small>
                    <Tick on={place() !== 1 || phase() === 2} />
                    <span
                      class="rs-load"
                      data-phase={place() !== 1 ? 2 : phase()}
                    />
                  </p>
                )}
              </For>
            </Fold>
          )}
        </For>
      </div>
    </div>
  );
}
