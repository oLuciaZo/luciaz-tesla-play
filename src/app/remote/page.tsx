import { RemoteClient } from '@/components/RemoteClient';

export const dynamic = 'force-dynamic';

export default async function RemotePage({
  searchParams,
}: {
  searchParams: Promise<{ room?: string }>;
}) {
  const resolved = await searchParams;
  return <RemoteClient initialRoomCode={resolved.room} />;
}
