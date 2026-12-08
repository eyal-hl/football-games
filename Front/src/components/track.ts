/**
 * GoatCounter counting (privacy-friendly: no cookies, no personal data). Only builds given a site code
 * (VITE_GOATCOUNTER, from the GOATCOUNTER_CODE repo variable) count anything.
 * Page views are routes without their query; events are names like 'chain/won' or 'share/combos'.
 */
export const CODE = import.meta.env.VITE_GOATCOUNTER as string | undefined;

type GoatCounter = { count?: (opts: { path: string; title?: string; event?: boolean }) => void };

const send = (opts: { path: string; title?: string; event?: boolean }) => {
  if (!CODE) return;
  const gc = () => (window as unknown as { goatcounter?: GoatCounter }).goatcounter;
  if (gc()?.count) gc()!.count!(opts);
  else document.getElementById('goatcounter')?.addEventListener('load', () => gc()?.count?.(opts), { once: true });
};

export const countPage = (pathname: string) => send({ path: pathname });

/** Counts something done on the site, e.g. track('chain/won'). */
export const track = (name: string) => send({ path: name, title: name, event: true });
