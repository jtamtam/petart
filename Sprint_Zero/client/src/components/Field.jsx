// Labelled input with an inline error message underneath.
export default function Field({ label, name, error, testId, children, ...inputProps }) {
  const id = inputProps.id || name.replace(/\./g, '-');
  return (
    <div>
      <label htmlFor={id} className="field-label">{label}</label>
      {children || (
        <input
          id={id}
          name={name}
          data-testid={testId}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`field-input ${error ? 'border-accent' : ''}`}
          {...inputProps}
        />
      )}
      {error && <p id={`${id}-error`} className="field-error">{error}</p>}
    </div>
  );
}
