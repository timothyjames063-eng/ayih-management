import type { OperationalAction, PublicUser } from '../types';

let inMemoryToken: string | null = null;
let inMemoryCandidateToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function getAuthHeaders(): Record<string, string> {
  return inMemoryToken ? { Authorization: `Bearer ${inMemoryToken}` } : {};
}

export function setCandidateToken(token: string | null): void {
  inMemoryCandidateToken = token;
}

export function getCandidateToken(): string | null {
  return inMemoryCandidateToken;
}

export function getCandidateAuthHeaders(): Record<string, string> {
  return inMemoryCandidateToken ? { Authorization: `Bearer ${inMemoryCandidateToken}` } : {};
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...getAuthHeaders(),
    ...(options.headers as Record<string, string> | undefined),
  };

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const errMsg =
      (data as { error?: string } | null)?.error || `Erreur serveur (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

export async function candidateApiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...getCandidateAuthHeaders(),
    ...(options.headers as Record<string, string> | undefined),
  };

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const errMsg =
      (data as { error?: string } | null)?.error || `Erreur serveur (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

export function canAccessModule(user: PublicUser | null, moduleKey: string): boolean {
  if (!user || user.status !== 'active') return false;
  if (user.isMasterAdmin) return true;
  return user.moduleAccess.includes(moduleKey);
}

export function canPerformAction(
  user: PublicUser | null,
  moduleKey: string,
  action: OperationalAction
): boolean {
  if (!user || user.status !== 'active') return false;
  if (user.isMasterAdmin) return true;
  if (!user.moduleAccess.includes(moduleKey)) return false;
  return (user.operationalPermissions[moduleKey] || []).includes(action);
}

export function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Impossible de lire le fichier sélectionné.'));
    reader.readAsDataURL(file);
  });
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

export function formatDateFr(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
