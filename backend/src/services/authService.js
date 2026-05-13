import { ANALYST_ID_HEADER, ANALYST_ROLE_HEADER, API_TOKEN } from '../config.js';
import { ApiError } from '../utils/apiError.js';

const ROLE_PERMISSIONS = {
  viewer: new Set(['read']),
  analyst: new Set(['read', 'analyze', 'compare', 'case:write', 'export']),
  admin: new Set(['read', 'analyze', 'compare', 'case:write', 'export', 'delete'])
};

export function getActor(request) {
  if (API_TOKEN) {
    const auth = request.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (token !== API_TOKEN) {
      throw new ApiError(401, 'unauthorized', 'A valid Bearer token is required.');
    }
  }

  const id = cleanActorId(request.headers[ANALYST_ID_HEADER] || 'local-analyst');
  const requestedRole = String(request.headers[ANALYST_ROLE_HEADER] || 'analyst').toLowerCase();
  const role = ROLE_PERMISSIONS[requestedRole] ? requestedRole : 'viewer';

  return {
    id,
    role,
    token_required: Boolean(API_TOKEN),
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
