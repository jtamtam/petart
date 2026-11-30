const LABELS = { confirmed: 'Confirmed', emailed: 'Confirmed', email_failed: 'Email failed' };

// Customers see "Confirmed" for both confirmed and emailed; admins see the raw status.
export default function StatusBadge({ status, raw = false }) {
  const failed = status === 'email_failed';
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${failed ? 'bg-accent/10 text-accent' : 'bg-parchment text-ink'}`}>
      {raw ? status : LABELS[status] || status}
    </span>
  );
}
