import type { AdmissionPass } from '@tickets/shared';

/** Mocked users, with the country they start in. Stored per tab, so two tabs can act as two people competing for a ticket. */
export const USERS = [
  { id: 'ana-lisbon', name: 'Ana', country: 'PT' },
  { id: 'kenji-tokyo', name: 'Kenji', country: 'JP' },
  { id: 'priya-mumbai', name: 'Priya', country: 'IN' },
  { id: 'luis-bogota', name: 'Luis', country: 'CO' },
] as const;

export function loadUserId(): string {
  return sessionStorage.getItem('user') ?? USERS[0].id;
}
export function saveUserId(userId: string): void {
  sessionStorage.setItem('user', userId);
}

export function loadCountry(userId: string): string {
  const home = USERS.find((user) => user.id === userId)?.country ?? USERS[0].country;
  return sessionStorage.getItem(`country:${userId}`) ?? home;
}
export function saveCountry(userId: string, code: string): void {
  sessionStorage.setItem(`country:${userId}`, code);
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
