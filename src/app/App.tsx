/*
  App.tsx: the route table. Student, teacher and dev pages are declared here.
*/
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '../ui/components';
import { Layout } from './Layout';
import { Landing } from '../features/Landing';
import { Join } from '../features/student/Join';
import { StudentHome } from '../features/student/StudentHome';
import { DevUI } from '../features/dev/DevUI';
import { DevAI } from '../features/dev/DevAI';
import { NotFound } from './NotFound';

export function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Landing />} />
            <Route path="/join" element={<Join />} />
            <Route path="/learn/:classId" element={<StudentHome />} />
            <Route path="/dev/ui" element={<DevUI />} />
            <Route path="/dev/ai" element={<DevAI />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}
