import { ApiError } from '../api/errors.ts';

export type Login = { mode: 'email' | 'identifier'; identifier: string; password: string };
export type User = { id: string; name: string; email: string | null; phone: string | null; phoneVerifiedAt?: string | null;
  canManageListingPublication?: boolean };
type Tokens = { accessToken: string; refreshToken: string };
export type State =
  | { kind: 'checking' | 'guest' | 'unavailable' | 'expired' }
  | { kind: 'authenticated'; user: User };
export type Stored = { active: string | null; pending: string[] };

type Options = {
  api: {
    nativeLogin: (credentials: Login, signal?: AbortSignal) => Promise<Tokens>;
    nativeRefresh: (refreshToken: string, signal?: AbortSignal) => Promise<Tokens>;
    nativeMe: (access: string, signal?: AbortSignal) => Promise<User>;
    nativeLogout: (refreshToken: string) => Promise<void>;
  };
  storage: {
    read: () => Promise<Stored>; write: (value: Stored) => Promise<void>;
    blockRestore?: () => void; allowRestore?: () => void;
  };
  onState: (state: State) => void;
  clearPrivate: () => void;
};

function ended(error: unknown) {
  return error instanceof ApiError && (error.status === 401 || error.status === 403 ||
    error.code === 'SESSION_TOKEN_ROTATED');
}

export async function readStoreEligibility<T>(types: readonly T[], read: (type: T) => Promise<boolean>) {
  const results = await Promise.all(types.map(read));
  return types.filter((_, index) => results[index]);
}

