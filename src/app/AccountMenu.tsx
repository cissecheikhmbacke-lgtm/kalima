/*
  AccountMenu.tsx: the account menu, like Claude (Journée Notebook, N3).

  A click on the user block at the bottom left opens a menu above it:
    - the name and role, and the device status ("On this computer" or "Cloud only");
    - Settings: a dialog (appearance, default paper, writing pace, show the pen, tutor
      language, reset local data with a confirm step);
    - the theme inline: light, dark, system;
    - Keyboard shortcuts: a dialog listing them (also "?" anywhere);
    - Install app (when the browser offers it);
    - Get help: the /help page;
    - About Kalima: version, licence, GitHub, Firebase AI Logic;
    - Leave this demo / Sign out: clears what is on this computer and goes to the landing.

  Keyboard: the menu is a real role="menu": arrow keys move through the items, Home / End,
  Escape closes it and focus returns to the button.
*/
import { useEffect, useId, useRef, useState, type KeyboardEvent as RKeyboardEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronsUpDown, CircleHelp, Download, Info, Keyboard, LogOut, Monitor, Moon, Settings, Sun } from 'lucide-react';
import { Modal, cx } from '../ui/components';
import { initials } from '../ui/courseStyle';
import { setThemeChoice, useThemeChoice, type ThemeChoice } from '../ui/theme';
import { promptInstall, useCanInstall } from '../ui/install';
import { PAPERS, SPEEDS, setSheetPrefs, useSheetPrefs, type Paper, type Speed } from '../ui/sheetPrefs';
import { useDevice } from '../ai/device';
import { db } from '../data/db';
import { getAuthService } from '../ai/firebase';

export const GITHUB = 'https://github.com/cissecheikhmbacke-lgtm/kalima';
export const VERSION = '0.2.0';

type Dialog = 'settings' | 'shortcuts' | 'about' | null;

/** Clears everything Kalima keeps on this computer (classes, chats, notebook, settings). */
export async function clearLocalData() {
  try {
    await getAuthService()?.signOut();
  } catch {
    /* not signed in */
  }
  db.close();
  await db.delete().catch(() => {});
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('kalima'))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    /* storage blocked */
  }
}

export function AccountMenu({ name, role, demo }: { name: string; role: 'Student' | 'Teacher'; demo: boolean }) {
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const nav = useNavigate();
  const device = useDevice();
  const canInstall = useCanInstall();
  const theme = useThemeChoice();
  const menuId = useId();
  const onDevice = device.availability === 'available';

  // "?" anywhere opens the shortcuts (Shell sends the event).
  useEffect(() => {
    const on = () => setDialog('shortcuts');
    window.addEventListener('kalima:shortcuts', on);
    return () => window.removeEventListener('kalima:shortcuts', on);
  }, []);

  useEffect(() => {
    if (!open) return;
    const first = menu.current?.querySelector<HTMLElement>('[role^="menuitem"]');
    first?.focus();
    const away = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) btn.current?.focus();
  };
  const onMenuKey = (e: RKeyboardEvent) => {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([disabled])') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const go = (j: number) => {
      e.preventDefault();
      items[(j + items.length) % items.length]?.focus();
    };
    if (e.key === 'ArrowDown') go(i + 1);
    else if (e.key === 'ArrowUp') go(i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(items.length - 1);
    else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') close(false);
  };
  const pick = (f: () => void) => () => {
    close(false);
    f();
  };

  const leave = async () => {
    await clearLocalData();
    nav('/', { replace: true });
    window.location.reload();
  };

  return (
    <div className="acct">
      <button
        ref={btn}
        type="button"
        className={cx('acct__btn', open && 'is-open')}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
          }
        }}
        data-testid="account-button"
      >
        <span className="side-user__avatar" aria-hidden>
          {initials(name)}
        </span>
        <span className="side-user__text">
          <b>{name}</b>
          <span>{role === 'Student' ? (onDevice ? 'On this computer' : 'Cloud only') : 'Teacher'}</span>
        </span>
        <ChevronsUpDown size={15} className="acct__chev" aria-hidden />
      </button>
      {open && (
        <div className="acct__menu" role="menu" id={menuId} aria-label="Account" ref={menu} onKeyDown={onMenuKey} data-testid="account-menu">
          <div className="acct__who">
            <b>{name}</b>
            <span>
              {role === name ? '' : `${role} · `}
              {onDevice ? 'On this computer' : 'Cloud only'}
            </span>
          </div>
          <div className="acct__sep" role="separator" />
          <MenuItem icon={Settings} onClick={pick(() => setDialog('settings'))} testId="menu-settings">
            Settings
          </MenuItem>
          <div className="acct__theme" role="group" aria-label="Theme">
            <span>Theme</span>
            <ThemeSwitch value={theme} />
          </div>
          <MenuItem icon={Keyboard} onClick={pick(() => setDialog('shortcuts'))} hint="?" testId="menu-shortcuts">
            Keyboard shortcuts
          </MenuItem>
          {canInstall && (
            <MenuItem icon={Download} onClick={pick(() => void promptInstall())} testId="menu-install">
              Install app
            </MenuItem>
          )}
          <div className="acct__sep" role="separator" />
          <MenuItem icon={CircleHelp} onClick={pick(() => nav('/help'))} testId="menu-help">
            Get help
          </MenuItem>
          <MenuItem icon={Info} onClick={pick(() => setDialog('about'))} testId="menu-about">
            About Kalima
          </MenuItem>
          <div className="acct__sep" role="separator" />
          <MenuItem icon={LogOut} onClick={pick(() => void leave())} testId="menu-leave">
            {demo ? 'Leave this demo' : 'Sign out'}
          </MenuItem>
        </div>
      )}
      <SettingsDialog open={dialog === 'settings'} onClose={() => setDialog(null)} onReset={leave} />
      <ShortcutsDialog open={dialog === 'shortcuts'} onClose={() => setDialog(null)} />
      <AboutDialog open={dialog === 'about'} onClose={() => setDialog(null)} />
    </div>
  );
}

