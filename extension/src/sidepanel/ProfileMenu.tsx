import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ExternalLink, KeyRound, LayoutList, LogOut, UserRound } from 'lucide-react';
import type { SessionUser } from '../shared/messages';

// Profile, settings (AI provider + API keys) and the tracker are edited in the Backedstory
// web app; these open it in a new tab.
const APP_LINKS = [
  { path: '/profile', label: 'My profile', hint: 'Experience, skills, education', Icon: UserRound },
  { path: '/settings', label: 'Settings & API keys', hint: 'AI provider, model, preferences', Icon: KeyRound },
  { path: '/tracker', label: 'Application tracker', hint: 'Saved and generated jobs', Icon: LayoutList },
] as const;

interface Props {
  user: SessionUser;
  onSignOut: () => void;
}

export default function ProfileMenu({ user, onSignOut }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const openInApp = (path: string) => {
    setOpen(false);
    void chrome.tabs.create({ url: `${__APP_ORIGIN__}${path}` });
  };

  const name = user.display_name?.trim() || user.email;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-sm font-semibold text-slate-900 hover:bg-slate-50"
      >
        <UserRound className="h-4 w-4" aria-hidden />
        Profile
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-10 mt-2 w-64 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg"
        >
          <div className="border-b border-slate-200 px-3 py-2">
            <p className="truncate text-sm font-semibold text-slate-900">{name}</p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
          </div>

          {APP_LINKS.map(({ path, label, hint, Icon }) => (
            <button
              key={path}
              type="button"
              role="menuitem"
              onClick={() => openInApp(path)}
              className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-slate-50"
            >
              <Icon className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 text-sm text-slate-900">
                  {label}
                  <ExternalLink className="h-3 w-3 text-slate-500" aria-hidden />
                </span>
                <span className="block text-xs text-slate-500">{hint}</span>
              </span>
            </button>
          ))}

          <p className="border-t border-slate-200 px-3 py-2 text-xs text-slate-500">
            Opens the Backedstory website in a new tab. The extension always uses the account you're
            signed in with there; to switch accounts, sign out on the website and sign in as the other one.
          </p>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onSignOut();
            }}
            className="flex w-full items-center gap-2.5 border-t border-slate-200 px-3 py-2 text-left text-sm text-red-600 hover:bg-slate-50"
          >
            <LogOut className="h-4 w-4" aria-hidden />
            Disconnect extension
          </button>
        </div>
      )}
    </div>
  );
}
