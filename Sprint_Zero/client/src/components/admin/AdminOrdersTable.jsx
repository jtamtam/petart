// Every order, newest first. email_failed rows are highlighted with "Resend email".
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDate, sizeLabel } from '@/lib/format.js';
import { cn } from '@/lib/utils';

const HEADINGS = ['Order', 'Date', 'Customer', 'Email', 'Size', 'Status', 'File', ''];

export default function AdminOrdersTable({ orders, resending, rowErrors, onResend }) {
  return (
    <Table className="min-w-[880px]" data-testid="admin-orders-table">
      <TableHeader>
        <TableRow>{HEADINGS.map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow>
      </TableHeader>
      <TableBody>
        {orders.map((o) => {
          const failed = o.status === 'email_failed';
          return (
            <TableRow key={o.order_number} className={cn('align-top', failed && 'bg-muted')} data-testid={`admin-row-${o.order_number}`}>
              <TableCell className="font-medium">{o.order_number}</TableCell>
              <TableCell>{formatDate(o.created_at)}</TableCell>
              <TableCell>
                {o.customer.full_name}
                {o.is_guest && <span className="ml-2 text-xs text-muted-foreground">(guest)</span>}
              </TableCell>
              <TableCell>{o.customer.email}</TableCell>
              <TableCell>{sizeLabel(o.print_size)}</TableCell>
              <TableCell>
                <Badge variant={failed ? 'default' : 'outline'} data-testid={`status-${o.order_number}`}>{o.status}</Badge>
              </TableCell>
              <TableCell>
                {o.file_url ? <a href={o.file_url} target="_blank" rel="noreferrer" className="underline">Open file</a> : '—'}
              </TableCell>
              <TableCell>
                {failed && (
                  <Button variant="outline" size="sm" disabled={resending === o.order_number}
                    onClick={() => onResend(o.order_number)} data-testid={`resend-${o.order_number}`}>
                    {resending === o.order_number && <Spinner />}
                    Resend email
                  </Button>
                )}
                {rowErrors[o.order_number] && <p className="mt-2 max-w-[220px] text-xs whitespace-normal" role="alert">{rowErrors[o.order_number]}</p>}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
