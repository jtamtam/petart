// Consistent error / info box. Server messages are shown as-is.
export default function Alert({ kind = 'error', children, testId }) {
  if (!children) return null;
  const styles = kind === 'error'
    ? 'border-accent/30 bg-accent/5 text-accent'
    : kind === 'success'
      ? 'border-emerald-700/30 bg-emerald-50 text-emerald-900'
      : 'border-linen bg-parchment text-ink';
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} data-testid={testId} className={`rounded-xl border px-4 py-3 text-sm ${styles}`}>
      {children}
    </div>
  );
}
