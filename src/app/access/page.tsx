import { AccessGateClient } from '@/components/AccessGateClient';
import { safeNextPath } from '@/lib/access';

export const dynamic = 'force-dynamic';

export default async function AccessPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const resolved = await searchParams;
  return <AccessGateClient nextPath={safeNextPath(resolved.next)} />;
}
