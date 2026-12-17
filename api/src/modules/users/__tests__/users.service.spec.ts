import { PrismaService } from '@core/database/prisma.service';
import { UsersService } from '@modules/users/users.service';

describe('UsersService memberships', () => {
  let service: UsersService;
  let prisma: {
    $transaction: jest.Mock;
    user: { findUnique: jest.Mock; updateMany: jest.Mock };
  };
  let txUserUpdate: jest.Mock;
  const teams = new Map([
    ['team-1', { id: 'team-1', namaTim: 'Team 1' }],
    ['team-2', { id: 'team-2', namaTim: 'Team 2' }],
    ['team-3', { id: 'team-3', namaTim: 'Team 3' }],
  ]);
  let membersState: Array<{
    id: string;
    userId: string;
    teamId: string;
    isLeader: boolean;
  }>;

  beforeEach(() => {
    membersState = [
      { id: 'member-1', userId: 'user-1', teamId: 'team-1', isLeader: false },
      { id: 'member-3', userId: 'user-1', teamId: 'team-3', isLeader: false },
    ];

    txUserUpdate = jest.fn(async ({ where }: { where: { id: string } }) => ({
      id: where.id,
      nama: 'User One',
      username: 'user1',
      email: 'user1@example.com',
      phone: '123',
      roles: [],
      members: membersState
        .filter((member) => member.userId === where.id)
        .map((member) => ({
          id: member.id,
          teamId: member.teamId,
          isLeader: member.isLeader,
          team: teams.get(member.teamId),
        })),
    }));

    prisma = {
      $transaction: jest.fn(async (callback) => {
        const tx = {
          user: {
            update: txUserUpdate,
            create: jest.fn(),
          },
          member: {
            findMany: jest.fn(async ({ where }: { where: { userId: string } }) =>
              membersState
                .filter((member) => member.userId === where.userId)
                .map((member) => ({
                  id: member.id,
                  teamId: member.teamId,
                  isLeader: member.isLeader,
                  team: teams.get(member.teamId),
                }))
                .sort((a, b) => a.teamId.localeCompare(b.teamId))
            ),
            create: jest.fn(async ({ data }: { data: (typeof membersState)[number] }) => {
              membersState.push({
                id: data.id,
                userId: data.userId,
                teamId: data.teamId,
                isLeader: data.isLeader,
              });
              return data;
            }),
            update: jest.fn(
              async ({ where, data }: { where: { id: string }; data: { isLeader: boolean } }) => {
                const member = membersState.find((item) => item.id === where.id);
                if (member) {
                  member.isLeader = data.isLeader;
                }
                return data;
              }
            ),
            deleteMany: jest.fn(
              async ({ where }: { where: { userId?: string; id?: { in: string[] } } }) => {
                if (where.userId) {
                  const before = membersState.length;
                  membersState = membersState.filter((member) => member.userId !== where.userId);
                  return { count: before - membersState.length };
                }
                const ids = where.id?.in ?? [];
                const before = membersState.length;
                membersState = membersState.filter((member) => !ids.includes(member.id));
                return { count: before - membersState.length };
              }
            ),
          },
        };
        return callback(tx);
      }),
      user: {
        findUnique: jest.fn(),
        updateMany: jest.fn(),
      },
    };

    service = new UsersService(prisma as unknown as PrismaService);
  });

  it('synchronizes multiple memberships', async () => {
    const result = await service.update('user-1', {
      memberships: [{ teamId: 'team-1', isLeader: true }, { teamId: 'team-2' }],
    } as never);

    expect(prisma.$transaction).toHaveBeenCalled();
    expect(result.members).toHaveLength(2);
    expect(result.members).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          teamId: 'team-1',
          isLeader: true,
          team: { id: 'team-1', namaTim: 'Team 1' },
        }),
        expect.objectContaining({
          teamId: 'team-2',
          isLeader: false,
          team: { id: 'team-2', namaTim: 'Team 2' },
        }),
      ])
    );
    expect(result.teamId).toBe('team-1');
    expect(membersState.find((member) => member.teamId === 'team-3')).toBeUndefined();
  });

  it('removes memberships when empty array provided', async () => {
    const result = await service.update('user-1', {
      memberships: [],
    } as never);

    expect(result.members).toEqual([]);
    expect(result.teamId).toBeUndefined();
    expect(membersState).toHaveLength(0);
  });

  it('revokes all sessions by incrementing tokenVersion', async () => {
    prisma.user.updateMany.mockResolvedValue({ count: 1 });

    await expect(service.revokeSessions('user-1')).resolves.toEqual({ revoked: true });
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { tokenVersion: { increment: 1 } },
    });
  });

  it('increments tokenVersion when an administrator changes roles', async () => {
    await service.update('user-1', { roles: ['admin'] } as never);

    expect(txUserUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ tokenVersion: { increment: 1 } }),
      })
    );
  });
});
