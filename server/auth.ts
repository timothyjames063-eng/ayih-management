import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { getDb, saveDb } from './store.ts';
import { OperationalAction, PublicUser, UserAccount } from './types.ts';

const RUNTIME_SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

export interface SessionPayload {
  userId: string;
  scope: 'full' | 'provisional' | 'candidate';
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  user?: UserAccount;
  sessionScope?: 'full' | 'provisional' | 'candidate';
  candidateId?: string;
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, storedHash: string, storedSalt: string): boolean {
  const derived = crypto.scryptSync(password, storedSalt, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (derived.length !== storedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function signSessionToken(
  userId: string,
  scope: 'full' | 'provisional' | 'candidate'
): string {
  const now = Math.floor(Date.now() / 1000);
  const ttl = scope === 'provisional' ? 60 * 20 : 60 * 60 * 12;
  const payload: SessionPayload = {
    userId,
    scope,
    iat: now,
    exp: now + ttl,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', RUNTIME_SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', RUNTIME_SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.userId || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function toPublicUser(user: UserAccount): PublicUser {
  const { passwordHash: _ph, passwordSalt: _ps, ...rest } = user;
  return rest;
}

export function userHasPermission(
  user: UserAccount,
  moduleKey: string,
  action: OperationalAction = 'view'
): boolean {
  if (user.status !== 'active') return false;
  if (user.isMasterAdmin) return true;
  if (!user.moduleAccess.includes(moduleKey)) {
    return false;
  }
  const allowedActions = user.operationalPermissions[moduleKey] || [];
  return allowedActions.includes(action);
}

export function requireAuth(allowProvisional = false) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    if (!token) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }
    const payload = verifySessionToken(token);
    if (!payload || payload.scope === 'candidate') {
      res.status(401).json({ error: 'Session expirée ou invalide.' });
      return;
    }
    if (!allowProvisional && payload.scope === 'provisional') {
      res.status(403).json({
        error: 'Changement de mot de passe provisoire obligatoire avant d’accéder à l’espace de travail.',
        code: 'PROVISIONAL_PASSWORD_REQUIRED',
      });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === payload.userId);
    if (!user || user.status !== 'active') {
      res.status(403).json({ error: 'Compte introuvable, suspendu ou désactivé.' });
      return;
    }
    req.user = user;
    req.sessionScope = payload.scope;
    next();
  };
}

export function requireCandidateAuth() {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    if (!token) {
      res.status(401).json({ error: 'Connexion à votre espace candidat requise.' });
      return;
    }
    const payload = verifySessionToken(token);
    if (!payload || payload.scope !== 'candidate') {
      res.status(401).json({ error: 'Session candidat invalide ou expirée.' });
      return;
    }
    const db = getDb();
    const candidate = db.candidateAccounts.find((c) => c.id === payload.userId);
    if (!candidate || !candidate.isVerified) {
      res.status(403).json({ error: 'Espace candidat introuvable ou non vérifié.' });
      return;
    }
    req.candidateId = candidate.id;
    req.sessionScope = 'candidate';
    next();
  };
}

export function requirePermission(moduleKey: string, action: OperationalAction = 'view') {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }
    if (!userHasPermission(req.user, moduleKey, action)) {
      res.status(403).json({
        error: `Accès refusé : autorisation "${action}" requise sur le module "${moduleKey}".`,
      });
      return;
    }
    next();
  };
}

export function requireMasterAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.user || !req.user.isMasterAdmin) {
    res.status(403).json({ error: 'Action réservée à l’administrateur principal.' });
    return;
  }
  next();
}

export function resolveUserByIdentifier(identifier: string): UserAccount | undefined {
  const normalized = identifier.trim().toLowerCase();
  const db = getDb();
  return db.users.find(
    (u) => u.email.toLowerCase() === normalized || u.username.toLowerCase() === normalized
  );
}

export function touchUserLogin(userId: string): void {
  const db = getDb();
  const user = db.users.find((u) => u.id === userId);
  if (user) {
    user.lastLoginAt = new Date().toISOString();
    saveDb(db);
  }
}
