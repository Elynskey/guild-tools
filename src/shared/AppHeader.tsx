import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Crest } from '../design-system/Crest';
import { Icon } from '../design-system/Icon';
import { useTestMode } from './useTestMode';
import { DEVELOPER_NAV, MORE_NAV, PRIMARY_NAV, type NavItem } from './navItems';

/** A dropdown of links. Closes on Escape, on a click outside it, and when you pick a link. */
function NavMenu({ label, items }: { label: string; items: NavItem[] }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  const current = items.some((i) => i.to === pathname);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        wrap.current?.querySelector('button')?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="crd-menu" ref={wrap}>
      <button
        type="button"
        className="crd-menu__btn"
        aria-haspopup="true"
        aria-expanded={open}
        data-current={current}
        onClick={() => setOpen((o) => !o)}
      >
        {label}
        <Icon name="chevron-down" size={16} />
      </button>
      {open && (
        <div className="crd-menu__panel">
          {items.map((i) => (
            <NavLink key={i.to} to={i.to} className="crd-navlink" onClick={() => setOpen(false)}>
              {i.label}
            </NavLink>
          ))}
        </div>
      )}
    </div>
  );
}

interface AppHeaderProps {
  displayName: string | null;
  signOut: () => void;
}

/** The one header every screen shares: brand, the main links, grouped menus, who's signed in. */
export function AppHeader({ displayName, signOut }: AppHeaderProps) {
  const testMode = useTestMode();
  return (
    <header className="crd-appbar">
      <div className="crd-appbar__in">
        <Link to="/" className="crd-brand" aria-label="Guild Tools home">
          <Crest size={32} />
          Guild Tools
        </Link>
        <nav className="crd-nav" aria-label="Main">
          {PRIMARY_NAV.map((i) => (
            <NavLink key={i.to} to={i.to} className="crd-navlink">
              {i.label}
            </NavLink>
          ))}
          <NavMenu label="More" items={MORE_NAV} />
          {testMode && <NavMenu label="Developer" items={DEVELOPER_NAV} />}
        </nav>
        {displayName && (
          <div className="crd-user">
            <span>{displayName}</span>
            <button type="button" className="crd-textbtn" onClick={signOut}>
              Sign out
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
