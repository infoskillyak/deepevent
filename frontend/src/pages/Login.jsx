import React, { useState } from "react";
import { KeyRound, Mail, Shield } from "lucide-react";
import { apiPost } from "../api.js";
import { useTheme } from "../hooks/useTheme.js";
import { useBranding } from "../hooks/useBranding.js";
import { useNavigate } from "react-router-dom";

export default function Login({ audience }) {
  const [email, setEmail] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState(
    audience === "admin" ? "password" : "magic"
  );
  const [rememberDevice, setRememberDevice] = useState(true);
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);
  const [eventOptions, setEventOptions] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState("");
  const branding = useBranding();
  const navigate = useNavigate();
  useTheme();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setStatus(null);
    try {
      if (mode === "password") {
        await apiPost("/api/auth/admin-login", {
          identifier,
          password,
          rememberDevice,
        });
        navigate("/admin", { replace: true });
      } else {
        const res = await apiPost("/api/auth/request-link", {
          email,
          audience,
          rememberDevice,
          event_id: selectedEventId ? Number(selectedEventId) : undefined,
        });
        if (res?.multiple_events) {
          setEventOptions(res.events || []);
          setStatus("Select an event to continue.");
          return;
        }
        if (!res.sent) {
          setStatus("Email not configured. Check server logs for the magic link.");
        } else {
          setStatus("Magic link sent. Check your email.");
          setEventOptions([]);
          setSelectedEventId("");
        }
      }
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="page auth">
      <div className="auth-card">
        {branding?.logo_url && (
          <img className="logo" src={branding.logo_url} alt="Event logo" />
        )}
        <div className="auth-header">
          <Shield size={20} />
          <h2>{audience === "admin" ? "Admin Login" : "Attendee Login"}</h2>
        </div>
        <p className="muted">
          {audience === "admin" && mode === "password"
            ? "Use your admin username or email and password."
            : "Enter your email to receive a secure magic link. No passwords."}
        </p>
        {audience === "admin" && (
          <div className="row">
            <button
              type="button"
              className={`btn ghost ${mode === "password" ? "active" : ""}`}
              onClick={() => setMode("password")}
            >
              Password login
            </button>
            <button
              type="button"
              className={`btn ghost ${mode === "magic" ? "active" : ""}`}
              onClick={() => setMode("magic")}
            >
              Magic link
            </button>
          </div>
        )}
        <form onSubmit={handleSubmit} className="stack">
          {mode === "password" ? (
            <>
              <label className="field">
                <span>Username or email</span>
                <div className="input-wrap">
                  <KeyRound size={16} />
                  <input
                    type="text"
                    value={identifier}
                    placeholder="admin or admin@event.skillyak.com"
                    onChange={(e) => setIdentifier(e.target.value)}
                    required
                  />
                </div>
              </label>
              <label className="field">
                <span>Password</span>
                <div className="input-wrap">
                  <KeyRound size={16} />
                  <input
                    type="password"
                    value={password}
                    placeholder="••••••••"
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
              </label>
            </>
          ) : (
            <label className="field">
              <span>Email address</span>
              <div className="input-wrap">
                <Mail size={16} />
                <input
                  type="email"
                  value={email}
                  placeholder="you@example.com"
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setEventOptions([]);
                    setSelectedEventId("");
                  }}
                  required
                />
              </div>
            </label>
          )}
          {mode === "magic" && eventOptions.length > 0 && (
            <label className="field">
              <span>Select event</span>
              <select
                value={selectedEventId}
                onChange={(e) => setSelectedEventId(e.target.value)}
                required
              >
                <option value="">Choose event</option>
                {eventOptions.map((event) => (
                  <option key={event.event_id} value={event.event_id}>
                    {event.event_name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={rememberDevice}
              onChange={(e) => setRememberDevice(e.target.checked)}
            />
            Remember this device for 30 days
          </label>
          {error && <div className="alert error">{error}</div>}
          {status && <div className="alert">{status}</div>}
          <button className="btn primary" type="submit">
            Send magic link
          </button>
        </form>
      </div>
    </div>
  );
}
