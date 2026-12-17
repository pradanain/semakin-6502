import { TeamsController } from '@modules/teams/teams.controller';
import { TeamsService } from '@modules/teams/teams.service';
import { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ROLES } from '@shared/constants/roles.constants';
import { JwtAuthGuard } from '@shared/guards/jwt-auth.guard';
import { RolesGuard } from '@shared/guards/roles.guard';
import request from 'supertest';

describe('TeamsController (integration)', () => {
  let app: INestApplication;
  const service = {
    findAll: jest.fn(),
    addMember: jest.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [TeamsController],
      providers: [{ provide: TeamsService, useValue: service }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          const req = context.switchToHttp().getRequest();
          req.user = { userId: 'u1', roles: [ROLES.ADMIN] };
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

  it('GET /teams returns all teams for admin', async () => {
    service.findAll.mockResolvedValue([{ id: 't1' }]);
    await request(app.getHttpServer())
      .get('/teams')
      .expect(200)
      .expect([{ id: 't1' }]);
  });

  it('POST /teams/:id/members adds a member', async () => {
    service.addMember.mockResolvedValue({ id: 'm1' });
    await request(app.getHttpServer())
      .post('/teams/1/members')
      .send({ user_id: 'u2', isLeader: false })
      .expect(201)
      .expect({ id: 'm1' });
  });
});
