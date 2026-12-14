import { createContext, useContext } from 'react';
import type { Viewer } from './model';

// No identity or store entitlement is resolved until the server integration.
export const ViewerProvider = createContext<Viewer>({ kind: 'guest' });

export function useViewer() {
  return useContext(ViewerProvider);
}
