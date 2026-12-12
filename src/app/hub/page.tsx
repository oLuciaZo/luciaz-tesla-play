import { HubClient } from '@/components/HubClient';

export const dynamic = 'force-dynamic';

export default async function HubPage({
  searchParams,
}: {
  searchParams: Promise<{ room?: string }>;
}) {
  const resolved = await searchParams;
  return <HubClient initialRoomCode={resolved.room} />;
}
