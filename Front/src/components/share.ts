import { API_BASE } from '../api/client';

/**
 * Shares a link to a page of this site: on a phone, its share sheet; on a computer, just the clipboard (Windows
 * and macOS share dialogs feel out of place there).
 * `path` is the route and query, e.g. 'chain?from=1&to=2'. Returns what happened, for a short note;
 * null when the person closed the share sheet or nothing could be done.
 */
export const shareLink = async (title: string, path: string): Promise<'shared' | 'copied' | null> => {
  const route = path.replace(/^\//, '');
  // Built sites share through the API's preview page (/s/...), so chat apps show what's shared; it sends
  // people on to the site. In development, the plain page.
  const url =
    import.meta.env.MODE === 'development'
      ? `${window.location.origin}${import.meta.env.BASE_URL}${route}`
      : `${API_BASE || window.location.origin}/s/${route}`;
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
