// Small loading indicator with a visible label.
export default function Spinner({ label = 'Loading...', className = '' }) {
  return (
    <div role="status" className={`flex items-center justify-center gap-3 py-16 text-stone ${className}`}>
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-linen border-t-ink" />
      <span>{label}</span>
    </div>
  );
}
