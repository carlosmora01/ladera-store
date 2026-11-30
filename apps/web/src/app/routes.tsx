import type { RouteObject } from 'react-router';

import { AppShell } from './AppShell';
import { CrashRoute } from './CrashRoute';

export { OVERLAY_PATHS, ROUTE_PATTERNS } from './route-paths';

export const routes: RouteObject[] = [{ path: '*', element: <AppShell />, errorElement: <CrashRoute /> }];
