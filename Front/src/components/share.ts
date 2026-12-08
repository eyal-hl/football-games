/**
 * Shares a link to a page of this site: the phone's share sheet where there is one, else the clipboard.
 * `path` is the route and query, e.g. 'chain?from=1&to=2'. Returns what happened, for a short note;
 * null when the person closed the share sheet or nothing could be done.
 */
export const shareLink = async (title: string, path: string): Promise<'shared' | 'copied' | null> => {
  const url = `${window.location.origin}${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`;
  try {
    if (navigator.share) {
      await navigator.share({ title, url });
      return 'shared';
    }
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    return null;
  }
};
