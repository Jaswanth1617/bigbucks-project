import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { asyncHandler } from '../lib/errors.js';
import { authenticate, type AuthenticatedRequest } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.patch(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      email: z.string().email().nullable().optional(),
      phone: z.string().max(25).nullable().optional(),
    });
    const body = schema.parse(req.body);

    const updated = await prisma.user.update({
      where: { id: req.user!.userId },
      data: {
        ...(body.email !== undefined ? { email: body.email } : {}),
        ...(body.phone !== undefined ? { phone: body.phone } : {}),
      },
      select: {
        id: true,
        role: true,
        displayName: true,
        email: true,
        phone: true,
      },
    });
    res.json({ user: updated });
  }),
);

router.get(
  '/notifications',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const notifications = await prisma.notification.findMany({
      where: { userId: req.user!.userId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    const unreadCount = notifications.filter((n) => !n.isRead).length;
    res.json({ notifications, unreadCount });
  }),
);

router.patch(
  '/notifications/:id/read',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await prisma.notification.updateMany({
      where: { id: String(req.params.id), userId: req.user!.userId },
      data: { isRead: true },
    });
    res.json({ ok: true });
  }),
);

router.post(
  '/notifications/read-all',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await prisma.notification.updateMany({
      where: { userId: req.user!.userId, isRead: false },
      data: { isRead: true },
    });
    res.json({ ok: true });
  }),
);

export default router;
