/*
  App.tsx: the route table. Student, teacher and dev pages are declared here.
*/
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '../ui/components';
import { Layout } from './Layout';
import { Landing } from '../features/Landing';
import { Join } from '../features/student/Join';
import { StudentHome } from '../features/student/StudentHome';
import { Session } from '../features/student/Session';
import { TeacherHome } from '../features/teacher/TeacherHome';
import { TeacherClass } from '../features/teacher/TeacherClass';
import { PackEditor } from '../features/teacher/PackEditor';
import { TestTutor } from '../features/teacher/TestTutor';
import { DevUI } from '../features/dev/DevUI';
import { DevAI } from '../features/dev/DevAI';
import { DevFonts } from '../features/dev/DevFonts';
import { PhotoLab } from '../features/dev/PhotoLab';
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
            <Route path="/learn/:classId/:packId" element={<Session />} />
            <Route path="/teach" element={<TeacherHome />} />
            <Route path="/teach/:classId" element={<TeacherClass />} />
            <Route path="/teach/:classId/new" element={<PackEditor />} />
            <Route path="/teach/:classId/pack/:packId" element={<PackEditor />} />
            <Route path="/teach/:classId/pack/:packId/test" element={<TestTutor />} />
            <Route path="/dev/ui" element={<DevUI />} />
            <Route path="/dev/ai" element={<DevAI />} />
            <Route path="/dev/fonts" element={<DevFonts />} />
            <Route path="/lab/photo" element={<PhotoLab />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}
