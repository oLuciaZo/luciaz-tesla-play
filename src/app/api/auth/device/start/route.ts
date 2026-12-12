import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-utils';
import { startDeviceAuthorization } from '@/lib/google-oauth';

export const dynamic = 'force-dynamic';

export async function POST(): Promise<NextResponse> {
  try {
    const flow = await startDeviceAuthorization();
    return NextResponse.json({ ok: true, ...flow });
  } catch (error) {
    return handleApiError(error);
  }
}
