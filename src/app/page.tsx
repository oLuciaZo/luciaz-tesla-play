import { EntryGateClient } from '@/components/EntryGateClient';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  const configuredPublicUrl = process.env.PUBLIC_URL || process.env.NEXT_PUBLIC_PUBLIC_URL;
  return <EntryGateClient configuredPublicUrl={configuredPublicUrl} />;
}
