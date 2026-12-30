import { apiResponse } from '@/lib/server/api';
import { cloudConfig } from '@/lib/server/config';

export const dynamic = 'force-dynamic';

export function GET() {
  try {
    cloudConfig();
    return apiResponse({ status: 'ok' });
  } catch {
    return apiResponse({ status: 'unavailable' }, 503);
  }
}
