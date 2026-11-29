/* NotFound.tsx: the 404 page, with one way back. */
import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { EmptyState } from '../ui/components';

export function NotFound() {
  return (
    <main className="page page--narrow">
      <EmptyState
        icon={Compass}
        title="This page doesn't exist"
        text="The link may be old, or the address has a typo."
        action={
          <Link to="/" className="k-btn k-btn--primary">
            Back to Kalima
          </Link>
        }
      />
    </main>
  );
}
