/*
  Layout.tsx: the global frame: top bar with the Kalima wordmark, then the page.
*/
import { Link, Outlet } from 'react-router-dom';
import { Logo } from '../ui/Logo';

export function Layout() {
  return (
    <div className="app">
      <header className="topbar">
        <Link to="/" className="topbar__brand" aria-label="Kalima home">
          <Logo />
        </Link>
        <div className="topbar__right" />
      </header>
      <Outlet />
    </div>
  );
}
