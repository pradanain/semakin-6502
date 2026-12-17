import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Helmet } from 'react-helmet-async';
import {
  FaBell,
  FaMoon,
  FaSun,
  FaBars,
  FaTimes,
  FaUserCircle,
  FaSignOutAlt,
  FaIdBadge,
  FaCheckCircle,
} from 'react-icons/fa';
import { Outlet, useLocation, Link, useNavigate } from 'react-router-dom';
import { ToastContainer, toast } from 'react-toastify';
import Swal from 'sweetalert2';

import Sidebar from './Sidebar';
import apiClient, { clearHttpCache } from '../../lib/apiClient';
import { useTheme } from '../../theme/useTheme.jsx';
import confirmAlert from '../../utils/confirmAlert';
import dayjs from '../../utils/dayjs';
import { ROLES, getUserRoles, userHasRole } from '../../utils/roles';
import { useAuth } from '../auth/useAuth';

export default function Layout() {
  const { user, setUser } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const roles = getUserRoles(user);
  const isAdmin = roles.includes(ROLES.ADMIN);
  const isPimpinan = roles.includes(ROLES.PIMPINAN);

  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [notifCount, setNotifCount] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const { theme, toggleTheme } = useTheme();
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showNotifMenu, setShowNotifMenu] = useState(false);

  const profileRef = useRef();
  const notifRef = useRef();

  const normalizeTeamName = useCallback((team) => {
    if (!team) return '';
    return team?.namaTim || team?.nama || team?.name || team?.teamName || team?.label || '';
  }, []);

  const teamOptions = useMemo(() => {
    if (!user) return [];
    const unique = new Map();
    const addTeam = (id, name) => {
      if (id === undefined || id === null) return;
      const strId = String(id).trim();
      if (!strId) return;
      const label = (name || '').trim() || `Tim ${strId}`;
      if (!unique.has(strId)) {
        unique.set(strId, { id: strId, name: label });
      }
    };

    const members = Array.isArray(user.members) ? user.members : [];
    members.forEach((member) => {
      const id = member?.teamId ?? member?.team?.id;
      const label = member?.teamName || normalizeTeamName(member?.team) || '';
      addTeam(id, label);
    });

    addTeam(user?.primaryTeamId, user?.teamName || user?.namaTim);
    addTeam(user?.team?.id, normalizeTeamName(user?.team));

    if (Array.isArray(user?.teamIds)) {
      user.teamIds.forEach((id) => addTeam(id));
    }

    return Array.from(unique.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [normalizeTeamName, user]);

  const activeTeamId = useMemo(() => {
    if (!user?.activeTeamId) return '';
    return String(user.activeTeamId);
  }, [user?.activeTeamId]);

  const activeTeamOption = useMemo(() => {
    if (!activeTeamId) return null;
    return teamOptions.find((option) => option.id === activeTeamId) || null;
  }, [activeTeamId, teamOptions]);

  const activeTeamLabel = useMemo(() => {
    if (activeTeamOption) return activeTeamOption.name;
    if (teamOptions.length) return teamOptions[0].name;
    return user?.teamName || normalizeTeamName(user?.team) || user?.namaTim || '';
  }, [activeTeamOption, teamOptions, normalizeTeamName, user?.team, user?.teamName, user?.namaTim]);

  // Ensure default active team prefers a team the user leads
  useEffect(() => {
    if (!user) return;
    const leads = Array.isArray(user.teamsLed) ? user.teamsLed : [];
    if (!user.activeTeamId && leads.length > 0) {
      const preferred = String(leads[0]);
      setUser((prev) => {
        if (!prev) return prev;
        if (String(prev.activeTeamId ?? '') === preferred) return prev;
        return { ...prev, activeTeamId: preferred };
      });
    }
  }, [user, setUser]);

  // Determine leadership status in the currently active (or first) team
  const activeOrFirstTeamId = useMemo(() => {
    if (activeTeamOption?.id) return String(activeTeamOption.id);
    if (teamOptions.length) return String(teamOptions[0].id);
    const explicit = user?.primaryTeamId || user?.team?.id;
    return explicit ? String(explicit) : '';
  }, [activeTeamOption, teamOptions, user?.primaryTeamId, user?.team?.id]);

  const isLeaderActiveTeam = useMemo(() => {
    const led = Array.isArray(user?.teamsLed) ? user.teamsLed.map(String) : [];
    if (!activeOrFirstTeamId) return false;
    return led.includes(String(activeOrFirstTeamId));
  }, [user?.teamsLed, activeOrFirstTeamId]);

  const handleActiveTeamChange = useCallback(
    (event) => {
      const nextId = event.target.value;
      setUser((prev) => {
        if (!prev) return prev;
        if (String(prev.activeTeamId ?? '') === String(nextId)) return prev;
        return {
          ...prev,
          activeTeamId: nextId || null,
        };
      });
    },
    [setUser]
  );

  const fetchNotifications = useCallback(async () => {
    if (!user || userHasRole(user, ROLES.PIMPINAN)) return;
    try {
      const res = await apiClient.get('/notifications');
      const data = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.data)
          ? res.data.data
          : [];
      setNotifications(data);
      setNotifCount(data.filter((n) => !n.isRead).length);
    } catch (err) {
      console.error('Failed to fetch notifications', err);
      toast.error('Gagal memuat notifikasi');
    }
  }, [user]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  useEffect(() => {
    const interval = setInterval(fetchNotifications, 60000);
    return () => clearInterval(interval);
  }, [fetchNotifications]);

  const handleLogout = async () => {
    const r = await confirmAlert({
      title: 'Logout?',
      text: 'Anda yakin ingin logout?',
      icon: 'warning',
      confirmButtonText: 'Logout',
    });
    if (!r.isConfirmed) return;
    await apiClient.post('/auth/logout', {}, { withCredentials: true });
    clearHttpCache();
    localStorage.removeItem('user');
    setUser(null);
  };

  const markAllAsRead = async () => {
    try {
      await apiClient.post('/notifications/read-all');
      const updated = notifications.map((n) => ({ ...n, isRead: true }));
      setNotifications(updated);
      setNotifCount(0);
      await fetchNotifications();
    } catch (err) {
      console.error('Failed to mark notifications', err);
    }
  };

  const markAsRead = async (id, link) => {
    try {
      await apiClient.post(`/notifications/${id}/read`);
      if (link) navigate(link);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      setNotifCount((c) => Math.max(0, c - 1));
      await fetchNotifications();
    } catch (err) {
      console.error('Failed to mark notification', err);
    }
  };

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setShowProfileMenu(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setShowNotifMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 768) setSidebarOpen(false);
    };
    window.addEventListener('resize', handleResize);
    handleResize();
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const getPageTitle = useCallback(() => {
    const slug = location.pathname.split('/')[1] || 'dashboard';
    const map = {
      dashboard: 'Dashboard',
      monitoring: 'Monitoring',
      'laporan-terlambat': 'Keterlambatan',
      'tugas-mingguan': 'Tugas Mingguan',
      'tugas-tambahan': 'Tugas Tambahan',
      'laporan-harian': 'Laporan Harian',
      'master-kegiatan': 'Master Kegiatan',
      users: 'Kelola Pengguna',
      teams: 'Kelola Tim',
      panduan: 'Panduan',
      profile: 'Profil',
    };
    if (map[slug]) return map[slug];
    return slug
      .replaceAll('-', ' ')
      .split(' ')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }, [location.pathname]);

  return (
    <>
      <Helmet>
        <title>{`SEMAKIN ${getPageTitle()}`}</title>
        <meta name="description" content="Sistem Evaluasi dan Monitoring Kinerja" />
        <meta property="og:title" content={`SEMAKIN ${getPageTitle()}`} />
      </Helmet>
      <div className="h-screen overflow-hidden flex text-gray-800 dark:text-gray-100 bg-gray-100 dark:bg-gray-900">
        <div
          className={`fixed md:static top-0 left-0 z-40 h-full overflow-hidden transition-all duration-300 w-64 ${
            sidebarOpen ? 'translate-x-0 md:w-64' : '-translate-x-full md:w-0'
          } md:translate-x-0`}
        >
          <Sidebar setSidebarOpen={setSidebarOpen} />
        </div>

        {sidebarOpen && <div className="fixed inset-0 bg-black opacity-30 z-30 md:hidden" />}

        <div className="flex flex-col flex-1 h-full overflow-hidden">
          <div className="flex items-center justify-between gap-2 p-4 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 flex-shrink-0">
            <div className="flex items-center space-x-3">
              <button
                className={`text-xl text-gray-700 dark:text-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ring-blue-500 ${sidebarOpen ? 'hidden' : ''}`}
                onClick={() => setSidebarOpen(true)}
                aria-label="Open menu"
              >
                <FaBars />
              </button>
              <div className="text-lg sm:text-xl font-semibold capitalize truncate max-w-[200px] sm:max-w-xs">
                {getPageTitle()}
              </div>
            </div>

            <div className="flex items-center space-x-4 ml-auto">
              <div className="relative" ref={notifRef}>
                <button
                  onClick={() => setShowNotifMenu(!showNotifMenu)}
                  className="relative focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ring-blue-500"
                  aria-label="Notifications"
                >
                  <FaBell className="text-xl cursor-pointer" />
                  {notifCount > 0 && (
                    <>
                      <span className="absolute -top-1 -right-2 inline-flex h-5 w-5">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-60" />
                      </span>

                      <span className="absolute -top-1 -right-2 bg-red-600 text-white text-[10px] min-w-[20px] h-5 px-1.5 flex items-center justify-center rounded-full shadow-sm">
                        {notifCount > 99 ? '99+' : notifCount}
                      </span>
                    </>
                  )}
                </button>
                {showNotifMenu && (
                  <div className="absolute right-0 mt-2 w-80 max-h-96 overflow-y-auto custom-scrollbar bg-white/95 dark:bg-gray-800/95 backdrop-blur border border-gray-200 dark:border-gray-700 rounded-lg shadow-xl z-50 py-2">
                    <div className="px-4 py-2 font-semibold border-b dark:border-gray-600 flex justify-between items-center">
                      <span>Notifikasi</span>
                      {notifications.length > 0 && (
                        <button
                          onClick={markAllAsRead}
                          className="text-xs text-blue-600 hover:underline dark:text-blue-400"
                        >
                          Tandai sudah dibaca
                        </button>
                      )}
                    </div>

                    {notifications.length === 0 ? (
                      <div className="px-4 py-6 text-sm text-gray-500 dark:text-gray-400 text-center">
                        Tidak ada notifikasi
                      </div>
                    ) : (
                      notifications.map((notif) => (
                        <button
                          key={notif.id}
                          type="button"
                          onClick={() => markAsRead(notif.id, notif.link)}
                          aria-label={`Buka notifikasi ${notif.text}`}
                          className={`w-full text-left px-4 py-2 text-sm flex items-start gap-3 transition-colors ${
                            notif.isRead
                              ? 'text-gray-500 dark:text-gray-400 hover:bg-gray-100/60 dark:hover:bg-gray-700/60'
                              : 'bg-blue-50/60 dark:bg-gray-700/60 hover:bg-blue-100/60 dark:hover:bg-gray-700/80'
                          }`}
                        >
                          <span
                            className={`mt-1 inline-block h-2 w-2 rounded-full ${notif.isRead ? 'bg-gray-300' : 'bg-blue-500'}`}
                          />
                          <div className="flex-1 min-w-0">
                            <div className={`truncate ${notif.isRead ? '' : 'font-medium'}`}>
                              {notif.text}
                            </div>
                            <div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                              {dayjs(notif.createdAt).fromNow()}
                            </div>
                          </div>
                          <FaCheckCircle
                            className={`mt-0.5 flex-shrink-0 ${
                              notif.isRead ? 'text-green-400' : 'text-gray-300'
                            }`}
                          />
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {teamOptions.length > 0 && (
                <div className="hidden md:flex flex-col text-xs text-gray-500 dark:text-gray-400">
                  <label htmlFor="activeTeam" className="sr-only">
                    Pilih tim aktif
                  </label>
                  <select
                    id="activeTeam"
                    value={activeTeamId}
                    onChange={handleActiveTeamChange}
                    className="filter-select sm:w-auto text-sm py-1.5"
                  >
                    {teamOptions.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="hidden sm:flex items-center space-x-2">
                <FaSun className="text-yellow-400" />
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={theme === 'dark'}
                    onChange={toggleTheme}
                    className="sr-only peer"
                    aria-label="Toggle dark mode"
                  />
                  <div className="relative w-11 h-6 bg-gray-200 dark:bg-gray-700 rounded-full peer peer-checked:bg-blue-600 after:content-[''] after:absolute after:top-0.5 after:left-[2px] after:bg-white after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-full" />
                </label>
                <FaMoon className="text-blue-400" />
              </div>

              <div className="relative" ref={profileRef}>
                <button
                  onClick={() => setShowProfileMenu(!showProfileMenu)}
                  className="flex items-center space-x-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ring-blue-500"
                >
                  {isAdmin ? (
                    <FaUserCircle className="text-2xl" />
                  ) : (
                    <img
                      src={`https://ui-avatars.com/api/?name=${encodeURIComponent(
                        user?.nama ?? 'User'
                      )}`}
                      alt={user?.nama ?? 'User'}
                      className="w-8 h-8 rounded-full object-cover"
                    />
                  )}
                  <div className="hidden md:block text-left">
                    {isAdmin ? (
                      <div className="font-semibold">Admin</div>
                    ) : (
                      <>
                        <div className="font-semibold">{user?.nama}</div>
                        <div className="text-xs capitalize text-gray-500 dark:text-gray-400">
                          {isPimpinan
                            ? 'Pimpinan'
                            : `${isLeaderActiveTeam ? 'Ketua Tim' : 'Anggota Tim'}${
                                activeTeamLabel ? ` ${activeTeamLabel}` : ''
                              }`}
                        </div>
                      </>
                    )}
                  </div>
                </button>
                {showProfileMenu && (
                  <div className="absolute right-0 mt-2 w-48 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md shadow-lg z-50 py-2">
                    <Link
                      to="/profile"
                      onClick={() => setShowProfileMenu(false)}
                      className="flex items-center w-full px-4 py-2 text-sm hover:bg-gray-100 dark:hover:bg-gray-700"
                    >
                      <FaIdBadge className="mr-2" /> Lihat Profil
                    </Link>
                    <button
                      onClick={handleLogout}
                      className="flex items-center w-full px-4 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-gray-100 dark:hover:bg-gray-700"
                    >
                      <FaSignOutAlt className="mr-2" /> Logout
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <main className="p-4 overflow-y-auto flex-1 bg-gray-100 dark:bg-gray-900">
            <Outlet />
          </main>
          <ToastContainer
            position="top-right"
            autoClose={3000}
            theme={theme}
            newestOnTop
            hideProgressBar={false}
            closeOnClick
            pauseOnHover
            draggable
            toastClassName="custom-toast"
            bodyClassName="custom-toast-body"
            progressClassName="custom-toast-progress"
          />
        </div>
      </div>
    </>
  );
}
