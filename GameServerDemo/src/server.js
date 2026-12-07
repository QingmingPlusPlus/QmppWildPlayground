import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { openDatabase } from './database.js';

const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? '3001');
const filename = process.env.DB_PATH ?? fileURLToPath(new URL('../data/ptcg.sqlite', import.meta.url));
const db = openDatabase(filename);
const app = createApp({ db, frontendOrigin: process.env.FRONTEND_ORIGIN });

const server = app.listen(port, host);
server.on('listening', () => {
  const address = server.address();
  const displayHost = address.family === 'IPv6' ? `[${address.address}]` : address.address;
  console.log(`PTCG server listening on http://${displayHost}:${address.port}`);
});
