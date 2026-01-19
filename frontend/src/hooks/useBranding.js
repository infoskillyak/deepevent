import { useEffect, useState } from "react";
import { apiGet } from "../api.js";

export function useBranding(refreshKey) {
  const [branding, setBranding] = useState(null);

  useEffect(() => {
    apiGet("/api/branding").then(setBranding).catch(() => setBranding(null));
  }, [refreshKey]);

  return branding;
}
