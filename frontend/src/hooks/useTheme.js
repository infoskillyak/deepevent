import { useEffect, useState } from "react";
import { apiGet } from "../api.js";

const THEMES = new Set([
  "neon-night",
  "royal-indigo",
  "sandstone-luxe",
  "minimal-graphite",
]);

export function useTheme(refreshKey) {
  const [preset, setPreset] = useState("neon-night");

  useEffect(() => {
    apiGet("/api/theme")
      .then((data) => {
        if (data?.preset && THEMES.has(data.preset)) {
          setPreset(data.preset);
        }
      })
      .catch(() => {});
  }, [refreshKey]);

  useEffect(() => {
    document.documentElement.dataset.theme = preset;
  }, [preset]);

  return { preset, setPreset };
}
