import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

export default function NotFoundPage() {
  return (
    <div className="mx-auto max-w-xl px-6 py-28" data-testid="not-found">
      <h1 className="text-4xl font-medium">Page not found</h1>
      <p className="mt-4 text-muted-foreground">This page doesn't exist.</p>
      <Button className="mt-10" asChild>
        <Link to="/">Go home</Link>
      </Button>
    </div>
  );
}
