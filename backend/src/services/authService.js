import { ANALYST_ID_HEADER, ANALYST_ROLE_HEADER } from '../config.js';
import { ApiError } from '../utils/apiError.js';

const ROLE_PERMISSIONS = {
  viewer: new Set(['read']),
  analyst: new Set(['read', 'analyze', 'compare', 'case:write', 'export']),
  admin: new Set(['read', 'analyze', 'compare', 'case:write', 'export', 'delete'])
};

export function getActor(request) {
  const id = cleanActorId(request.headers[ANALYST_ID_HEADER] || 'local-analyst');
  const requestedRole = String(request.headers[ANALYST_ROLE_HEADER] || 'analyst').toLowerCase();
  const role = ROLE_PERMISSIONS[requestedRole] ? requestedRole : 'viewer';

  return {
    id,
    role,
    permissions: [...ROLE_PERMISSIONS[role]]
  };
}

export function requirePermission(actor, permission) {
  if (!ROLE_PERMISSIONS[actor.role]?.has(permission)) {
    throw new ApiError(403, 'forbidden', `Role "${actor.role}" cannot perform "${permission}".`);
  }
}

function cleanActorId(value) {
  return String(value)
    .trim()
    .replace(/[^\w@.+-]/g, '')
    .slice(0, 96) || 'local-analyst';
}
