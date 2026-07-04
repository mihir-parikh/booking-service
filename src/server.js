import 'dotenv/config';
import { createServer } from 'node:http';
import app from './app.js';
import { connect } from './db/index.js';
import { init as initWs } from './services/ws.js';

const PORT = process.env.PORT || 3000;

async function start() {
  await connect();
  const server = createServer(app);
  initWs(server);
  server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}

start().catch((err) => {
  console.error('Failed to start:', err);
  process.exit(1);
});
