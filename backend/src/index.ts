import http from 'http';
import express from 'express';
import { configureApp } from './createApp.js';
import { env } from './config/env.js';
import { prisma, isUsingLocalStore } from './lib/prisma.js';
import { initSocketServer } from './sockets/index.js';
import { expireStaleWaitRequests } from './services/waitRequestService.js';
import { pruneOldGpsHistory } from './services/tripService.js';
import { stopAllSimulations, startDemoSimulatedFleet } from './services/simulatorService.js';
import { ensureAllRoutePolylines } from './services/routing/index.js';

const app = express();
configureApp(app);
const server = http.createServer(app);
initSocketServer(server);

const isVercel = Boolean(process.env.VERCEL);

if (isVercel) {
  // On Vercel serverless / Fluid Compute, avoid leaking background setInterval loops.
  // Stale wait requests are swept on-demand inside API handlers.
  void ensureAllRoutePolylines().catch((err) =>
    console.warn('Could not precompute road polylines:', err),
  );
} else {
  // Periodically expire stale 60s wait requests every 10s
  const expiryTimer = setInterval(() => {
    void expireStaleWaitRequests().catch((err) =>
      console.error('Wait request expiry sweep failed:', err),
    );
  }, 10_000);

  // Periodically enforce GPS history retention (every 6 hours)
  const retentionTimer = setInterval(() => {
    void pruneOldGpsHistory()
      .then((count) => {
        if (count > 0) console.log(`Pruned ${count} expired GPS history records.`);
      })
      .catch((err) => console.error('GPS retention cleanup failed:', err));
  }, 6 * 60 * 60 * 1000);

  server.listen(env.PORT, () => {
    console.log(`CampusRide API & Socket.IO server running on http://localhost:${env.PORT}`);
    if (isUsingLocalStore) {
      console.log('*** TEMPORARY NO-DATABASE MODE (in-memory store with auto-seeded demo data). Data resets on restart. ***');
      console.log('*** To reconnect PostgreSQL later: set USE_LOCAL_STORE=false and configure DATABASE_URL in backend/.env. ***');
      if (env.ALLOW_SIMULATION_MODE) {
        void startDemoSimulatedFleet().catch((err) =>
          console.warn('Demo simulated fleet startup failed:', err),
        );
      }
    } else {
      void ensureAllRoutePolylines().catch((err) =>
        console.warn('Could not precompute road polylines:', err),
      );
    }
    console.log(`Routing provider: ${env.ROUTING_PROVIDER} | Simulation mode: ${env.ALLOW_SIMULATION_MODE ? 'enabled' : 'disabled'}`);
  });

  const shutdown = async () => {
    clearInterval(expiryTimer);
    clearInterval(retentionTimer);
    stopAllSimulations();
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

// Export the http.Server so Vercel serves both Express REST routes and Socket.IO WebSockets
export default server;
