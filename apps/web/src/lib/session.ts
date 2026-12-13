import type { AdmissionPass } from '@tickets/shared';

/** Mocked users. Stored per tab, so two tabs can act as two people competing for a ticket. */
export const USERS = [
  { id: 'ana-lisbon', name: 'Ana', city: 'Lisbon' },
  { id: 'kenji-tokyo', name: 'Kenji', city: 'Tokyo' },
  { id: 'priya-mumbai', name: 'Priya', city: 'Mumbai' },
  { id: 'luis-bogota', name: 'Luis', city: 'Bogotá' },
] as const;

export function loadUserId(): string {
  return sessionStorage.getItem('user') ?? USERS[0].id;
}
export function saveUserId(userId: string): void {
  sessionStorage.setItem('user', userId);
}

const passKey = (eventId: string, userId: string) => `pass:${eventId}:${userId}`;

export function loadPass(eventId: string, userId: string): string | null {
  const stored = sessionStorage.getItem(passKey(eventId, userId));
  if (!stored) return null;
  const pass = JSON.parse(stored) as AdmissionPass;
  return Date.parse(pass.expiresAt) > Date.now() ? pass.token : null;
}
export function savePass(eventId: string, userId: string, pass: AdmissionPass): string {
  sessionStorage.setItem(passKey(eventId, userId), JSON.stringify(pass));
  return pass.token;
}
export function dropPass(eventId: string, userId: string): void {
  sessionStorage.removeItem(passKey(eventId, userId));
}
