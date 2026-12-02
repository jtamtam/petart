// "My orders": number, date and size, each linking to its confirmation.
import { Link } from 'react-router-dom';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDate, sizeLabel } from '@/lib/format.js';

export default function OrdersTable({ orders }) {
  return (
    <Table data-testid="orders-table">
      <TableHeader>
        <TableRow>
          <TableHead>Order</TableHead>
          <TableHead>Date</TableHead>
          <TableHead>Size</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {orders.map((o) => (
          <TableRow key={o.order_number} data-testid={`order-row-${o.order_number}`}>
            <TableCell>
              <Link to={`/orders/${o.order_number}`} className="underline">{o.order_number}</Link>
            </TableCell>
            <TableCell>{formatDate(o.created_at)}</TableCell>
            <TableCell>{sizeLabel(o.print_size)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
