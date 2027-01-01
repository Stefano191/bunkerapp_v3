import { Platform } from 'react-native';
import { io } from 'socket.io-client';

import { env } from '@/config/env';

/** The part of a Socket.IO client the chat uses, so tests can provide their own. */
export type ChatSocket = {
  readonly connected: boolean;
  /** False after the server refused the connection: no automatic retry follows. */
  readonly active: boolean;
  connect(): unknown;
  disconnect(): unknown;
  on(event: string, listener: (...args: any[]) => void): unknown;
  off(event: string, listener: (...args: any[]) => void): unknown;
  timeout(ms: number): {
    emit(event: string, data: unknown, ack: (error: Error | null, reply?: unknown) => void): unknown;
  };
};

export function createChatSocket(token: string): ChatSocket {
  // The server refuses other origins, so the development server forwards polling
  // requests (see metro.config.js). Devices and the deployed site connect directly.
  const devWeb = Platform.OS === 'web' && __DEV__;
  return io(devWeb ? window.location.origin : env.apiUrl, {
    path: '/websocket_service/chat',
    autoConnect: false,
    // A new sign-in must not reuse a connection made with an older token.
    forceNew: true,
    // Bare token, as the rest of the API expects it.
    extraHeaders: { authorization: token },
    ...(devWeb && { transports: ['polling'], upgrade: false }),
  }) as unknown as ChatSocket;
}
