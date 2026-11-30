import type { ReactElement } from 'react';

import { CrashScreen } from '../ui/catalog/CrashScreen';

const reloadPage = () => {
  window.location.reload();
};

/** La pantalla de un error de render: lo guardado no se pierde al recargar. */
export function CrashRoute({ reload = reloadPage }: { reload?: () => void }): ReactElement {
  return <CrashScreen onReload={reload} />;
}
