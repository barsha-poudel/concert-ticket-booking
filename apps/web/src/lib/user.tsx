import type { Country } from '@tickets/shared';
import { createContext, type ReactNode, use, useState } from 'react';
import { useCountries } from '../api/queries.ts';
import { loadCountry, loadUserId, saveCountry, saveUserId } from './session.ts';

interface UserState {
  userId: string;
  setUserId: (id: string) => void;
  countryCode: string;
  setCountryCode: (code: string) => void;
  /** Missing while the list is loading, or if it could not be loaded. */
  country: Country | undefined;
}

const UserContext = createContext<UserState | null>(null);

export function UserProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState(loadUserId);
  const [countryCode, setCountryCode] = useState(() => loadCountry(userId));
  const country = useCountries().data?.find((c) => c.code === countryCode);

  return (
    <UserContext
      value={{
        userId,
        setUserId: (id) => {
          saveUserId(id);
          setUserId(id);
          setCountryCode(loadCountry(id));
        },
        countryCode,
        setCountryCode: (code) => {
          saveCountry(userId, code);
          setCountryCode(code);
        },
        country,
      }}
    >
      {children}
    </UserContext>
  );
}

export function useUser() {
  const value = use(UserContext);
  if (!value) throw new Error('useUser needs a UserProvider');
  return value;
}
