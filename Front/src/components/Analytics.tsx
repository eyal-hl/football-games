import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { CODE, countPage } from './track';

/** Loads GoatCounter (when the build has a site code) and counts each route, not its query. */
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
  useEffect(() => countPage(pathname), [pathname]);
  return null;
};

export default Analytics;
