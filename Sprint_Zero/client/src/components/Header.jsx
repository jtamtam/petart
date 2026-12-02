// The same header on every page: wordmark, Create, My portraits, account links.
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useSession } from '@/auth/SessionProvider.jsx';
import { cn } from '@/lib/utils';

const navClass = ({ isActive }) =>
  cn('text-sm underline-offset-4 hover:underline', isActive && 'underline');

export default function Header() {
  const { session, me, loading, signOut } = useSession();
  const navigate = useNavigate();

  // Leave first, so /admin doesn't bounce to /login while the session clears.
  async function handleLogout() {
    navigate('/', { replace: true });
    await signOut();
  }

  return (
    <header className="bg-background">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-3 px-6 py-5">
        <Link to="/" className="font-heading text-2xl font-semibold tracking-tight" data-testid="nav-home">
          PetArt
        </Link>
        <nav className="flex flex-wrap items-center gap-x-6 gap-y-3" aria-label="Main">
          <NavLink to="/create" className={navClass} data-testid="nav-create">Create</NavLink>
          <NavLink to="/portraits" end className={navClass} data-testid="nav-portraits">My portraits</NavLink>
          {me?.is_admin && <NavLink to="/admin" className={navClass} data-testid="nav-admin">Admin</NavLink>}
          {!loading && session && (
            <Button variant="outline" onClick={handleLogout} data-testid="logout-button">Log out</Button>
          )}
          {!loading && !session && (
            <div className="flex items-center gap-2">
              <Button variant="ghost" asChild>
                <Link to="/login" data-testid="nav-login">Log in</Link>
              </Button>
              <Button asChild>
                <Link to="/signup" data-testid="nav-signup">Sign up</Link>
              </Button>
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}
