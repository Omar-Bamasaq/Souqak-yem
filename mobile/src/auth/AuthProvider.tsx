import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { api } from '../api/api';
import { useDataState } from '../data/DataProvider';
import { ViewerProvider } from '../navigation/viewer';
import { createSession, readStoreEligibility, type State } from './session';
import { secureSession } from './secure-session';
import { useConversationSocket } from '../features/messages/realtime';

const privateKey = ['private', 'native'] as const;
const storeTypes = ['store', 'family-production'] as const;
const AuthContext = createContext<{
  state: State;
  session: ReturnType<typeof createSession>;
  stores: (typeof storeTypes)[number][];
  liveMessages: boolean;
} | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const queryClient = useQueryClient();
  const { online } = useDataState();
  const [state, onState] = useState<State>({ kind: 'checking' });
  const [session] = useState(() => createSession({
    api, storage: secureSession(api.origin), onState,
    clearPrivate() {
      void queryClient.cancelQueries({ queryKey: privateKey });
      queryClient.removeQueries({ queryKey: privateKey });
    },
  }));
  const userId = state.kind === 'authenticated' ? state.user.id : null;
  const liveMessages = useConversationSocket(userId, session, online);
  const eligibility = useQuery({
    queryKey: [...privateKey, userId, 'stores'],
    enabled: Boolean(userId),
    retry: false,
    staleTime: 30_000,
    queryFn: ({ signal }) => readStoreEligibility(storeTypes, (type) =>
      session.read((token) => api.nativeStore(type, token, signal))),
  });
  const stores = userId ? (eligibility.data ?? []) : [];

  useEffect(() => {
    if (online === false) return;
    void session.restore();
    void session.flushPending().catch(() => undefined);
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') {
        void session.restore();
        void session.flushPending().catch(() => undefined);
      }
    });
    return () => subscription.remove();
  }, [online, session]);

  return (
    <AuthContext.Provider value={{ state, session, stores, liveMessages }}>
      <ViewerProvider value={userId ? {
        kind: 'member', store: stores.length ? 'eligible' : eligibility.isPending || eligibility.isError ? 'unknown' : 'ineligible',
      } : { kind: 'guest' }}>
        {children}
      </ViewerProvider>
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('AuthProvider is missing.');
  return auth;
}
