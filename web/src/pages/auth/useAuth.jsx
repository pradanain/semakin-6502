import {
  createContext,
  useContext,
  useState,
  useMemo,
  useEffect,
  useCallback,
  useRef,
} from 'react';

import apiClient, { setHttpCacheContext } from '../../lib/apiClient.js';
import camelizeKeys from '../../utils/camelizeKeys.js';
import { getUserRoles, userHasRole, userHasAnyRole, userHasEveryRole } from '../../utils/roles.js';

function normalizeRoles(rawRoles, fallbackRole) {
  return getUserRoles({ roles: rawRoles, role: fallbackRole });
}

function toTeamId(value) {
  if (value === undefined || value === null) return null;
  const str = String(value).trim();
  return str ? str : null;
}

function normalizeMember(member) {
  if (!member || typeof member !== 'object') return null;
  const camelized = camelizeKeys(member);
  const team = camelized.team || {};

  const teamId =
    toTeamId(camelized.teamId) ||
    toTeamId(team.id) ||
    toTeamId(team.teamId) ||
    toTeamId(team.uuid) ||
    toTeamId(team.kode);

  if (!teamId) return null;

  const teamName =
    camelized.teamName ||
    team.namaTim ||
    team.nama ||
    team.name ||
    team.teamName ||
    team.label ||
    '';

  const isLeader = Boolean(
    camelized.isLeader ??
      camelized.pivot?.isLeader ??
      camelized.pivot?.is_leader ??
      camelized.is_leader
  );

  return {
    ...camelized,
    teamId,
    teamName,
    isLeader,
  };
}

function collectMembers(data) {
  if (!data) return [];
  const candidates = [];
  if (Array.isArray(data.members)) candidates.push(...data.members);
  if (Array.isArray(data.memberships)) candidates.push(...data.memberships);
  const normalized = candidates.map((member) => normalizeMember(member)).filter(Boolean);
  const unique = new Map();
  normalized.forEach((member) => {
    if (!unique.has(member.teamId)) {
      unique.set(member.teamId, member);
    }
  });
  return Array.from(unique.values());
}

function buildTeamCollections({ camelized, members }) {
  const teamIds = members.map((member) => member.teamId);
  const teamsLed = members.filter((member) => member.isLeader).map((member) => member.teamId);

  const explicitPrimary =
    toTeamId(camelized.primaryTeamId) ||
    toTeamId(camelized.teamId) ||
    toTeamId(camelized.team?.id) ||
    toTeamId(camelized.team?.teamId) ||
    toTeamId(camelized.team?.uuid) ||
    toTeamId(camelized.team?.kode);

  let primaryTeamId = explicitPrimary;
  if (!primaryTeamId) {
    if (teamsLed.length) {
      primaryTeamId = teamsLed[0];
    } else if (teamIds.length) {
      primaryTeamId = teamIds[0];
    }
  }

  const explicitActive = toTeamId(camelized.activeTeamId);
  const activeTeamId = explicitActive || (primaryTeamId ? String(primaryTeamId) : null);

  return {
    members,
    teamIds: Array.from(new Set(teamIds)),
    teamsLed: Array.from(new Set(teamsLed)),
    primaryTeamId: primaryTeamId ? String(primaryTeamId) : null,
    activeTeamId: activeTeamId ? String(activeTeamId) : null,
  };
}

function normalizeUser(userData) {
  if (!userData || typeof userData !== 'object' || Array.isArray(userData)) {
    return null;
  }

  const camelized = camelizeKeys(userData);
  const roles = normalizeRoles(camelized.roles, camelized.role);
  const members = collectMembers(camelized);
  const {
    members: normalizedMembers,
    teamIds,
    teamsLed,
    primaryTeamId,
    activeTeamId,
  } = buildTeamCollections({ camelized, members });

  return {
    ...camelized,
    roles,
    members: normalizedMembers,
    teamIds,
    teamsLed,
    primaryTeamId,
    activeTeamId,
    teamId: primaryTeamId,
  };
}

