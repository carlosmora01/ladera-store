import { renderApp } from './render-app';

type App = ReturnType<typeof renderApp>;
type RenderOptions = Parameters<typeof renderApp>[0];

/** El pathname del fondo que viaja en `location.state`, si trae la forma esperada. */
export function backgroundOf(state: unknown): string | undefined {
  if (typeof state !== 'object' || state === null || !('background' in state)) return undefined;
  const { background } = state;
  if (typeof background !== 'object' || background === null || !('pathname' in background)) return undefined;
  return typeof background.pathname === 'string' ? background.pathname : undefined;
}

/** Recarga la pestaña: la misma URL con su `history.state`, el mismo almacenamiento y el mismo doble del API. */
export function reload(app: App, options: Omit<NonNullable<RenderOptions>, 'path' | 'background'> = {}): App {
  const { location } = app.router.state;
  app.unmount();
  return renderApp({
    storage: app.storage,
    storeApi: app.storeApi,
    ...options,
    path: location.pathname,
    background: backgroundOf(location.state),
  });
}
