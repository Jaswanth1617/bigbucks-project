import type { Server as HttpServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { z } from 'zod';
import { corsOrigins } from '../config/env.js';
import { authenticateSocket, type AuthenticatedSocket } from '../middleware/auth.js';
import { prisma } from '../lib/prisma.js';
import { recordGpsUpdate, registerTripBroadcaster } from '../services/tripService.js';
import { registerWaitBroadcaster } from '../services/waitRequestService.js';

const gpsPayloadSchema = z.object({
  tripId: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  speedMps: z.number().min(0).max(60).nullable().optional(),
  heading: z.number().min(0).max(360).nullable().optional(),
  accuracyMeters: z.number().min(0).max(5000).nullable().optional(),
  source: z.enum(['GPS', 'SIMULATED']).default('GPS'),
});

export function initSocketServer(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: corsOrigins,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  io.use((socket, next) => {
    void authenticateSocket(socket as AuthenticatedSocket, next);
  });

  // Register broadcasters used by services
  registerTripBroadcaster({
    emitBusLocation(payload, routeId, busId) {
      io.to(`route:${routeId}`).emit('bus:location', payload);
      io.to(`bus:${busId}`).emit('bus:location', payload);
      io.to('role:ADMIN').emit('bus:location', payload);
      io.to('transit:all').emit('bus:location', payload);
    },
    emitTripStatus(payload, routeId, busId) {
      io.to(`route:${routeId}`).emit('trip:status', payload);
      io.to(`bus:${busId}`).emit('trip:status', payload);
      io.to('role:ADMIN').emit('trip:status', payload);
      io.to('transit:all').emit('trip:status', payload);
    },
    emitStopArrivalsUpdated(stopId, routeId, payload) {
      io.to(`stop:${stopId}`).emit('arrivals:updated', payload);
      io.to(`route:${routeId}`).emit('stop:arrivals', { stopId, ...(payload as object) });
    },
  });

  registerWaitBroadcaster({
    emitWaitRequestToDriver(driverUserId, payload) {
      io.to(`user:${driverUserId}`).emit('wait:request', payload);
    },
    emitWaitRequestUpdateToStudent(studentUserId, payload) {
      io.to(`user:${studentUserId}`).emit('wait:update', payload);
    },
    emitWaitRequestToAdmins(payload) {
      io.to('role:ADMIN').emit('wait:admin', payload);
    },
  });

  io.on('connection', (rawSocket) => {
    const socket = rawSocket as AuthenticatedSocket;
    const user = socket.data.user;
    if (!user) {
      socket.disconnect(true);
      return;
    }

    // Join private user and role channels
    void socket.join(`user:${user.userId}`);
    void socket.join(`role:${user.role}`);

    if (user.role === 'STUDENT' || user.role === 'TEACHER' || user.role === 'ADMIN') {
      void socket.join('transit:all');
    }

    // Stop subscription (students/teachers/admins)
    socket.on('subscribe:stop', (stopId: unknown) => {
      if (typeof stopId !== 'string' || !stopId.trim()) return;
      if (!['STUDENT', 'TEACHER', 'ADMIN'].includes(user.role)) return;
      // Leave previous stop rooms so client only receives relevant stop updates
      for (const room of socket.rooms) {
        if (room.startsWith('stop:')) void socket.leave(room);
      }
      void socket.join(`stop:${stopId}`);
    });

    socket.on('unsubscribe:stop', (stopId: unknown) => {
      if (typeof stopId === 'string') void socket.leave(`stop:${stopId}`);
    });

    socket.on('subscribe:route', (routeId: unknown) => {
      if (typeof routeId !== 'string' || !routeId.trim()) return;
      void socket.join(`route:${routeId}`);
    });

    socket.on('unsubscribe:route', (routeId: unknown) => {
      if (typeof routeId === 'string') void socket.leave(`route:${routeId}`);
    });

    // Driver-only authenticated GPS ingestion
    socket.on('driver:location', async (rawPayload: unknown, ack?: (res: unknown) => void) => {
      if (user.role !== 'DRIVER' || !user.driverId) {
        ack?.({ ok: false, error: 'Only assigned drivers can publish bus GPS locations.' });
        return;
      }

      const parsed = gpsPayloadSchema.safeParse(rawPayload);
      if (!parsed.success) {
        ack?.({ ok: false, error: 'Invalid GPS payload.' });
        return;
      }

      try {
        const trip = await prisma.trip.findUnique({
          where: { id: parsed.data.tripId },
          select: { id: true, busId: true, driverId: true, status: true },
        });
        if (!trip || trip.driverId !== user.driverId) {
          ack?.({ ok: false, error: 'Forbidden: trip is not assigned to your driver account.' });
          return;
        }
        if (trip.status !== 'ACTIVE') {
          ack?.({ ok: false, error: `Trip is ${trip.status}; GPS ignored.` });
          return;
        }

        const result = await recordGpsUpdate({
          tripId: trip.id,
          busId: trip.busId,
          lat: parsed.data.lat,
          lng: parsed.data.lng,
          speedMps: parsed.data.speedMps ?? null,
          heading: parsed.data.heading ?? null,
          accuracyMeters: parsed.data.accuracyMeters ?? null,
          source: parsed.data.source,
        });
        ack?.({ ok: true, data: result });
      } catch (err) {
        ack?.({ ok: false, error: err instanceof Error ? err.message : 'Failed to store GPS update.' });
      }
    });
  });

  return io;
}
