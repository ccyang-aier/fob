import type { FobSocketTickets } from '../../../platform/identity/socket-tickets';
import type { KnowledgeBaseEventsChannel } from './channel';

const eventPath = /^\/api\/knowledge\/([a-zA-Z0-9-]+)\/events\/?$/;

/** One HTTP listener with an optional socket for metadata notifications. */
export function createKnowledgeHttpListener(options: {
  port?: number;
  hostname?: string;
  events?: KnowledgeBaseEventsChannel;
  socketTickets?: FobSocketTickets;
  http?: (request: Request, clientAddress: string) => Response | Promise<Response>;
}) {
  const server = Bun.serve<unknown>({
    port: options.port ?? 0,
    hostname: options.hostname ?? '127.0.0.1',
    idleTimeout: 255,
    async fetch(request, listener) {
      if (request.headers.get('upgrade')?.toLowerCase() === 'websocket') {
        const match = eventPath.exec(new URL(request.url).pathname);
        if (!match || !options.events) return new Response('Not found.', { status: 404 });
        const authorized = options.socketTickets ? options.socketTickets.consume(request) : request;
        if (!authorized) return new Response('Unauthorized.', { status: 401 });
        return options.events.handleUpgrade(authorized, match[1]!, listener);
      }
      return options.http?.(request, listener.requestIP(request)?.address ?? '127.0.0.1') ?? new Response('Not found.', { status: 404 });
    },
    websocket: {
      open: socket => options.events?.open(socket),
      message: (socket, message) => options.events?.message(socket, String(message)),
      close: socket => options.events?.close(socket),
    },
  });
  return { port: server.port as number, close: () => server.stop(true) };
}
