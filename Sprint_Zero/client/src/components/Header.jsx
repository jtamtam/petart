import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useSession } from '../auth/SessionProvider.jsx';

const navClass = ({ isActive }) => `text-sm ${isActive ? 'text-ink' : 'text-stone hover:text-ink'}`;

export default function Header() {
  const { session, me, loading, signOut } = useSession();
  const navigate = useNavigate();

  // Navigate first, so a protected page doesn't redirect to /login when the session clears.
  async function handleLogout() {
    navigate('/', { replace: true });
    await signOut();
  }

  return (
    <header className="sticky top-0 z-20 border-b border-linen/70 bg-ivory/90 backdrop-blur">
      <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-4 px-6 py-4">
        <Link to="/" className="font-serif text-2xl tracking-tight text-ink" data-testid="nav-home">
          Pet<span className="text-accent">Art</span>
        </Link>
        <nav className="flex items-center gap-4 sm:gap-6">
          <a href="/#how-it-works" className="hidden text-sm text-stone hover:text-ink md:inline">How it works</a>
          <a href="/#features" className="hidden text-sm text-stone hover:text-ink md:inline">Features</a>
          <NavLink to="/create" className={navClass}>Create</NavLink>
          {!loading && session && (
            <>
              {me?.is_admin && <NavLink to="/admin" className={navClass} data-testid="nav-admin">Admin</NavLink>}
              <NavLink to="/account" className={navClass} data-testid="nav-account">My account</NavLink>
              <button type="button" onClick={handleLogout} className="btn-secondary px-4 py-2" data-testid="logout-button">
                Log out
              </button>
            </>
          )}
          {!loading && !session && (
            <>
              <NavLink to="/login" className={navClass} data-testid="nav-login">Log in</NavLink>
              <Link to="/signup" className="btn-primary px-4 py-2" data-testid="nav-signup">Sign up</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