export function safeParseUser(userString) {
  if (!userString) return null;
  try {
    return normalizeUser(JSON.parse(userString));
  } catch {
    localStorage.removeItem('user');
    sessionStorage.removeItem('user');
    return null;
  }
}

const AuthContext = createContext({
  user: null,
  setUser: () => {},
  hasRole: () => false,
  hasAnyRole: () => false,
  hasEveryRole: () => false,
  isVerifying: false,
});

export function AuthProvider({ children }) {
  const storageRef = useRef('session');
  const [user, setUserState] = useState(() => {
    if (typeof window === 'undefined') return null;
    const localUser = window.localStorage?.getItem('user');
    if (localUser) {
      const parsed = safeParseUser(localUser);
      if (parsed) {
        storageRef.current = 'local';
        return parsed;
      }
    }
    const sessionUser = window.sessionStorage?.getItem('user');
    if (sessionUser) {
      const parsed = safeParseUser(sessionUser);
      if (parsed) {
        storageRef.current = 'session';
        return parsed;
      }
    }
    return null;
  });
  const [isVerifying, setIsVerifying] = useState(true);

  const persistNormalized = useCallback((nextUser, storagePreference) => {
    if (typeof window === 'undefined') return;
    if (!nextUser) {
      window.localStorage?.removeItem('user');
      window.sessionStorage?.removeItem('user');
      storageRef.current = 'session';
      return;
    }
    const payload = JSON.stringify(nextUser);
    const target = storagePreference || storageRef.current || 'session';
    if (target === 'local') {
      window.localStorage?.setItem('user', payload);
      window.sessionStorage?.removeItem('user');
    } else {
      window.sessionStorage?.setItem('user', payload);
      window.localStorage?.removeItem('user');
    }
    storageRef.current = target;
  }, []);

  const setUser = useCallback(
    (updater, options = {}) => {
      setUserState((prev) => {
        const nextValue = typeof updater === 'function' ? updater(prev) : updater;
        if (!nextValue) {
          persistNormalized(null, options.storage);
          return null;
        }
        const normalized = normalizeUser(nextValue);
        if (!normalized) {
          persistNormalized(null, options.storage);
          return null;
        }
        persistNormalized(normalized, options.storage);
        return normalized;
      });
    },
    [persistNormalized]
  );

  const verifyToken = useCallback(async () => {
    setIsVerifying(true);
    try {
      const res = await apiClient.get('/auth/me');
      const normalizedUser = normalizeUser(res.data.user);

      if (normalizedUser) {
        setUser(normalizedUser);
      } else {
        localStorage.removeItem('user');
        sessionStorage.removeItem('user');
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setIsVerifying(false);
    }
  }, [setUser]);

  useEffect(() => {
    const hasUser = localStorage.getItem('user') || sessionStorage.getItem('user');
    const isLoginPage = window.location.pathname === '/login';
    if (hasUser || !isLoginPage) {
      verifyToken();
    } else {
      setIsVerifying(false);
    }
  }, [verifyToken, setIsVerifying]);

  useEffect(() => {
    if (!user) {
      setHttpCacheContext('anonymous');
      return;
    }
    const roles = Array.isArray(user.roles) ? user.roles.join(',') : String(user.role || '');
    setHttpCacheContext(
      [user.id || user.uuid || 'user', roles, user.activeTeamId || user.primaryTeamId || ''].join(
        ':'
      )
    );
  }, [user]);

  const hasRole = useCallback((role) => userHasRole(user, role), [user]);
  const hasAnyRole = useCallback((roles) => userHasAnyRole(user, roles), [user]);
  const hasEveryRole = useCallback((roles) => userHasEveryRole(user, roles), [user]);

  const value = useMemo(
    () => ({ user, setUser, hasRole, hasAnyRole, hasEveryRole, isVerifying }),
    [user, setUser, hasRole, hasAnyRole, hasEveryRole, isVerifying]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
