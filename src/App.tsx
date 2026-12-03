import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { TotemPage } from './pages/TotemPage';
import { TvPage } from './pages/TvPage';
import { AttendantPage } from './pages/AttendantPage';
import { DashboardPage } from './pages/DashboardPage';

/** Define título da aba e ícone (favicon) a partir das configurações da loja. */
function useBranding() {
  useEffect(() => {
    fetch('/api/snapshot')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const name = data?.settings?.storeName?.trim();
        if (name) document.title = `${name} Senhas`;
      })
      .catch(() => {});

    fetch('/media/favicon.svg', { method: 'HEAD' })
      .then((r) => {
        if (!r.ok) return;
        let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
        if (!link) {
          link = document.createElement('link');
          link.rel = 'icon';
          document.head.appendChild(link);
        }
        link.type = 'image/svg+xml';
        link.href = '/media/favicon.svg';
      })
      .catch(() => {});
  }, []);
}

export default function App() {
  useBranding();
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
