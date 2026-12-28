import { createRenderEffect, onMount } from 'solid-js';
import { setPageSeo } from '../../../app/utils/utilSeo';
import '../../marketing/components/light-page.css';
import './directory.css';

const DIRECTORY_SITE = 'https://rox.directory/';

/** Rox Directory has a site of its own (`apps/directory`), old links go there. */
export default function DirectoryPage() {
  createRenderEffect(() =>
    setPageSeo({
      title: 'Rox Directory',
      description: 'Rox Directory открыт на отдельном сайте rox.directory.',
      path: '/directory',
      lang: 'ru',
      noindex: true,
    })
  );
  onMount(() => window.location.replace(DIRECTORY_SITE));

  return (
    <div class="light-page directory-moved" lang="ru">
      <h1>Rox Directory</h1>
      <p>
        Сайт открыт по своему адресу:{' '}
        <a href={DIRECTORY_SITE}>rox.directory</a>
      </p>
    </div>
  );
}
