/*
  Layout.tsx: the global frame: top bar (wordmark, page slot, device chip), then the page.
  Screens put content in the middle of the top bar (mode banner, class name) with
  <TopbarSlot>, which renders through a React portal (no state ping-pong).
*/
import { createContext, useContext, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, Outlet } from 'react-router-dom';
import { Logo } from '../ui/Logo';
import { DeviceChip, DevicePanelProvider } from '../ui/DevicePanel';

const SlotCtx = createContext<HTMLElement | null>(null);

export function TopbarSlot({ children }: { children: ReactNode }) {
  const el = useContext(SlotCtx);
  return el ? createPortal(children, el) : null;
}

export function Layout() {
  const [slotEl, setSlotEl] = useState<HTMLElement | null>(null);
  return (
    <DevicePanelProvider>
      <SlotCtx.Provider value={slotEl}>
        <div className="app">
          <header className="topbar">
            <Link to="/" className="topbar__brand" aria-label="Kalima home">
              <Logo />
            </Link>
            <div className="topbar__slot" ref={setSlotEl} />
            <div className="topbar__right">
              <DeviceChip />
            </div>
          </header>
          <Outlet />
        </div>
      </SlotCtx.Provider>
    </DevicePanelProvider>
  );
}
