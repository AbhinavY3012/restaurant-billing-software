import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import type { UserRole } from '@billing/shared-types';
import { env } from '../config/env';

export interface AuthContext {
  userId: string;
  businessId: string;
  role: UserRole;
  email: string;
}

export interface AuthedRequest extends Request {
  auth?: AuthContext;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const token = header.slice(7);
  try {
    const decoded = jwt.verify(token, env.jwtSecret) as AuthContext;
    req.auth = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired access token' });
  }
}

export function requireRole(...allowed: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!allowed.includes(req.auth.role)) {
      res.status(403).json({ error: `Role '${req.auth.role}' is not permitted for this action` });
      return;
    }
    next();
  };
}
