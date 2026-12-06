import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import TopBar from './components/TopBar';
import Home from './pages/Home';
import GridPage from './games/grid/GridPage';
import ConnectionsPage from './games/connections/ConnectionsPage';

const App = () => (
  <BrowserRouter>
    <TopBar />
    <main id="main">
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/grid" element={<GridPage />} />
        <Route path="/connections" element={<ConnectionsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </main>
  </BrowserRouter>
);

export default App;
