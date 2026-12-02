// An API message (bold) with its optional tip and extra content, in a shadcn Alert.
import { CircleAlertIcon, InfoIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { cn } from '@/lib/utils';

export default function MessageAlert({ message, tip, kind = 'error', testId, className, children }) {
  if (!message) return null;
  const Icon = kind === 'error' ? CircleAlertIcon : InfoIcon;
  return (
    <Alert className={cn('px-4 py-3', className)} data-testid={testId} role={kind === 'error' ? 'alert' : 'status'}>
      <Icon />
      <AlertTitle className="font-semibold">{message}</AlertTitle>
      {(tip || children) && (
        <AlertDescription className="text-foreground">
          {tip && <p>{tip}</p>}
          {children}
        </AlertDescription>
      )}
    </Alert>
  );
}
