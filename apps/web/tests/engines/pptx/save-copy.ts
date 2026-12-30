import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';

/** Saves a copy with the editor's Save As shortcut; the downloaded file's bytes. */
export async function saveCopy(page: Page): Promise<Buffer> {
  const downloading = page.waitForEvent('download');
  await page.keyboard.press('ControlOrMeta+Shift+s');
  return readFile(await (await downloading).path());
}
