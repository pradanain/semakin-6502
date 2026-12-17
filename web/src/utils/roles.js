export const ROLES = {
  ADMIN: 'admin',
  KETUA: 'ketua',
  ANGGOTA: 'anggota',
  PIMPINAN: 'pimpinan',
};

const ROLE_ALIASES = {
  [ROLES.ADMIN]: ['admin', 'administrator', 'super admin', 'superadmin'],
  [ROLES.KETUA]: ['ketua', 'ketua tim', 'ketua_team', 'ketua-tim', 'leader', 'team lead'],
  [ROLES.ANGGOTA]: [
    'anggota',
    'anggota tim',
    'anggota_team',
    'anggota-tim',
    'member',
    'staf',
    'staff',
  ],
  [ROLES.PIMPINAN]: ['pimpinan', 'kepala', 'atasan', 'manajer', 'manager', 'koordinator'],
};

function normalizeRoleValue(raw) {
  if (raw == null) return '';

  let value = raw;
  if (typeof value === 'number') {
    value = String(value);
  } else if (typeof value === 'object') {
    const candidateFields = [
      value.role,
      value.name,
      value.roleName,
      value.role_code,
      value.roleCode,
      value.slug,
      value.value,
      value.label,
      value.kode,
      value.type,
      value.tipe,
    ];

    if (value.role && typeof value.role === 'object') {
      candidateFields.push(value.role.name, value.role.slug, value.role.value, value.role.label);
    }

    for (const field of candidateFields) {
      const resolved = normalizeRoleValue(field);
      if (resolved) return resolved;
    }
    return '';
  }

  if (typeof value !== 'string') return '';

  const lowered = value.trim().toLowerCase();
  if (!lowered) return '';

  const condensed = lowered.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();

  for (const [canonical, aliases] of Object.entries(ROLE_ALIASES)) {
    if (aliases.some((alias) => condensed === alias || condensed.startsWith(alias))) {
      return canonical;
    }
  }

  return condensed;
}

function appendRole(target, candidate) {
  const normalized = normalizeRoleValue(candidate);
  if (normalized && !target.includes(normalized)) {
    target.push(normalized);
  }
}

export function getUserRoles(user) {
  if (!user) return [];

  const normalized = [];

  const rolesSource = user.roles;
  if (Array.isArray(rolesSource)) {
    rolesSource.forEach((role) => appendRole(normalized, role));
  } else if (typeof rolesSource === 'string') {
    appendRole(normalized, rolesSource);
  } else if (rolesSource && typeof rolesSource === 'object') {
    appendRole(normalized, rolesSource);
  }

  appendRole(normalized, user.role);
  appendRole(normalized, user.primaryRole);
  appendRole(normalized, user.defaultRole);
  appendRole(normalized, user.jabatan);
  appendRole(normalized, user.tipeRole);

  return normalized;
}

export function getPrimaryRole(user) {
  const roles = getUserRoles(user);
  return roles.length > 0 ? roles[0] : undefined;
}

export function userHasRole(user, role) {
  if (typeof role !== 'string' || !role) return false;
  return getUserRoles(user).includes(role);
}

export function userHasAnyRole(user, roles) {
  const list = Array.isArray(roles) ? roles : [];
  if (list.length === 0) return true;
  const roleSet = new Set(getUserRoles(user));
  return list.some((role) => roleSet.has(role));
}

export function userHasEveryRole(user, roles) {
  const list = Array.isArray(roles) ? roles : [];
  if (list.length === 0) return true;
  const roleSet = new Set(getUserRoles(user));
  return list.every((role) => roleSet.has(role));
}
