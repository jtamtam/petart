import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <div className="mx-auto max-w-xl px-6 py-24 text-center">
      <p className="eyebrow">404</p>
      <h1 className="mt-3 text-3xl">Page not found</h1>
      <Link to="/" className="btn-primary mt-8">Go home</Link>
    </div>
  );
}
