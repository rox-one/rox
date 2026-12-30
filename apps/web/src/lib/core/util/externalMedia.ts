import {
  staticFileIdEndpoint,
  staticFileReferenceEndpoint,
} from '../constant/servers';

/** What a markdown image or video node says about where its file is. */
export type MediaReference = {
  srcType: string;
  url: string;
  id?: string;
};

/** An id that stays one path segment, so it can't point at another route. */
const FILE_ID = /^(?!\.+$)[\w.-]+$/;
const STATIC_FILE_PATH = /^(?!\.+(?:\?|$))[\w.-]+(?:\?size=\d+)?$/;

function isInlineUrl(url: string): boolean {
  return /^(?:blob|data):/i.test(url);
}

/** Whether `url` is an uploaded file on Rox's own static file host. */
export function isStaticFileUrl(url: string): boolean {
  let href: string;
  try {
    // Parsed first, so `..` segments are resolved before the comparison.
    href = new URL(url).href;
  } catch {
    return false;
  }
  return [staticFileIdEndpoint(''), staticFileReferenceEndpoint('')].some(
    (files) =>
      href.startsWith(files) && STATIC_FILE_PATH.test(href.slice(files.length))
  );
}

/** Whether showing this file requests an address outside Rox's file storage. */
export function isExternalMedia(media: MediaReference): boolean {
  if (media.srcType === 'dss' || media.srcType === 'sfs') {
    return !FILE_ID.test(media.id ?? '');
  }
  if (isInlineUrl(media.url)) return false;
  return media.srcType === 'local' || !isStaticFileUrl(media.url);
}

/** The host a reader is asked about, or the address itself when it has none. */
export function mediaHost(url: string): string {
  try {
    return new URL(url).host || url;
  } catch {
    return url;
  }
}
