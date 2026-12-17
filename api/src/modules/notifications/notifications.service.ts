import { PrismaService } from '@core/database/prisma.service';
import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';

@Injectable()
export class NotificationsService {
  constructor(private prisma: PrismaService) {}

  create(userId: string, text: string, link?: string) {
    return this.prisma.notification.create({
      data: { id: ulid(), userId, text, link },
    });
  }

  createMany(items: Array<{ userId: string; text: string; link?: string }>) {
    if (items.length === 0) return Promise.resolve({ count: 0 });
    return this.prisma.notification.createMany({
      data: items.map((item) => ({ id: ulid(), ...item })),
    });
  }

  findByUser(userId: string) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  markAsRead(id: string, userId: string) {
    return this.prisma.notification.updateMany({
      where: { id, userId },
      data: { isRead: true },
    });
  }

  markAllAsRead(userId: string) {
    return this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
  }

  deleteByLink(link: string) {
    return this.prisma.notification.deleteMany({
      where: { link },
    });
  }
}
