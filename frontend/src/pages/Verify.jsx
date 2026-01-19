import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { apiGet } from "../api.js";
import { useTheme } from "../hooks/useTheme.js";

export default function Verify() {
  const location = useLocation();
  const navigate = useNavigate();
  const [status, setStatus] = useState("Verifying link...");
  useTheme();

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const token = params.get("token");
    const audience = params.get("audience") === "admin" ? "admin" : "person";
    if (!token) {
      setStatus("Invalid link.");
      return;
    }
    apiGet(`/api/auth/verify?token=${token}&audience=${audience}`)
      .then(() => {
        navigate(audience === "admin" ? "/admin" : "/app", { replace: true });
      })
      .catch((err) => setStatus(err.message));
  }, [location.search, navigate]);

  return (
    <div className="page auth">
      <div className="auth-card">
        <h2>Authenticating</h2>
        <p className="muted">{status}</p>
      </div>
    </div>
  );
}
