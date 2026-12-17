import { Module } from '@nestjs/common';

import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { ReminderService } from './reminder.service';
import { WhatsappService } from './whatsapp.service';
import { MonitoringModule } from '../monitoring/monitoring.module';

@Module({
  imports: [MonitoringModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, ReminderService, WhatsappService],
  exports: [NotificationsService, WhatsappService],
})
export class NotificationsModule {}
