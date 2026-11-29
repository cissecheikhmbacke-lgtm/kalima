/*
  App.tsx: the route table. Student, teacher and dev pages are declared here.
*/
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '../ui/components';
import { Layout } from './Layout';
import { DevUI } from '../features/dev/DevUI';
import { DevAI } from '../features/dev/DevAI';

function Placeholder({ title }: { title: string }) {
  return (
    <main style={{ padding: 48 }}>
      <h1 className="display" style={{ fontSize: 40 }}>{title}</h1>
    </main>
  );
}

export function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Placeholder title="Kalima" />} />
            <Route path="/dev/ui" element={<DevUI />} />
            <Route path="/dev/ai" element={<DevAI />} />
            <Route path="*" element={<Placeholder title="Page not found" />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}
