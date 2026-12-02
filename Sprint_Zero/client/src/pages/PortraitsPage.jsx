// /portraits — my portraits (guests: this browser, last 7 days) and my orders.
import { Link, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { Separator } from '@/components/ui/separator';
import MessageAlert from '@/components/MessageAlert.jsx';
import PageLoading from '@/components/PageLoading.jsx';
import PortraitCard from '@/components/portraits/PortraitCard.jsx';
import OrdersTable from '@/components/portraits/OrdersTable.jsx';
import { useSession } from '@/auth/SessionProvider.jsx';
import { useHistory } from '@/hooks/useHistory.js';

function GuestNote() {
  return (
    <MessageAlert message="Saved in this browser for 7 days. Create an account to keep them." kind="info" testId="guest-note">
      <Button className="mt-3 no-underline!" asChild>
        <Link to="/signup" data-testid="guest-signup">Create a free account</Link>
      </Button>
    </MessageAlert>
  );
}

function NoPortraits() {
  return (
    <Empty className="border border-dashed py-16" data-testid="no-portraits">
      <EmptyHeader>
        <EmptyTitle className="text-xl">No portraits yet</EmptyTitle>
      </EmptyHeader>
      <EmptyContent>
        <Button size="lg" className="h-11 px-5" asChild>
          <Link to="/create">Create your first portrait</Link>
        </Button>
      </EmptyContent>
    </Empty>
  );
}

export default function PortraitsPage() {
  const location = useLocation();
  const { session } = useSession();
  const { data, error } = useHistory();
  const notice = location.state?.notice;

  return (
    <div className="mx-auto max-w-6xl px-6 py-12 sm:py-16">
      {notice && <MessageAlert message={notice} kind="info" testId="welcome-notice" className="mb-10" />}
      <h1 className="text-4xl font-medium sm:text-5xl">My portraits</h1>

      {error && <MessageAlert message={error.message} className="mt-8" testId="portraits-error" />}
      {!error && !data && <PageLoading label="Loading your portraits..." />}

      {data && (
        <>
          {!session && data.guestDays !== null && <div className="mt-8"><GuestNote /></div>}
          <div className="mt-10">
            {data.portraits.length === 0 ? (
              <NoPortraits />
            ) : (
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3" data-testid="portrait-grid">
                {data.portraits.map((p) => <PortraitCard key={p.id} portrait={p} />)}
              </div>
            )}
          </div>

          {data.orders.length > 0 && (
            <section className="mt-20" data-testid="my-orders">
              <Separator className="mb-12" />
              <h2 className="text-2xl font-medium">My orders</h2>
              <div className="mt-6"><OrdersTable orders={data.orders} /></div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
