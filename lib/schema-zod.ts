import { z } from 'zod';

// The browser uses the same schemas under a policy that disallows code generation.
if (typeof window !== 'undefined') z.config({ jitless: true });

export { z };
