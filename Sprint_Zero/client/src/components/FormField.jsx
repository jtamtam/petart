// One labelled input with its inline error, built from shadcn Field + Input.
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

export default function FormField({ id, label, error, testId, className, ...inputProps }) {
  const inputId = id || inputProps.name;
  return (
    <Field data-invalid={error ? true : undefined} className={className}>
      <FieldLabel htmlFor={inputId}>{label}</FieldLabel>
      <Input
        id={inputId}
        className="h-10"
        aria-invalid={error ? true : undefined}
        data-testid={testId}
        {...inputProps}
      />
      {error && <FieldError data-testid={testId ? `${testId}-error` : undefined}>{error}</FieldError>}
    </Field>
  );
}
