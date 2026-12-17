import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { ulid } from 'ulid';

import userPhonesData from './user-phones.json';
import { ROLES } from '../src/shared/constants/roles.constants';
import { hashPassword } from '../src/shared/security/hash';

const userPhones: Record<string, string> = userPhonesData;

const prisma = new PrismaClient();

type SeedRole = (typeof ROLES)[keyof typeof ROLES];

interface SeedMembership {
  team: string;
  roles: SeedRole[];
  isLeader?: boolean;
}

interface BaseSeedUser {
  nama: string;
  email: string;
  username: string;
  password: string;
  memberships: SeedMembership[];
}

interface SeedUser extends BaseSeedUser {
  phone?: string | null;
}

const baseUsers: BaseSeedUser[] = [
  {
    nama: 'Yuda Agus Irianto',
    email: 'yuda@bps.go.id',
    username: 'yuda',
    password: 'password',
    memberships: [
      {
        team: 'Pimpinan',
        roles: [ROLES.PIMPINAN],
      },
    ],
  },
  {
    nama: 'BPS 6500',
    email: 'bps6500@bps.go.id',
    username: 'bps6500',
    password: 'bps6500',
    memberships: [
      {
        team: 'Pimpinan',
        roles: [ROLES.PIMPINAN],
      },
    ],
  },
  {
    nama: 'Warsidi',
    email: 'warsidi2@bps.go.id',
    username: 'warsidi2',
    password: 'password',
    memberships: [
      {
        team: 'Sosial',
        roles: [ROLES.ANGGOTA],
      },
    ],
  },
  {
    nama: 'Muhamadsyah',
    email: 'muhamadsyah@bps.go.id',
    username: 'muhamadsyah',
    password: 'password',
    memberships: [
      {
        team: 'Neraca',
        roles: [ROLES.ANGGOTA],
      },
    ],
  },
  {
    nama: 'Dwi Prasetyono',
    email: 'dwipras@bps.go.id',
    username: 'dwipras',
    password: 'password',
    memberships: [
      {
        team: 'Produksi',
        roles: [ROLES.KETUA],
      },
    ],
  },
  {
    nama: 'Tiara Kusuma Widianingrum',
    email: 'tiara.kusuma@bps.go.id',
    username: 'tiara.kusuma',
    password: 'password',
    memberships: [
      {
        team: 'Sosial',
        roles: [ROLES.KETUA],
      },
    ],
  },
  {
    nama: 'Idhamsyah',
    email: 'idhamsyah@bps.go.id',
    username: 'idhamsyah',
    password: 'password',
    memberships: [
      {
        team: 'Umum',
        roles: [ROLES.ANGGOTA],
      },
    ],
  },
  {
    nama: 'Mohammad Agusti Rahman',
    email: 'agusti.rahman@bps.go.id',
    username: 'agusti.rahman',
    password: 'password',
    memberships: [
      {
        team: 'Distribusi',
        roles: [ROLES.KETUA],
      },
    ],
  },
  {
    nama: 'Okta Wahyu Nugraha',
    email: 'okta.nugraha@bps.go.id',
    username: 'okta.nugraha',
    password: 'password',
    memberships: [
      {
        team: 'Umum',
        roles: [ROLES.ANGGOTA],
      },
    ],
  },
  {
    nama: 'Rosetina Fini Alsera',
    email: 'finialsera@bps.go.id',
    username: 'finialsera',
    password: 'password',
    memberships: [
      {
        team: 'Umum',
        roles: [ROLES.ANGGOTA],
      },
    ],
  },
  {
    nama: 'Shafa',
    email: 'sha.fa@bps.go.id',
    username: 'sha.fa',
    password: 'password',
    memberships: [
      {
        team: 'Umum',
        roles: [ROLES.ANGGOTA],
      },
      {
        team: 'Humas',
        roles: [ROLES.ANGGOTA],
      },
    ],
  },
  {
    nama: 'Ari Susilowati',
    email: 'arisusilo@bps.go.id',
    username: 'arisusilo',
    password: 'password',
    memberships: [
      {
        team: 'Umum',
        roles: [ROLES.KETUA],
      },
    ],
  },
  {
    nama: 'Rifki Maulana',
    email: 'rifki.maulana@bps.go.id',
    username: 'rifki.maulana',
    password: 'password',
    memberships: [
      {
        team: 'Neraca',
        roles: [ROLES.KETUA],
      },
    ],
  },
  {
    nama: 'Sega Purwa Wika',
    email: 'sega.wika@bps.go.id',
    username: 'sega.wika',
    password: 'password',
    memberships: [
      {
        team: 'Distribusi',
        roles: [ROLES.ANGGOTA],
      },
    ],
  },
  {
    nama: 'Alphin Pratama Husada',
    email: 'alphin.pratama@bps.go.id',
    username: 'alphin.pratama',
    password: 'password',
    memberships: [
      {
        team: 'Produksi',
        roles: [ROLES.ANGGOTA],
      },
    ],
  },
  {
    nama: 'Bambang Luhat',
    email: 'bambang_luhat@bps.go.id',
    username: 'bambang_luhat',
    password: 'password',
    memberships: [
      {
        team: 'Produksi',
        roles: [ROLES.ANGGOTA],
      },
    ],
  },
  {
    nama: 'Chafri Fajar Erwandra',
    email: 'chafri.fajar@bps.go.id',
    username: 'chafri.fajar',
    password: 'password',
    memberships: [
      {
        team: 'IPDS',
        roles: [ROLES.KETUA],
      },
    ],
  },
  {
    nama: 'Andi Nurdiansyah',
    email: 'andi.nurdiansyah@bps.go.id',
    username: 'andi.nurdiansyah',
    password: 'password',
    memberships: [
      {
        team: 'Sosial',
        roles: [ROLES.ANGGOTA],
      },
    ],
  },
  {
    nama: 'Afnita Rahma Auliya Putri',
    email: 'afnita.rahma@bps.go.id',
    username: 'afnita.rahma',
    password: 'password',
    memberships: [
      {
        team: 'IPDS',
        roles: [ROLES.ANGGOTA],
      },
      {
        team: 'Humas',
        roles: [ROLES.ANGGOTA],
      },
    ],
  },
  {
    nama: 'Anissa Nurullya Fernanda',
    email: 'anissa.nurullya@bps.go.id',
    username: 'anissa.nurullya',
    password: 'password',
    memberships: [
      {
        team: 'Neraca',
        roles: [ROLES.ANGGOTA],
      },
      {
        team: 'Humas',
        roles: [ROLES.KETUA, ROLES.ANGGOTA],
        isLeader: true,
      },
    ],
  },
  {
    nama: 'Febri Fatika Sari',
    email: 'febri.fatika@bps.go.id',
    username: 'febri.fatika',
    password: 'password',
    memberships: [
      {
        team: 'Distribusi',
        roles: [ROLES.ANGGOTA],
      },
    ],
  },
  {
    nama: 'Marini Safa Aziza',
    email: 'marinisafa@bps.go.id',
    username: 'marinisafa',
    password: 'password',
    memberships: [
      {
        team: 'Sosial',
        roles: [ROLES.ANGGOTA],
      },
      {
        team: 'Humas',
        roles: [ROLES.ANGGOTA],
      },
    ],
  },
  {
    nama: 'Najwa Fairus Samaya',
    email: 'najwa.fairus@bps.go.id',
    username: 'najwa.fairus',
    password: 'password',
    memberships: [
      {
        team: 'Neraca',
        roles: [ROLES.ANGGOTA],
      },
      {
        team: 'Humas',
        roles: [ROLES.ANGGOTA],
      },
    ],
  },
  {
    nama: 'Fiqah Rochmah Ningtyas Duana Putri',
    email: 'fiqah.putri@bps.go.id',
    username: 'fiqah.putri',
    password: 'password',
    memberships: [
      {
        team: 'Produksi',
        roles: [ROLES.ANGGOTA],
      },
      {
        team: 'Humas',
        roles: [ROLES.ANGGOTA],
      },
    ],
  },
  {
    nama: 'Lia Aulia Hayati',
    email: 'liaauliahayati@bps.go.id',
    username: 'liaauliahayati',
    password: 'password',
    memberships: [
      {
        team: 'Produksi',
        roles: [ROLES.ANGGOTA],
      },
      {
        team: 'Humas',
        roles: [ROLES.ANGGOTA],
      },
    ],
  },
  {
    nama: 'Mardiana',
    email: 'mar.diana@bps.go.id',
    username: 'mar.diana',
    password: 'password',
    memberships: [
      {
        team: 'Distribusi',
        roles: [ROLES.ANGGOTA],
      },
      {
        team: 'Humas',
        roles: [ROLES.ANGGOTA],
      },
    ],
  },
  {
    nama: 'Elly Astutik',
    email: 'elly.astutik@bps.go.id',
    username: 'elly.astutik',
    password: 'password',
    memberships: [
      {
        team: 'Sosial',
        roles: [ROLES.ANGGOTA],
      },
    ],
  },
  {
    nama: 'Ayu Pinta Gabina Siregar',
    email: 'ayu.pinta@bps.go.id',
    username: 'ayu.pinta',
    password: 'password',
    memberships: [
      {
        team: 'Umum',
        roles: [ROLES.ANGGOTA],
      },
    ],
  },
  {
    nama: 'Novanni Indi Pradana',
    email: 'novanniindipradana@bps.go.id',
    username: 'novanniindipradana',
    password: 'password',
    memberships: [
      {
        team: 'IPDS',
        roles: [ROLES.ANGGOTA],
      },
      {
        team: 'Humas',
        roles: [ROLES.ANGGOTA],
      },
    ],
  },
];

