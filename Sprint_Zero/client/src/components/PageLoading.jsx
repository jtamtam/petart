// A quiet loading line for whole pages.
import { Spinner } from '@/components/ui/spinner';

export default function PageLoading({ label = 'Loading...' }) {
  return (
    <div className="flex items-center justify-center gap-3 px-6 py-32 text-muted-foreground" data-testid="page-loading">
      <Spinner />
      <span className="text-sm">{label}</span>
    </div>
  );
}
