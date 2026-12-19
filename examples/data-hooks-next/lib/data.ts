// The hooks, typed from the route's own definition. `import type` keeps the server code out of the bundle.
import { createDataHooks } from '@humanikio/react';
import type { AppData } from '@/app/api/data/[...path]/route';

export const { useQuery, useMutation } = createDataHooks<AppData>({ api: '/api/data' });
