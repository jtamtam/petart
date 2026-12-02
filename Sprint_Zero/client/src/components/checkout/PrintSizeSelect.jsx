// "Print size": 12 x 8 in, 18 x 12 in, 24 x 16 in (a shadcn Select).
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PRINT_SIZES } from '@/lib/format.js';

export default function PrintSizeSelect({ value, onChange, error, disabled }) {
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor="print_size">Print size</FieldLabel>
      <Select name="print_size" value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id="print_size" className="h-10 w-full" aria-invalid={error ? true : undefined} data-testid="input-print_size">
          <SelectValue placeholder="Choose a size" />
        </SelectTrigger>
        <SelectContent>
          {PRINT_SIZES.map((s) => (
            <SelectItem key={s.value} value={s.value} data-testid={`print-size-${s.value}`}>{s.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      {error && <FieldError>{error}</FieldError>}
    </Field>
  );
}