export function createSession({ api, storage, onState, clearPrivate }: Options) {
  let state: State = { kind: 'checking' };
  let stored: Stored = { active: null, pending: [] };
  let access: string | null = null;
  let epoch = 0;
  let connection = new AbortController();
  let flight: Promise<string | null> | null = null;
  let writes = Promise.resolve();
  let pendingFlight: Promise<void> | null = null;
  let loaded: Promise<void> | undefined;
  let loggingIn = false;

  function emit(value: State) {
    state = value;
    onState(value);
  }

  function save(value: Stored) {
    stored = value;
    const write = writes.then(() => storage.write(value));
    writes = write.catch(() => undefined);
    return write;
  }

  function load() {
    return loaded ??= storage.read().then((value) => { stored = value; }).catch((error) => {
      loaded = undefined;
      throw error;
    });
  }

  function clear(kind: 'guest' | 'expired') {
    epoch++;
    connection.abort();
    connection = new AbortController();
    access = null;
    flight = null;
    clearPrivate();
    emit({ kind });
    const pending = [...new Set([...stored.pending, ...(stored.active ? [stored.active] : [])])].slice(-8);
    let markerError: unknown;
    try { storage.blockRestore?.(); } catch (error) { markerError = error; }
    return save({ active: null, pending }).catch((error) => {
      if (markerError) throw error;
    });
  }

  function flushPending() {
    if (pendingFlight) return pendingFlight;
    pendingFlight = (async () => {
      await load();
      await writes;
      for (const token of stored.pending) {
        try { await api.nativeLogout(token); } catch { break; }
        await save({ ...stored, pending: stored.pending.filter((item) => item !== token) });
      }
    })().finally(() => { pendingFlight = null; });
    return pendingFlight;
  }

  async function verify(token: string, generation: number, signal: AbortSignal) {
    const user = await api.nativeMe(token, signal);
    if (epoch !== generation) return null;
    access = token;
    emit({ kind: 'authenticated', user });
    return token;
  }

  function restore(forceRefresh = false) {
    if (loggingIn) return Promise.resolve(access);
    if (flight) return flight;
    const generation = epoch;
    const signal = connection.signal;
    const operation = (async () => {
      try {
        await load();
        if (generation !== epoch) return null;
        if (!stored.active) {
          if (state.kind !== 'expired' && !loggingIn) emit({ kind: 'guest' });
          return null;
        }
        if (access && !forceRefresh) {
          try { return await verify(access, generation, signal); } catch (error) {
            if (!(error instanceof ApiError) || error.code !== 'TOKEN_EXPIRED') throw error;
          }
        }
        const tokens = await api.nativeRefresh(stored.active, signal);
        if (generation !== epoch) return null;
        await save({ ...stored, active: tokens.refreshToken });
        if (generation !== epoch) return null;
        access = tokens.accessToken;
        return await verify(tokens.accessToken, generation, signal);
      } catch (error) {
        if (generation === epoch) {
          if (ended(error)) {
            await clear('expired').catch(() => undefined);
            void flushPending().catch(() => undefined);
          } else if (state.kind !== 'authenticated') {
            emit({ kind: 'unavailable' });
          } else {
            clearPrivate();
            emit({ kind: 'unavailable' });
          }
        }
        return null;
      }
    })();
    const tracked = operation.finally(() => { if (flight === tracked) flight = null; });
    flight = tracked;
    return tracked;
  }

  return {
    restore,
    flushPending,
    async login(credentials: Login) {
      if (loggingIn || state.kind === 'checking') return;
      loggingIn = true;
      const generation = epoch;
      const signal = connection.signal;
      try {
        await load();
        if (stored.active || epoch !== generation) return;
        const tokens = await api.nativeLogin(credentials, signal);
        if (epoch !== generation) {
          void api.nativeLogout(tokens.refreshToken).catch(() => undefined);
          return;
        }
        try {
          await save({ ...stored, active: tokens.refreshToken });
          if (epoch === generation) storage.allowRestore?.();
        } catch (error) {
          await clear('guest').catch(() => undefined);
          void api.nativeLogout(tokens.refreshToken).catch(() => undefined);
          throw error;
        }
        if (epoch !== generation) return;
        access = tokens.accessToken;
        await verify(tokens.accessToken, generation, signal);
      } catch (error) {
        if (epoch === generation && stored.active) {
          if (ended(error)) {
            await clear('expired').catch(() => undefined);
            void flushPending().catch(() => undefined);
          } else emit({ kind: 'unavailable' });
        }
        throw error;
      } finally {
        loggingIn = false;
      }
    },
    logout() {
      const cleared = clear('guest');
      return cleared.finally(() => { void flushPending().catch(() => undefined); });
    },
    async mutate<T>(send: (token: string, signal: AbortSignal) => Promise<T>) {
      const generation = epoch;
      if (!access || state.kind !== 'authenticated') throw new ApiError('unauthorized');
      try {
        const result = await send(access, connection.signal);
        if (epoch !== generation) throw new ApiError('cancelled');
        return result;
      } catch (error) {
        if (epoch !== generation) throw new ApiError('cancelled');
        if (error instanceof ApiError) {
          if (error.code === 'TOKEN_EXPIRED') await restore(true);
          if (['SESSION_REVOKED', 'ACCOUNT_UNAVAILABLE', 'PASSWORD_RESET_REQUIRED'].includes(error.code ?? '')) {
            await clear('expired').catch(() => undefined);
            void flushPending().catch(() => undefined);
          }
        }
        throw error;
      }
    },
    async read<T>(get: (token: string) => Promise<T>) {
      const generation = epoch;
      const token = access;
      if (!token || state.kind !== 'authenticated') throw new ApiError('unauthorized');
      try {
        const data = await get(token);
        if (epoch !== generation) throw new ApiError('cancelled');
        return data;
      } catch (error) {
        if (epoch !== generation) throw new ApiError('cancelled');
        if (error instanceof ApiError && error.code === 'TOKEN_EXPIRED') {
          const renewed = access !== token ? access : await restore(true);
          if (renewed && epoch === generation) {
            const data = await get(renewed);
            if (epoch !== generation) throw new ApiError('cancelled');
            return data;
          }
        } else if (ended(error)) {
          await clear('expired').catch(() => undefined);
          void flushPending().catch(() => undefined);
        }
        throw error;
      }
    },
  };
}
