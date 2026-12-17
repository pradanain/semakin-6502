import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { getHolidaySet, isHolidayLocal } from '@shared/calendar/holidays';

import { NotificationsService } from './notifications.service';
import { MonitoringService } from '../monitoring/monitoring.service';

@Injectable()
export class ReminderService {
  constructor(
    private monitoring: MonitoringService,
    private notifications: NotificationsService
  ) {}

  // Run daily reminder at 15:30 WITA (Asia/Makassar)
  @Cron('30 15 * * *', { timeZone: 'Asia/Makassar' })
  async handleCron() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const isWeekend = today.getDay() === 0 || today.getDay() === 6;
    const holidaySet = getHolidaySet();
    if (isWeekend || isHolidayLocal(today, holidaySet)) return;

    const res = await this.monitoring.laporanTerlambat();
    const users = [...res.day1, ...res.day3, ...res.day7];
    await Promise.all(
      users.map((u) =>
        this.notifications.create(u.userId, 'Anda belum mengirim laporan harian', '/laporan-harian')
      )
    );
  }
}
