// A 3:2 frame in the portrait's own black (#0A0A0A), so the picture and any empty space
// around it read as one. The stub engine's transparent head also sits on this black.
import { cn } from '@/lib/utils';

export default function PortraitFrame({ src, alt = 'Portrait of your dog', className, children, testId = 'portrait-frame' }) {
  return (
    <div className={cn('relative aspect-[3/2] w-full overflow-hidden bg-[#0A0A0A]', className)} data-testid={testId}>
      {src && <img src={src} alt={alt} className="absolute inset-0 size-full object-contain" draggable="false" />}
      {children}
    </div>
  );
}
