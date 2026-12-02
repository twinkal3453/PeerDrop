import { lazy } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
const Dashboard = lazy(() => import('./pages/Dashboard'));
const SendFiles = lazy(() => import('./pages/SendFiles'));
const ReceiveFiles = lazy(() => import('./pages/ReceiveFiles'));
const Transfers = lazy(() => import('./pages/Transfers'));
const History = lazy(() => import('./pages/History'));
const Settings = lazy(() => import('./pages/Settings'));
const About = lazy(() => import('./pages/About'));
export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="send" element={<SendFiles />} />
          <Route path="receive" element={<ReceiveFiles />} />
          <Route path="transfers" element={<Transfers />} />
          <Route path="history" element={<History />} />
          <Route path="settings" element={<Settings />} />
          <Route path="about" element={<About />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
