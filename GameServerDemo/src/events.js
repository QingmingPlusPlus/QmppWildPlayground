const heartbeatInterval = 15_000;

export function createEvents(game, auth) {
  const subscribers = new Map();

  function subscribe(req, res) {
    const { user, tokenHash } = req.session;
    const connections = subscribers.get(user.id) ?? new Set();
    let lastSnapshot;

    function sendSnapshot(heartbeat = false) {
      if (res.writableEnded || res.destroyed) {
        return;
      }

      try {
        if (!auth.isSessionValid(tokenHash)) {
          res.end();
          return;
        }

        const snapshot = JSON.stringify(game.getSnapshot(user.id));
        if (snapshot !== lastSnapshot) {
          lastSnapshot = snapshot;
          if (!res.write(`event: state\ndata: ${snapshot}\n\n`)) {
            res.end();
          }
        } else if (heartbeat && !res.write(': keep-alive\n\n')) {
          res.end();
        }
      } catch (error) {
        console.error(error);
        res.end();
      }
    }

    res.set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();

    connections.add(sendSnapshot);
    subscribers.set(user.id, connections);
    const heartbeat = setInterval(() => sendSnapshot(true), heartbeatInterval);
    res.on('close', () => {
      clearInterval(heartbeat);
      connections.delete(sendSnapshot);
      if (connections.size === 0) {
        subscribers.delete(user.id);
      }
    });
    sendSnapshot();
  }

  function publish(userIds) {
    for (const userId of userIds) {
      for (const sendSnapshot of subscribers.get(userId) ?? []) {
        sendSnapshot();
      }
    }
  }

  return { subscribe, publish };
}
