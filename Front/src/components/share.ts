import { track } from './track';

/**
 * Shares a link to a page of this site: on a phone, its share sheet; on a computer, just the clipboard (Windows
 * and macOS share dialogs feel out of place there).
 * `path` is the route and query, e.g. 'chain?from=1&to=2'. Returns what happened, for a short note;
 * null when the person closed the share sheet or nothing could be done.
 */
export const shareLink = async (title: string, path: string): Promise<'shared' | 'copied' | null> => {
  // The site's own address (GitHub Pages). The API's /s/... preview pages still work, but their run.app
  // address looks foreign, so links point straight at the site; chat apps show the site's general preview.
  const url = `${window.location.origin}${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`;
  track(`share/${path.replace(/^\//, '').split('?')[0]}`);
  try {
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ title, url });
      return 'shared';
    }
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    return null;
  }
};
