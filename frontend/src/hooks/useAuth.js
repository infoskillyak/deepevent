import { useCallback, useEffect, useState } from "react";
import { apiGet } from "../api.js";

export function useAuth() {
  const [auth, setAuth] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await apiGet("/api/auth/me");
      setAuth(data.auth);
    } catch {
      setAuth(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { auth, loading, refresh };
}
