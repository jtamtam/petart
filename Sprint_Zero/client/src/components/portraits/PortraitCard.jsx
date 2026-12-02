// One card in "My portraits": the portrait in its black frame, or "Creating..." while generating.
import { Link } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import PortraitFrame from '@/components/PortraitFrame.jsx';
import { expiresIn, formatDate } from '@/lib/format.js';

export default function PortraitCard({ portrait }) {
  const generating = portrait.status === 'generating';
  const expiry = expiresIn(portrait.expires_at);
  return (
    <Link to={`/portraits/${portrait.id}`} className="block" data-testid={`portrait-card-${portrait.id}`}>
      <Card className="gap-0 py-0 transition-opacity hover:opacity-90">
        <PortraitFrame src={generating ? null : portrait.image_url} testId="portrait-card-frame">
          {generating && (
            <p className="absolute inset-0 flex items-center justify-center gap-2 bg-background/80 text-sm">
              <Spinner /> Creating...
            </p>
          )}
        </PortraitFrame>
        <CardContent className="flex justify-between gap-3 py-3 text-sm">
          <span>{formatDate(portrait.created_at)}</span>
          {portrait.ordered && <span>Ordered</span>}
          {!portrait.ordered && expiry && <span className="text-muted-foreground" data-testid="portrait-expiry">{expiry}</span>}
        </CardContent>
      </Card>
    </Link>
  );
}
