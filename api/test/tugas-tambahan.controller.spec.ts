import { PrismaService } from '@core/database/prisma.service';
import { TambahanController } from '@modules/laporan/tugas-tambahan.controller';
import { TambahanService } from '@modules/laporan/tugas-tambahan.service';
import { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ROLES } from '@shared/constants/roles.constants';
import { JwtAuthGuard } from '@shared/guards/jwt-auth.guard';
import { RolesGuard } from '@shared/guards/roles.guard';
import request from 'supertest';

describe('TambahanController (ketua access)', () => {
  let app: INestApplication;
  const service = { getAll: jest.fn(), getAllPage: jest.fn() };
  const prisma = { member: { findFirst: jest.fn() } };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [TambahanController],
      providers: [
        { provide: TambahanService, useValue: service },
        { provide: PrismaService, useValue: prisma },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          const req = context.switchToHttp().getRequest();
          req.user = { userId: 'u1', roles: [ROLES.KETUA] };
          return true;
        },
      })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('ketua can access /tugas-tambahan/all for own team', async () => {
    prisma.member.findFirst.mockResolvedValue({ id: 'm1' });
    service.getAll.mockResolvedValue([{ id: 't1' }]);

    await request(app.getHttpServer())
      .get('/tugas-tambahan/all?teamId=team1')
      .expect(200)
      .expect([{ id: 't1' }]);

    expect(service.getAll).toHaveBeenCalledWith({ teamId: 'team1' });
  });

  it("ketua receives 403 for other team's data", async () => {
    prisma.member.findFirst.mockResolvedValue(null);

    await request(app.getHttpServer()).get('/tugas-tambahan/all?teamId=team2').expect(403);

    expect(service.getAll).not.toHaveBeenCalled();
  });

  it('supports opt-in pagination without changing the legacy array contract', async () => {
    prisma.member.findFirst.mockResolvedValue({ id: 'm1' });
    service.getAllPage.mockResolvedValue({
      data: [{ id: 't1' }],
      meta: { page: 1, limit: 50, total: 1, totalPages: 1 },
    });

    await request(app.getHttpServer())
      .get('/tugas-tambahan/all?teamId=team1&page=1&limit=50')
      .expect(200);

    expect(service.getAllPage).toHaveBeenCalledWith({ teamId: 'team1' }, 1, 50);
    expect(service.getAll).not.toHaveBeenCalled();
  });
});
