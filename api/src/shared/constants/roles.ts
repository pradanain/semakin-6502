import { BadRequestException } from '@nestjs/common';

export const VALID_ROLES = ['admin', 'pimpinan', 'ketua', 'anggota'] as const;

export type ValidRole = (typeof VALID_ROLES)[number];

export interface NormalizeRolesOptions {
  /**
   * Ignore invalid values instead of throwing an error. Useful when parsing
   * legacy payloads where some entries might be malformed.
   */
  skipInvalid?: boolean;
  /**
   * Remove duplicate values from the resulting role list.
   */
  unique?: boolean;
}

export function normalizeRole(role: unknown): ValidRole {
  if (typeof role !== 'string' || role.trim().length === 0) {
    throw new BadRequestException('role is required');
  }

  const normalized = role.trim().toLowerCase();
  if (!VALID_ROLES.includes(normalized as ValidRole)) {
    throw new BadRequestException(`invalid role: ${role}`);
  }

  return normalized as ValidRole;
}

export function normalizeRoles(roles: unknown, options: NormalizeRolesOptions = {}): ValidRole[] {
  if (!Array.isArray(roles)) {
    throw new BadRequestException('roles must be an array');
  }

  const { skipInvalid = false, unique = true } = options;
  const seen = new Set<ValidRole>();
  const normalized: ValidRole[] = [];

  for (const role of roles) {
    try {
      const value = normalizeRole(role);
      if (!unique || !seen.has(value)) {
        normalized.push(value);
        if (unique) {
          seen.add(value);
        }
      }
    } catch (error) {
      if (!skipInvalid) {
        throw error;
      }
    }
  }

  return normalized;
}
