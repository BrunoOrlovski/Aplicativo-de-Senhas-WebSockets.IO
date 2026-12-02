import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { TotemPage } from './pages/TotemPage';
import { TvPage } from './pages/TvPage';
import { AttendantPage } from './pages/AttendantPage';
import { DashboardPage } from './pages/DashboardPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<AttendantPage />} />
        <Route path="/atendente" element={<Navigate to="/" replace />} />
        <Route path="/totem" element={<TotemPage />} />
        <Route path="/tv" element={<TvPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
