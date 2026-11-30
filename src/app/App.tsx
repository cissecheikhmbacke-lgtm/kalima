/*
  App.tsx: the route table. The landing page stands alone, student and teacher pages live
  in the sidebar shell (Shell.tsx), and the hidden dev pages keep a plain top bar (Layout.tsx).
*/
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '../ui/components';
import { Layout } from './Layout';
import { Shell } from './Shell';
import { Landing } from '../features/Landing';
import { Join } from '../features/student/Join';
import { DemoStart } from '../features/student/DemoStart';
import { StudentHome } from '../features/student/StudentHome';
import { Session } from '../features/student/Session';
import { TeacherHome } from '../features/teacher/TeacherHome';
import { TeacherClass } from '../features/teacher/TeacherClass';
import { PackEditor } from '../features/teacher/PackEditor';
import { TestTutor } from '../features/teacher/TestTutor';
import { DevUI } from '../features/dev/DevUI';
import { DevAI } from '../features/dev/DevAI';
import { PhotoLab } from '../features/dev/PhotoLab';
import { NotFound } from './NotFound';

export function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <Routes>
          {/* The landing page draws its own navigation. */}
          <Route path="/" element={<Landing />} />
          {/* Students and teachers work inside the sidebar shell. */}
          <Route element={<Shell />}>
            <Route path="/join" element={<Join />} />
            <Route path="/demo" element={<DemoStart />} />
            <Route path="/learn/:classId" element={<StudentHome />} />
            <Route path="/learn/:classId/:packId" element={<Session />} />
            <Route path="/teach" element={<TeacherHome />} />
            <Route path="/teach/:classId" element={<TeacherClass />} />
            <Route path="/teach/:classId/new" element={<PackEditor />} />
            <Route path="/teach/:classId/pack/:packId" element={<PackEditor />} />
            <Route path="/teach/:classId/pack/:packId/test" element={<TestTutor />} />
          </Route>
          {/* Hidden dev pages keep the simple top bar. */}
          <Route element={<Layout />}>
            <Route path="/dev/ui" element={<DevUI />} />
            <Route path="/dev/ai" element={<DevAI />} />
            <Route path="/lab/photo" element={<PhotoLab />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}
