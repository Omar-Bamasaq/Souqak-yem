import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { io } from 'socket.io-client';
import { api } from '../../api/api';
import type { createSession } from '../../auth/session';

export const supportMessagesKey = (userId: string) => ['private', 'native', userId, 'support', 'messages'] as const;

export function useConversationSocket(userId: string | null, session: ReturnType<typeof createSession>, online: boolean | null) {
  const client = useQueryClient();
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!userId || online === false || !api.origin) return;
    const socket = io(api.origin, {
      autoConnect: false, reconnection: false, transports: ['websocket'], withCredentials: false,
      extraHeaders: { Origin: 'https://souqak-yem.com', 'X-Souqak-Native-Socket': '1' },
    });
    let live = true;
    let active = AppState.currentState === 'active';
    let retry: ReturnType<typeof setTimeout> | undefined;
    let retryIn = 1000;
    let authorizing = false;
    const refresh = () => void client.invalidateQueries({ queryKey: ['private', 'native', userId, 'conversations'] });
    const refreshSupport = () => void client.invalidateQueries({ queryKey: supportMessagesKey(userId), exact: true });
    function schedule() {
      if (!live || !active || retry) return;
      retry = setTimeout(() => { retry = undefined; void connect(); }, retryIn);
      retryIn = Math.min(retryIn * 2, 30_000);
    }
    async function connect() {
      if (!live || !active || authorizing || socket.connected || socket.active) return;
      authorizing = true;
      try {
        const token = await session.read(async (access) => {
          await api.nativeMe(access);
          return access;
        });
        if (!live || !active) return;
        socket.auth = { appType: 'native', token };
        socket.connect();
      } catch {
        schedule();
      } finally {
        authorizing = false;
      }
    }
    socket.on('connect', () => {
      setConnected(true);
      retryIn = 1000;
      refresh();
      refreshSupport();
    });
    socket.on('disconnect', () => { setConnected(false); schedule(); });
    socket.on('connect_error', () => {
      socket.disconnect();
      schedule();
    });
    socket.on('conversation:new_message', refresh);
    socket.on('conversation:read', refresh);
    socket.on('conversation:favorite_notice', refresh);
    socket.on('support:my_new_message', refreshSupport);
    socket.on('support:admin_message', refreshSupport);
    socket.on('notification:new', () => void client.invalidateQueries({ queryKey: ['private', 'native', userId, 'notifications'] }));
    const subscription = AppState.addEventListener('change', (status) => {
      active = status === 'active';
      if (active) void connect();
      else {
        clearTimeout(retry);
        retry = undefined;
        socket.disconnect();
        setConnected(false);
      }
    });
    void connect();
    return () => {
      live = false;
      clearTimeout(retry);
      subscription.remove();
      socket.removeAllListeners();
      socket.disconnect();
      socket.auth = {};
      setConnected(false);
    };
  }, [client, online, session, userId]);
  return connected;
}
