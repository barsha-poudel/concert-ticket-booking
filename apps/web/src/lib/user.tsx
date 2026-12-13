import { createContext, type ReactNode, use, useState } from 'react';
import { loadUserId, saveUserId } from './session.ts';

const UserContext = createContext<{ userId: string; setUserId: (id: string) => void } | null>(null);

export function UserProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState(loadUserId);
  const change = (id: string) => {
    saveUserId(id);
    setUserId(id);
  };
  return <UserContext value={{ userId, setUserId: change }}>{children}</UserContext>;
}

export function useUser() {
  const value = use(UserContext);
  if (!value) throw new Error('useUser needs a UserProvider');
  return value;
}
