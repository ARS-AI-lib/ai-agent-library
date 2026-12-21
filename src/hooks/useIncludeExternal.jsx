import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { readStored, writeStored, STORAGE_KEY } from '../lib/external.js';

// One shared "Include External skills" value for every page (mounted in main.jsx).
const Ctx = createContext(null);

export function IncludeExternalProvider({ children }) {
  const [include, setIncludeState] = useState(() => readStored());
  const setInclude = useCallback((v) => { const b = !!v; setIncludeState(b); writeStored(b); }, []);
  useEffect(() => {
    const onStorage = (e) => { if (e.key === STORAGE_KEY) setIncludeState(readStored()); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  const value = useMemo(() => [include, setInclude], [include, setInclude]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

const FALLBACK = [false, () => {}];
export function useIncludeExternal() {
  return useContext(Ctx) || FALLBACK;
}
