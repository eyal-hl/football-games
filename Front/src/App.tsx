import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import TopBar from './components/TopBar';
import Home from './pages/Home';
import GridPage from './games/grid/GridPage';
import ConnectionsPage from './games/connections/ConnectionsPage';
import ChainPage from './games/chain/ChainPage';
import WhoAmIPage from './games/whoami/WhoAmIPage';
import PlayersPage from './pages/PlayersPage';
import CombosPage from './pages/CombosPage';

const App = () => (
  <BrowserRouter>
    <TopBar />
    <main id="main">
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/grid" element={<GridPage />} />
        <Route path="/connections" element={<ConnectionsPage />} />
        <Route path="/chain" element={<ChainPage />} />
        <Route path="/who-am-i" element={<WhoAmIPage />} />
        <Route path="/players" element={<PlayersPage />} />
        <Route path="/combos" element={<CombosPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </main>
  </BrowserRouter>
);

export default App;
