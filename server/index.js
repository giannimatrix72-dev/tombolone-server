import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { Server } from 'socket.io';
import { ENV } from './config.js';
import { buildRouter } from './http.js';
import { attachRooms } from './rooms.js';

const app = express();
app.disable('x-powered-by');
const server = http.createServer(app);
const io = new Server(server, { pingInterval: 10000, pingTimeout: 8000 });
const manager = attachRooms(io);

app.use('/api', buildRouter({
  onUserChanged: (u) => { manager.userChanged(u); io.to('user:' + u.id).emit('user:update', { user: u }); },
  isOnline: (id) => manager.isOnline(id),
  notify: (id, ev, data) => manager.notify(id, ev, data),
}));
// "no-cache": il telefono controlla sempre se c'è una versione nuova (così gli aggiornamenti si vedono subito)
app.use(express.static(path.join(ENV.root, 'public'), { extensions: ['html'], setHeaders: (res, file) => {
  if (/\.(html|js|css|webmanifest)$/.test(file)) res.setHeader('Cache-Control', 'no-cache');
} }));
app.get(/^\/(?!api|socket\.io).*/, (_req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(ENV.root, 'public', 'index.html')));

server.listen(ENV.port, () => console.log(`TOMBOLA in ascolto su http://localhost:${ENV.port}`));
export { app, server, io, manager };