const seedUsers = buildSeedUsers(baseUsers, userPhones);

function buildSeedUsers(users: BaseSeedUser[], phoneBook: Record<string, string>): SeedUser[] {
  return users.map((user) => ({
    ...user,
    phone: phoneBook[user.nama] ?? null,
  }));
}

function isLeaderRole(roles: SeedRole[]): boolean {
  return roles.some((role) => role === ROLES.KETUA || role === ROLES.PIMPINAN);
}

async function syncUserRoles(userId: string, roles: SeedRole[], roleIdMap: Map<string, string>) {
  await prisma.userRole.deleteMany({ where: { userId } });

  const data = roles
    .map((role) => roleIdMap.get(role))
    .filter((roleId): roleId is string => Boolean(roleId))
    .map((roleId) => ({ userId, roleId }));

  if (data.length > 0) {
    await prisma.userRole.createMany({ data, skipDuplicates: true });
  }
}

async function ensureRoleRecords(): Promise<Map<string, string>> {
  const records = await Promise.all(
    Array.from(new Set(Object.values(ROLES))).map((name) =>
      prisma.role.upsert({
        where: { name },
        update: {},
        create: { id: ulid(), name },
      })
    )
  );

  return new Map(records.map((role) => [role.name, role.id]));
}

async function main() {
  const roleIdMap = await ensureRoleRecords();

  const adminRoles: SeedRole[] = [ROLES.ADMIN];
  const adminUser = await prisma.user.upsert({
    where: { email: 'admin@bps.go.id' },
    update: {},
    create: {
      id: ulid(),
      nama: 'Admin Utama',
      email: 'admin@bps.go.id',
      username: 'admin',
      password: await hashPassword('password'),
    },
  });

  await syncUserRoles(adminUser.id, adminRoles, roleIdMap);

  const teamNames = Array.from(new Set(seedUsers.flatMap((u) => u.memberships.map((m) => m.team))));
  await prisma.team.createMany({
    data: teamNames.map((n) => ({ id: ulid(), namaTim: n })),
    skipDuplicates: true,
  });

  const teams = await prisma.team.findMany({
    where: { namaTim: { in: teamNames } },
  });
  const teamMap = new Map(teams.map((t) => [t.namaTim, t.id]));

  const kegiatanByTeam: Record<string, string[]> = {
    Umum: [
      'SAKIP',
      'SPI',
      'Keuangan',
      'Kepegawaian',
      'Kehumasan',
      'Kearsipan',
      'BMN',
      'Pengadaan barang dan jasa',
      'Rapat/Sosialisasi',
      'TB',
      'Apel/Upacara',
      'Anggaran',
      'Rapat',
      'ZI',
      'Monev',
    ],
    Sosial: [
      'Susenas Maret',
      'Susenas Sep',
      'Seruti Tw I',
      'Seruti Tw II',
      'Seruti Tw III',
      'Seruti Tw IV',
      'Podes',
      'Polkam',
      'Sakernas Feb',
      'Sakernas Agustus',
      'Supas',
      'Desa Cantik',
    ],
    Distribusi: [
      'SHK',
      'SHP',
      'SHPED',
      'SHPB',
      'SHMP',
      'VHTS',
      'VHTL',
      'SIMOPPEL',
      'LLAU',
      'SHKK',
      'SVPEB',
      'VPBD',
      'VPEK',
      'PJ II/5',
      'SKP',
      'SVK',
      'SLK-KSP',
      'VREST',
      'SLK-BUMD',
      'K3',
      'ECOMMERCE',
      'UPD PARIWISATA',
      'SBR',
      'SE2026',
      'POLDIS',
    ],
    Produksi: [
      'SKTH',
      'KOMSTRAT',
      'UPDATING DIREKTORI PERUSAHAAN AWAL',
      'SIMENTAL',
      'VN HORTI',
      'CAPTIVE POWER',
      'IBS',
      'AIR BERSIH TAHUNAN',
      'PENGGALIAN URT',
      'IMK TAHUNAN',
      'RAPAT & KOORDINASI',
      'SKTR',
      'KSA',
      'UBINAN',
      'STPIM',
      'SIUTAN-PBPH',
      'SIM-TP',
      'SPH',
      'UDPE',
      'MIGAS',
      'NON MIGAS',
      'IMK TRIWULANAN',
      'PENGGALIAN BERBADAN HUKUM TRIWULANAN',
      'BRIEFING IMK TAHUNAN',
    ],
    Neraca: [
      'Neraca Produksi',
      'Neraca Pengeluaran',
      'Analisis Lintas Sektor',
      'Penjaminan Kualitas QG',
    ],
    IPDS: [
      'Wilkerstat SE2026',
      'Pembinaan Statistik Sektoral',
      'Metadata dan Romantik',
      'KCDA',
      'SPBE',
      'PEKPPP',
      'PST',
      'Pengolahan',
    ],
    Humas: ['Publikasi', 'Dokumentasi', 'Desain'],
  };

  for (const [teamName, kegiatan] of Object.entries(kegiatanByTeam)) {
    const teamId = teamMap.get(teamName);
    if (!teamId) continue;
    for (const nama of kegiatan) {
      const existing = await prisma.masterKegiatan.findFirst({
        where: { teamId, namaKegiatan: nama },
      });
      if (!existing) {
        await prisma.masterKegiatan.create({
          data: { id: ulid(), teamId, namaKegiatan: nama },
        });
      }
    }
  }

  const memberRows: {
    id: string;
    userId: string;
    teamId: string;
    isLeader: boolean;
  }[] = [];
  for (const u of seedUsers) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: { phone: u.phone },
      create: {
        id: ulid(),
        nama: u.nama,
        email: u.email,
        username: u.username,
        password: await hashPassword(u.password),
        phone: u.phone,
      },
    });

    const userRoles = Array.from(new Set(u.memberships.flatMap((membership) => membership.roles)));
    await syncUserRoles(user.id, userRoles, roleIdMap);

    for (const membership of u.memberships) {
      const teamId = teamMap.get(membership.team);
      if (!teamId) continue;

      memberRows.push({
        id: ulid(),
        userId: user.id,
        teamId,
        isLeader: membership.isLeader ?? isLeaderRole(membership.roles),
      });
    }
  }

  if (memberRows.length) {
    await prisma.member.createMany({ data: memberRows, skipDuplicates: true });
  }

  // if (!SHOULD_SEED_TASK_DATA) {
  //   console.log("Skipping task-related seed data");
  //   return;
  // }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
