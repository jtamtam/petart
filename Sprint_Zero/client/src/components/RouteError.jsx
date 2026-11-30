// Error boundary for every page: React Router catches render errors and shows this.
import { Link, useRouteError } from 'react-router-dom';

export default function RouteError() {
  const error = useRouteError();
  console.error(error);
  return (
    <div className="mx-auto max-w-xl px-6 py-24 text-center" data-testid="page-error">
      <p className="eyebrow">Something went wrong</p>
      <h1 className="mt-3 text-3xl">This page hit a snag</h1>
      <p className="mt-3 text-stone">Please reload the page. If it keeps happening, start again from the home page.</p>
      <div className="mt-8 flex justify-center gap-3">
        <button type="button" className="btn-primary" onClick={() => window.location.reload()}>Reload</button>
        <Link to="/" className="btn-secondary">Go home</Link>
      </div>
    </div>
  );
}
