import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import TopBar from './components/TopBar';
import Home from './pages/Home';
import GridPage from './games/grid/GridPage';
import ConnectionsPage from './games/connections/ConnectionsPage';
import ChainPage from './games/chain/ChainPage';
import WhoAmIPage from './games/whoami/WhoAmIPage';
import PlayersPage from './pages/PlayersPage';
import CombosPage from './pages/CombosPage';
import WhoFitsPage from './games/whofits/WhoFitsPage';
import StatsPage from './pages/StatsPage';
import PlayerPage from './pages/PlayerPage';
import Analytics from './components/Analytics';

const TITLES: Record<string, string> = {
  '/grid': 'Grid',
  '/connections': 'Connections',
  '/chain': 'Chain',
  '/who-am-i': 'Who am I?',
  '/who-fits': 'Who fits?',
  '/players': 'Players',
  '/combos': 'Combos',
  '/stats': 'Your stats',
};

/** Names the browser tab after the page, so tabs and history say where they lead. */
const PageTitle = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    const page = TITLES[pathname];
    document.title = page ? `${page} · Football Explorer` : 'Football Explorer';
  }, [pathname]);
  return null;
};

const App = () => (
  <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
    <PageTitle />
    <Analytics />
    <TopBar />
    <main id="main">
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/grid" element={<GridPage />} />
        <Route path="/connections" element={<ConnectionsPage />} />
        <Route path="/chain" element={<ChainPage />} />
        <Route path="/who-am-i" element={<WhoAmIPage />} />
        <Route path="/who-fits" element={<WhoFitsPage />} />
        <Route path="/players" element={<PlayersPage />} />
        <Route path="/combos" element={<CombosPage />} />
        <Route path="/stats" element={<StatsPage />} />
        <Route path="/player/:id" element={<PlayerPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </main>
  </BrowserRouter>
);

export default App;
