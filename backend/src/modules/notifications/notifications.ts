import { Controller, Get, Global, HttpCode, Injectable, Logger, Module, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InjectRepository, TypeOrmModule } from '@nestjs/typeorm';
import { Column, CreateDateColumn, Entity, In, Index, IsNull, LessThan, PrimaryGeneratedColumn, Repository } from 'typeorm';
import { CurrentUser, type JwtUser } from '../../common/decorators/current-user.decorator';
import { MailService } from '../../common/shared/mail.service';
import { SettingsService } from '../settings/settings.service';
import { User } from '../users/entities/user.entity';

/** Thông báo trong ứng dụng (chuông trên thanh trên cùng) */
@Entity('notifications')
@Index(['userId', 'readAt'])
export class Notification {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  userId!: string;

  /** Nhóm thông báo, ví dụ APPROVAL_PENDING, APPROVAL_RESULT */
  @Column({ length: 50 })
  type!: string;

  @Column({ length: 255 })
  title!: string;

  @Column({ type: 'text', nullable: true })
  body?: string | null;

  /** Đường dẫn trong ứng dụng khi bấm vào, ví dụ /requests/<id> */
  @Column({ type: 'varchar', length: 255, nullable: true })
  link?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  readAt?: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}

export interface NotifyInput {
  type: string;
  title: string;
  body?: string;
  link?: string;
  /** Gửi kèm email (nếu đã cấu hình gửi mail) */
  email?: boolean;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(Notification) private readonly repo: Repository<Notification>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly mail: MailService,
    private readonly settings: SettingsService,
  ) {}

  /** Gửi thông báo cho nhiều người; lỗi gửi email không làm hỏng thao tác chính */
  async notify(userIds: (string | null | undefined)[], n: NotifyInput) {
    const ids = [...new Set(userIds.filter((x): x is string => !!x))];
    if (!ids.length) return;
    await this.repo.save(ids.map((userId) => this.repo.create({ userId, type: n.type, title: n.title, body: n.body ?? null, link: n.link ?? null })));
    if (!n.email) return;
    try {
      const recipients = await this.users.find({ where: { id: In(ids), isActive: true }, select: { id: true, email: true } });
      const url = n.link ? `${this.settings.appUrl()}${n.link}` : this.settings.appUrl();
      const color = this.settings.get('branding').primaryColor;
      for (const u of recipients) {
        await this.mail.send({
          to: u.email,
          subject: n.title,
          html: `<p>${esc(n.title)}</p>${n.body ? `<p style="color:#52525b">${esc(n.body)}</p>` : ''}
<p><a href="${url}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:${color};color:#fff;text-decoration:none">Mở trong hệ thống</a></p>`,
        });
      }
    } catch (e) {
      this.logger.warn(`Không gửi được email thông báo: ${(e as Error).message}`);
    }
  }

  async list(userId: string, unreadOnly: boolean, limit: number) {
    const where = unreadOnly ? { userId, readAt: IsNull() } : { userId };
    const [items, unread] = await Promise.all([
      this.repo.find({ where, order: { createdAt: 'DESC' }, take: Math.min(Math.max(limit, 1), 100) }),
      this.repo.count({ where: { userId, readAt: IsNull() } }),
    ]);
    return { items, unread };
  }

  unreadCount(userId: string) {
    return this.repo.count({ where: { userId, readAt: IsNull() } }).then((unread) => ({ unread }));
  }

  async markRead(userId: string, id: string) {
    await this.repo.update({ id, userId, readAt: IsNull() }, { readAt: new Date() });
    return this.unreadCount(userId);
  }

  /** Đánh dấu đã đọc mọi thông báo trỏ tới một trang (ví dụ khi mở đơn) */
  async markLinkRead(userId: string, link: string) {
    await this.repo.update({ userId, link, readAt: IsNull() }, { readAt: new Date() });
  }

  async markAllRead(userId: string) {
    await this.repo.update({ userId, readAt: IsNull() }, { readAt: new Date() });
    return { unread: 0 };
  }

  /** Dọn thông báo đã đọc quá 180 ngày */
  cleanup() {
    return this.repo.delete({ readAt: LessThan(new Date(Date.now() - 180 * 86_400_000)) });
  }
}

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: JwtUser, @Query('unread') unread?: string, @Query('limit') limit?: string) {
    return this.service.list(user.sub, unread === '1' || unread === 'true', Number(limit) || 30);
  }

  @Get('unread-count')
  count(@CurrentUser() user: JwtUser) {
    return this.service.unreadCount(user.sub);
  }

  @Patch(':id/read')
  read(@CurrentUser() user: JwtUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.markRead(user.sub, id);
  }

  @Post('read-all')
  @HttpCode(200)
  readAll(@CurrentUser() user: JwtUser) {
    return this.service.markAllRead(user.sub);
  }
}

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([Notification, User])],
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
