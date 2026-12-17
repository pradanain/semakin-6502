import {
  ChevronLeft,
  LayoutDashboard,
  ClipboardList,
  FileText,
  FilePlus,
  BarChart2,
  AlertCircle,
  List,
  Users,
  UserCog,
  BookOpen,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';

import { ROLES, getUserRoles } from '../../utils/roles';
import { useAuth } from '../auth/useAuth';

const links = {
  dashboard: {
    to: '/dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    roles: [ROLES.ADMIN, ROLES.KETUA, ROLES.ANGGOTA, ROLES.PIMPINAN],
  },
  tugasMingguan: {
    to: '/tugas-mingguan',
    label: 'Tugas Mingguan',
    icon: ClipboardList,
    roles: [ROLES.ADMIN, ROLES.KETUA, ROLES.ANGGOTA, ROLES.PIMPINAN],
  },
  tugasTambahan: {
    to: '/tugas-tambahan',
    label: 'Tugas Tambahan',
    icon: FilePlus,
    roles: [ROLES.ADMIN, ROLES.KETUA, ROLES.ANGGOTA, ROLES.PIMPINAN],
  },
  laporanHarian: {
    to: '/laporan-harian',
    label: 'Laporan Harian',
    icon: FileText,
    roles: [ROLES.ADMIN, ROLES.KETUA, ROLES.ANGGOTA, ROLES.PIMPINAN],
  },
  monitoring: {
    to: '/monitoring',
    label: 'Monitoring',
    icon: BarChart2,
    roles: [ROLES.ADMIN, ROLES.KETUA, ROLES.PIMPINAN],
  },
  keterlambatan: {
    to: '/laporan-terlambat',
    label: 'Keterlambatan',
    icon: AlertCircle,
    roles: [ROLES.ADMIN, ROLES.KETUA, ROLES.PIMPINAN],
  },
  panduan: {
    to: '/panduan',
    label: 'Panduan',
    icon: BookOpen,
    roles: [ROLES.ADMIN, ROLES.KETUA, ROLES.ANGGOTA, ROLES.PIMPINAN],
  },
  masterKegiatan: {
    to: '/master-kegiatan',
    label: 'Master Kegiatan',
    icon: List,
    roles: [ROLES.ADMIN, ROLES.KETUA],
  },
  kelolaPengguna: {
    to: '/users',
    label: 'Kelola Pengguna',
    icon: Users,
    roles: [ROLES.ADMIN],
  },
  kelolaTim: {
    to: '/teams',
    label: 'Kelola Tim',
    icon: UserCog,
    roles: [ROLES.ADMIN],
  },
};

const sectionsGeneral = [
  { label: null, links: ['dashboard'] },
  {
    label: 'Data Pegawai',
    links: ['tugasMingguan', 'tugasTambahan', 'laporanHarian'],
  },
  {
    label: 'Monitoring',
    links: ['monitoring', 'keterlambatan'],
  },
  { label: 'Master', links: ['masterKegiatan', 'kelolaPengguna', 'kelolaTim'] },
  { label: 'Lainnya', links: ['panduan'] },
];

const sectionsPimpinan = [
  { label: null, links: ['dashboard'] },
  { label: 'Data Pegawai', links: ['tugasMingguan', 'tugasTambahan', 'laporanHarian'] },
  { label: 'Monitoring', links: ['monitoring', 'keterlambatan'] },
  { label: 'Lainnya', links: ['panduan'] },
];

const canonicalRoles = new Set(Object.values(ROLES));

export default function Sidebar({ setSidebarOpen }) {
  const { user } = useAuth();
  const userRoles = getUserRoles(user);
  const roleSet = new Set(userRoles);
  const hasPimpinanRole = roleSet.has(ROLES.PIMPINAN);
  const otherRecognizedRoles = userRoles.filter(
    (role) => role !== ROLES.PIMPINAN && canonicalRoles.has(role)
  );
  const isPimpinanOnly = hasPimpinanRole && otherRecognizedRoles.length === 0;
  const sections = isPimpinanOnly ? sectionsPimpinan : sectionsGeneral;
  const hideMasterForPimpinan = hasPimpinanRole;
  const isLinkVisible = (link) => {
    if (!Array.isArray(link.roles) || link.roles.length === 0) return true;
    return link.roles.some((role) => roleSet.has(role));
  };

  const renderLink = (link) => {
    const Icon = link.icon;
    return (
      <NavLink
        key={link.to}
        to={link.to}
        className={({ isActive }) =>
          `flex items-center gap-3 px-4 py-2 rounded transition-all ${
            isActive
              ? 'bg-blue-100 text-blue-700 dark:bg-blue-700 dark:text-white font-semibold'
              : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
          }`
        }
      >
        <Icon size={18} />
        {link.label}
      </NavLink>
    );
  };

  return (
    <aside className="relative h-full w-64 bg-white dark:bg-gray-900 border-r border-gray-200 dark:border-gray-800 p-4 shadow-md overflow-y-auto flex flex-col">
      <div className="flex items-center justify-center gap-2 mb-6">
        <img src="/logo.png" alt="Logo SEMAKIN 6502" className="h-8 w-8 object-contain shrink-0" />
        <div className="text-2xl font-bold text-blue-600 dark:text-blue-400 whitespace-nowrap">
          SEMAKIN 6502
        </div>
      </div>

      <nav className="space-y-2">
        {sections.map((section, index) => {
          const sectionLinks = section.links
            .map((key) => links[key])
            .filter((link) => {
              if (!link) return false;
              if (hideMasterForPimpinan && link.to === '/master-kegiatan') return false;
              return isLinkVisible(link);
            });
          if (sectionLinks.length === 0) return null;
          return (
            <div key={section.label || index} className="space-y-2">
              {index > 0 && <hr className="my-4 border-gray-200 dark:border-gray-700" />}
              {section.label && (
                <div className="px-4 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  {section.label}
                </div>
              )}
              {sectionLinks.map(renderLink)}
            </div>
          );
        })}
      </nav>
      <button
        className="mt-auto flex items-center justify-center
    text-lg text-blue-700 dark:text-white
    font-semibold  bg-white dark:bg-gray-800
    rounded-full px-4 py-2
    bg-gradient-to-tr from-blue-100 to-blue-50 dark:from-blue-900 dark:to-blue-800
    hover:from-blue-200 hover:to-blue-100 dark:hover:from-blue-800 dark:hover:to-blue-700
    shadow-sm hover:shadow-md
    focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-500
    transition-all duration-200 ease-in-out"
        onClick={() => setSidebarOpen(false)}
        aria-label="Tutup menu"
      >
        <ChevronLeft className="w-5 h-5" />
        <span className="ml-2 text-sm">Tutup Sidebar</span>
      </button>
    </aside>
  );
}
