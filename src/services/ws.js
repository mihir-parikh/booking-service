import { WebSocketServer, WebSocket } from 'ws';

let wss;

export function init(httpServer) {
  wss = new WebSocketServer({ server: httpServer });
  wss.on('connection', (ws) => {
    ws.send(JSON.stringify({ type: 'connected' }));
    ws.on('error', console.error);
  });
}

export function broadcast(type, data) {
  if (!wss) return;
  const msg = JSON.stringify({ type, data });
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) client.send(msg);
  });
}
