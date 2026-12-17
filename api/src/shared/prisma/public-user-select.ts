import { Prisma } from '@prisma/client';

/**
 * User fields that are safe to expose through relational API responses.
 * Keep credentials out of every `include` by selecting an explicit allowlist.
 */
export const PUBLIC_USER_SELECT = {
  id: true,
  nama: true,
  username: true,
  email: true,
  phone: true,
} as const satisfies Prisma.UserSelect;

export const PUBLIC_USER_WITH_ROLES_SELECT = {
  ...PUBLIC_USER_SELECT,
  roles: {
    select: {
      role: {
        select: { name: true },
      },
    },
  },
} as const satisfies Prisma.UserSelect;
