// Error boundary for every page: React Router catches render errors and shows this.
import { Link, useRouteError } from 'react-router-dom';
import { Button } from '@/components/ui/button';

export default function RouteError() {
  const error = useRouteError();
  console.error(error);
  return (
    <div className="mx-auto max-w-xl px-6 py-28" data-testid="page-error">
      <h1 className="text-4xl font-medium">This page hit a snag</h1>
      <p className="mt-4 text-muted-foreground">Please reload the page. If it keeps happening, start again from the home page.</p>
      <div className="mt-10 flex gap-3">
        <Button onClick={() => window.location.reload()}>Reload</Button>
        <Button variant="outline" asChild>
          <Link to="/">Go home</Link>
        </Button>
      </div>
    </div>
  );
}
