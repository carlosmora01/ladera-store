import { createContext, useContext, type ReactElement, type ReactNode } from 'react';

import type { Ports } from '../ports/ports';

const PortsContext = createContext<Ports | null>(null);
const NowContext = createContext<() => number>(Date.now);

export function PortsProvider(props: {
  ports: Ports;
  /** El reloj de la app; por defecto `Date.now`. */
  now?: () => number;
  children: ReactNode;
}): ReactElement {
  return (
    <PortsContext.Provider value={props.ports}>
      <NowContext.Provider value={props.now ?? Date.now}>{props.children}</NowContext.Provider>
    </PortsContext.Provider>
  );
}

export function usePorts(): Ports {
  const ports = useContext(PortsContext);
  if (ports === null) throw new Error('usePorts must be used inside a PortsProvider');
  return ports;
}

export const useNow = (): (() => number) => useContext(NowContext);