function MenuItem({ icon: Icon, children, onClick, hint, testId }: { icon: typeof Settings; children: ReactNode; onClick: () => void; hint?: string; testId?: string }) {
  return (
    <button type="button" role="menuitem" className="acct__item" onClick={onClick} tabIndex={-1} data-testid={testId}>
      <Icon size={16} aria-hidden /> <span className="grow">{children}</span>
      {hint && <kbd className="acct__kbd">{hint}</kbd>}
    </button>
  );
}

/** Light / dark / system, as three small radio buttons (used in the menu and in Settings). */
function ThemeSwitch({ value }: { value: ThemeChoice }) {
  const opts: { v: ThemeChoice; icon: typeof Sun; label: string }[] = [
    { v: 'light', icon: Sun, label: 'Light' },
    { v: 'dark', icon: Moon, label: 'Dark' },
    { v: 'system', icon: Monitor, label: 'System' },
  ];
  return (
    <span className="tswitch" role="radiogroup" aria-label="Theme">
      {opts.map((o) => (
        <button
          key={o.v}
          type="button"
          role="menuitemradio"
          aria-checked={value === o.v}
          aria-label={o.label}
          title={o.label}
          tabIndex={-1}
          className={cx('tswitch__btn', value === o.v && 'is-on')}
          onClick={() => setThemeChoice(o.v)}
          data-testid={`theme-${o.v}`}
        >
          <o.icon size={14} aria-hidden />
        </button>
      ))}
    </span>
  );
}

const PAPER_NAME: Record<Paper, string> = { lined: 'Lined', grid: 'Grid (5 mm)', plain: 'Plain' };
const SPEED_NAME: Record<Speed, string> = { calm: 'Calm', normal: 'Normal', quick: 'Quick' };

