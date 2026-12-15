import type { NextFunction, Request, Response } from 'express';
import type Database from 'better-sqlite3';
import { verifyAndHashSessionToken } from '../security/crypto';

export interface AuthContext {
  userId: string;
  email: string;
  fullName: string;
  roleId: string;
  roleName: string;
  scope: 'internal' | 'customer';
  customerId: string | null;
  orgId: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export function createAuthMiddleware(db: Database.Database) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
      return;
    }

    const token = header.slice(7).trim();
    const tokenHash = verifyAndHashSessionToken(token);
    if (!tokenHash) {
      res.status(401).json({ error: 'Invalid or tampered session token.' });
      return;
    }

    const sessionRow = db
      .prepare(
        `SELECT s.id as session_id, s.expires_at,
                u.id as user_id, u.email, u.full_name, u.customer_id, u.org_id, u.status,
                r.id as role_id, r.name as role_name, r.scope
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         JOIN roles r ON r.id = u.role_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash) as
      | {
          session_id: string;
          expires_at: string;
          user_id: string;
          email: string;
          full_name: string;
          customer_id: string | null;
          org_id: string;
          status: string;
          role_id: string;
          role_name: string;
          scope: 'internal' | 'customer';
        }
      | undefined;

    if (!sessionRow) {
      res.status(401).json({ error: 'Session expired or signed out.' });
      return;
    }

    if (sessionRow.status !== 'active') {
      res.status(403).json({ error: 'User account is disabled.' });
      return;
    }

    if (new Date(sessionRow.expires_at).getTime() < Date.now()) {
      db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionRow.session_id);
      res.status(401).json({ error: 'Session has expired. Please sign in again.' });
      return;
    }

    req.auth = {
      userId: sessionRow.user_id,
      email: sessionRow.email,
      fullName: sessionRow.full_name,
      roleId: sessionRow.role_id,
      roleName: sessionRow.role_name,
      scope: sessionRow.scope,
      customerId: sessionRow.customer_id,
      orgId: sessionRow.org_id,
    };
    next();
  };
}

export function requireInternal(req: Request, res: Response, next: NextFunction): void {
  if (!req.auth || req.auth.scope !== 'internal') {
    res.status(403).json({ error: 'Internal enterprise staff authorization required.' });
    return;
  }
  next();
}

export function requireRoles(allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.auth.roleName === 'Super Administrator' || allowedRoles.includes(req.auth.roleName)) {
      next();
      return;
    }
    res.status(403).json({
      error: `Role '${req.auth.roleName}' is not authorized for this governance action.`,
    });
  };
}

/**
 * Enforces strict tenant isolation:
 * Customer-scoped users ALWAYS resolve strictly to req.auth.customerId and are blocked from querying other tenants.
 * Internal staff may inspect a specific tenantId when previewing Customer Portal.
 */
export function resolveScopedCustomerId(req: Request, requestedCustomerId?: string): string | null {
  if (!req.auth) return null;
  if (req.auth.scope === 'customer') {
    if (requestedCustomerId && requestedCustomerId !== req.auth.customerId) {
      return '__FORBIDDEN__';
    }
    return req.auth.customerId;
  }
  return requestedCustomerId || null;
}
