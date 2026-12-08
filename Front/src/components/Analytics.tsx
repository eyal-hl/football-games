import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Page views for GoatCounter (privacy-friendly: no cookies, no personal data), only in builds given a
 * site code (VITE_GOATCOUNTER, from the GOATCOUNTER_CODE repo variable). Counts each route, not its query.
 */
const CODE = import.meta.env.VITE_GOATCOUNTER as string | undefined;

type GoatCounter = { count?: (opts: { path: string }) => void };

const Analytics = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!CODE || document.getElementById('goatcounter')) return;
    const script = document.createElement('script');
    script.id = 'goatcounter';
    script.async = true;
    script.src = 'https://gc.zgo.at/count.js';
    script.dataset.goatcounter = `https://${CODE}.goatcounter.com/count`;
    script.dataset.goatcounterSettings = JSON.stringify({ no_onload: true });
    document.head.appendChild(script);
  }, []);
  useEffect(() => {
    if (!CODE) return;
    const count = () => (window as unknown as { goatcounter?: GoatCounter }).goatcounter?.count?.({ path: pathname });
    if ((window as unknown as { goatcounter?: GoatCounter }).goatcounter?.count) count();
    else document.getElementById('goatcounter')?.addEventListener('load', count, { once: true });
  }, [pathname]);
  return null;
};

export default Analytics;