function SettingsDialog({ open, onClose, onReset }: { open: boolean; onClose: () => void; onReset: () => Promise<void> }) {
  const prefs = useSheetPrefs();
  const theme = useThemeChoice();
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!open) setConfirm(false);
  }, [open]);
  return (
    <Modal open={open} title="Settings" onClose={onClose} width={480}>
      <div className="settings" data-testid="settings-dialog">
        <SettingRow label="Appearance" htmlFor="set-theme">
          <select id="set-theme" value={theme} onChange={(e) => setThemeChoice(e.target.value as ThemeChoice)}>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
            <option value="system">System</option>
          </select>
        </SettingRow>
        <SettingRow label="Default paper" hint="New pages start on it. Each page can change its own." htmlFor="set-paper">
          <select id="set-paper" value={prefs.paper} onChange={(e) => setSheetPrefs({ paper: e.target.value as Paper })}>
            {PAPERS.map((p) => (
              <option key={p} value={p}>
                {PAPER_NAME[p]}
              </option>
            ))}
          </select>
        </SettingRow>
        <SettingRow label="Writing pace" hint="How fast Kalima writes on the board." htmlFor="set-pace">
          <select id="set-pace" value={prefs.speed} onChange={(e) => setSheetPrefs({ speed: e.target.value as Speed })}>
            {(Object.keys(SPEEDS) as Speed[]).map((s) => (
              <option key={s} value={s}>
                {SPEED_NAME[s]} ({SPEEDS[s]} letters/s)
              </option>
            ))}
          </select>
        </SettingRow>
        <SettingRow label="Show the pen" hint="A small pen follows Kalima's writing." htmlFor="set-pen">
          <input id="set-pen" type="checkbox" className="switch" checked={prefs.pen} onChange={(e) => setSheetPrefs({ pen: e.target.checked })} />
        </SettingRow>
        <SettingRow label="Tutor language" htmlFor="set-lang">
          <select id="set-lang" value="en" onChange={() => {}}>
            <option value="en">English</option>
            <option value="more" disabled>
              More languages later
            </option>
          </select>
        </SettingRow>
        <div className="settings__danger">
          <div>
            <b>Reset local data</b>
            <p>Removes your classes, chats and notebook pages from this computer. Your teacher keeps what was already sent.</p>
          </div>
          {confirm ? (
            <div className="settings__confirm">
              <button type="button" className="btn-sm btn-sm--outlined" onClick={() => setConfirm(false)}>
                Cancel
              </button>
              <button type="button" className="btn-sm btn-sm--danger" onClick={() => void onReset()} data-testid="reset-confirm">
                Yes, reset
              </button>
            </div>
          ) : (
            <button type="button" className="btn-sm btn-sm--outlined" onClick={() => setConfirm(true)} data-testid="reset-local">
              Reset…
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

function SettingRow({ label, hint, htmlFor, children }: { label: string; hint?: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="settings__row">
      <label htmlFor={htmlFor}>
        <b>{label}</b>
        {hint && <span>{hint}</span>}
      </label>
      {children}
    </div>
  );
}

export const SHORTCUTS: [string, string][] = [
  ['N', 'New chat'],
  ['B', 'Show or hide the board'],
  ['P', 'Pen'],
  ['H', 'Highlighter'],
  ['E', 'Eraser'],
  ['L', 'Lasso'],
  ['T', 'Type a line'],
  ['Ctrl + Z', 'Undo on the board'],
  ['Ctrl + Shift + Z', 'Redo on the board'],
  ['?', 'This list'],
];

function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} title="Keyboard shortcuts" onClose={onClose} width={420}>
      <dl className="shortcuts" data-testid="shortcuts-dialog">
        {SHORTCUTS.map(([k, what]) => (
          <div key={k} className="shortcuts__row">
            <dt>
              {k.split(' + ').map((part, i) => (
                <span key={i}>
                  {i > 0 && ' + '}
                  <kbd>{part}</kbd>
                </span>
              ))}
            </dt>
            <dd>{what}</dd>
          </div>
        ))}
      </dl>
      <p className="shortcuts__note">Letters work when you are not typing in a field.</p>
    </Modal>
  );
}

function AboutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} title="About Kalima" onClose={onClose} width={420}>
      <div className="about" data-testid="about-dialog">
        <p>
          <b>Kalima</b> is the AI tutor a teacher can trust in class: hints, not answers, even offline.
        </p>
        <dl>
          <dt>Version</dt>
          <dd>{VERSION}</dd>
          <dt>Licence</dt>
          <dd>Apache-2.0</dd>
          <dt>Code</dt>
          <dd>
            <a href={GITHUB} target="_blank" rel="noreferrer">
              GitHub
            </a>
          </dd>
        </dl>
        <p className="about__built" translate="no">
          Built with Firebase AI Logic
        </p>
      </div>
    </Modal>
  );
}
