import express from 'express';
import { createAuth } from './auth.js';
import { createEvents } from './events.js';
import { createGame } from './game.js';
import { HttpError } from './http-error.js';

export function createApp({ db, frontendOrigin }) {
  const app = express();
  const api = express.Router();
  const auth = createAuth(db);
  const game = createGame(db);
  const events = createEvents(game, auth);

  app.disable('x-powered-by');
  app.disable('etag');
  if (frontendOrigin) {
    api.use((req, res, next) => {
      res.vary('Origin');
      if (req.get('Origin') === frontendOrigin) {
        res.set({
          'Access-Control-Allow-Origin': frontendOrigin,
          'Access-Control-Allow-Headers': 'Authorization, Content-Type',
          'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        });
        if (req.method === 'OPTIONS') {
          return res.sendStatus(204);
        }
      }
      next();
    });
  }
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  api.use(express.json({ limit: '16kb' }));

  api.get('/health', (_req, res) => res.json({ status: 'ok' }));
  api.post('/auth/register', async (req, res) => {
    res.status(201).json({ user: await auth.register(req.body) });
  });
  api.post('/auth/login', async (req, res) => {
    res.json(await auth.login(req.body));
  });

  api.post('/auth/logout', auth.requireSession, (req, res) => {
    auth.logout(req.session.tokenHash);
    events.publish([req.session.user.id]);
    res.sendStatus(204);
  });
  api.get('/auth/me', auth.requireSession, (req, res) => res.json({ user: req.session.user }));

  api.get('/lobby', auth.requireSession, (req, res) => {
    res.json(game.getLobby(req.session.user.id));
  });
  api.post('/lobby/queue', auth.requireSession, (req, res) => {
    const userId = req.session.user.id;
    events.publish(game.joinQueue(userId));
    res.json(game.getLobby(userId));
  });
  api.delete('/lobby/queue', auth.requireSession, (req, res) => {
    const userId = req.session.user.id;
    game.cancelQueue(userId);
    events.publish([userId]);
    res.json(game.getLobby(userId));
  });

  api.get('/matches/:matchId', auth.requireSession, (req, res) => {
    res.json(game.getMatch(req.params.matchId, req.session.user.id));
  });
  api.put('/matches/:matchId/deck', auth.requireSession, (req, res) => {
    const { matchId } = req.params;
    const userId = req.session.user.id;
    events.publish(game.submitDeck(matchId, userId, req.body?.cardIds));
    res.json(game.getMatch(matchId, userId));
  });
  api.post('/matches/:matchId/leave', auth.requireSession, (req, res) => {
    const { matchId } = req.params;
    const userId = req.session.user.id;
    events.publish(game.leaveMatch(matchId, userId));
    res.json(game.getMatch(matchId, userId));
  });
  api.get('/events', auth.requireSession, events.subscribe);

  app.use('/api', api);
  app.use((_req, _res, next) => next(new HttpError(404, 'not_found', 'Endpoint not found.')));
  app.use((error, _req, res, next) => {
    if (res.headersSent) {
      return next(error);
    }
    if (error instanceof HttpError) {
      if (error.status === 401) {
        res.set('WWW-Authenticate', 'Bearer');
      }
      return res.status(error.status).json({ error: { code: error.code, message: error.message } });
    }
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ error: { code: 'invalid_json', message: 'Invalid JSON body.' } });
    }
    if (error.status >= 400 && error.status < 500) {
      return res.status(error.status).json({ error: { code: 'invalid_request', message: 'Invalid request.' } });
    }
    console.error(error);
    res.status(500).json({ error: { code: 'internal_error', message: 'Internal server error.' } });
  });

  return app;
}
