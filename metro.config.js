const http = require('node:http');
const https = require('node:https');

const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

/**
 * Development only. The login service accepts browser requests from bunkerapp.nl
 * alone, images send no CORS headers (so the map cannot use them as textures), and
 * neither does the chat's socket. The dev server forwards just those paths. Data
 * requests go to the API directly.
 */
const target = new URL(process.env.EXPO_PUBLIC_API_URL || 'https://bunkerapp.nl');
const CHAT = '/websocket_service/chat/';
const PROXIED = {
  POST: ['/authentication_service/api/', CHAT],
  GET: [
    '/assets/img/flags/',
    '/location_service/api/images/',
    '/location_service/api/tekeningen/',
    CHAT,
  ],
};
// A local stand-in for the chat, so testing never writes to the live one.
const chatTarget = process.env.CHAT_PROXY_URL ? new URL(process.env.CHAT_PROXY_URL) : target;

config.server.enhanceMiddleware = (middleware) => (request, response, next) => {
  const allowed = PROXIED[request.method] ?? [];
  if (!allowed.some((prefix) => request.url.startsWith(prefix)) || request.url.includes('..')) {
    return middleware(request, response, next);
  }
  const chat = request.url.startsWith(CHAT);
  const destination = chat ? chatTarget : target;
  const headers = {};
  // Only the chat needs the session token; other proxied requests carry none.
  for (const name of ['content-type', 'content-length', ...(chat ? ['authorization'] : [])]) {
    if (request.headers[name]) headers[name] = request.headers[name];
  }
  const upstream = (destination.protocol === 'http:' ? http : https).request(
    new URL(request.url, destination),
    { method: request.method, headers },
    (reply) => {
      response.writeHead(reply.statusCode, {
        'content-type': reply.headers['content-type'] ?? 'application/octet-stream',
      });
      reply.pipe(response);
    },
  );
  upstream.on('error', () => {
    if (!response.headersSent) response.writeHead(502);
    response.end();
  });
  // Long polling waits; a closed page must not leave the request open upstream.
  response.on('close', () => upstream.destroy());
  request.pipe(upstream);
};

module.exports = config;
