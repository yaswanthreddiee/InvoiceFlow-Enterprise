import { getPrisma } from '../../db/prisma.js';

export const notificationService = {
  async emitToRoleCodes(
    roleCodes: string[],
    payload: {
      eventType: string;
      title: string;
      message: string;
      linkTo?: string;
    }
  ): Promise<void> {
    const prisma = await getPrisma();
    const users = await prisma.user.findMany({
      where: { status: 'ACTIVE', deletedAt: null, role: { code: { in: roleCodes } } },
      select: { id: true },
    });
    if (users.length === 0) return;

    await prisma.notification.createMany({
      data: users.map((u) => ({
        userId: u.id,
        eventType: payload.eventType,
        channel: 'IN_APP',
        title: payload.title,
        message: payload.message,
        linkTo: payload.linkTo ?? null,
        deliveryStatus: 'SENT',
      })),
    });
  },

  async emitToUser(
    userId: string,
    payload: { eventType: string; title: string; message: string; linkTo?: string }
  ): Promise<void> {
    const prisma = await getPrisma();
    await prisma.notification.create({
      data: {
        userId,
        eventType: payload.eventType,
        channel: 'IN_APP',
        title: payload.title,
        message: payload.message,
        linkTo: payload.linkTo ?? null,
        deliveryStatus: 'SENT',
      },
    });
  },

  async listForUser(userId: string) {
    const prisma = await getPrisma();
    const rows = await prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map((n) => ({
      id: n.id,
      eventType: n.eventType,
      title: n.title,
      message: n.message,
      channel: n.channel,
      isRead: Boolean(n.readAt),
      createdAt: n.createdAt.toISOString(),
      linkTo: n.linkTo ?? undefined,
    }));
  },

  async markRead(id: string, userId: string): Promise<void> {
    const prisma = await getPrisma();
    await prisma.notification.updateMany({
      where: { id, userId },
      data: { readAt: new Date() },
    });
  },

  async markAllRead(userId: string): Promise<void> {
    const prisma = await getPrisma();
    await prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
  },
};
