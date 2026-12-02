// Sends signed-out visitors to /login and remembers where they were going. Only /admin uses it.
import { Navigate, useLocation } from 'react-router-dom';
import { useSession } from './SessionProvider.jsx';
import PageLoading from '@/components/PageLoading.jsx';

export default function ProtectedRoute({ children }) {
  const { session, loading } = useSession();
  const location = useLocation();

  if (loading) return <PageLoading label="Loading..." />;
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return children;
}
