import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { CalendarDays, ShieldCheck, Ticket } from "lucide-react";
import { apiGet } from "../api.js";
import { useTheme } from "../hooks/useTheme.js";
import Countdown from "../components/Countdown.jsx";
import { APP_VERSION } from "../version.js";

export default function Landing() {
  const [event, setEvent] = useState(null);
  const [branding, setBranding] = useState(null);
  const rootRef = useRef(null);
  useTheme();

  useEffect(() => {
    apiGet("/api/event").then(setEvent).catch(() => setEvent(null));
    apiGet("/api/branding").then(setBranding).catch(() => setBranding(null));
  }, []);

  useGSAP(
    () => {
      const prefersReducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (prefersReducedMotion) return;

      gsap.fromTo(
        ".hero-stagger",
        { y: 18, opacity: 0 },
        { y: 0, opacity: 1, stagger: 0.12, duration: 0.8, ease: "power3.out" }
      );
    },
    { scope: rootRef }
  );

  return (
    <div className="page landing" ref={rootRef}>
      <div className="hero">
        <div className="hero-content">
          <div className="brand-row hero-stagger">
            {branding?.logo_url ? (
              <img className="logo" src={branding.logo_url} alt="Event logo" />
            ) : (
              <div className="logo placeholder">JAF</div>
            )}
            <span className="chip">event.skillyak.com</span>
          </div>
          <h1 className="hero-title hero-stagger">
            {event?.event_name || "Jaipur Architectural Festival"}
          </h1>
          <p className="hero-sub hero-stagger">
            A premium portal for attendees, visitors, and VIP guests. Manage
            check-ins, logistics, and badges in one place.
          </p>
          <div className="hero-actions hero-stagger">
            <Link className="btn primary" to="/login">
              Attendee Login
            </Link>
            <Link className="btn ghost" to="/admin/login">
              Admin Login
            </Link>
          </div>
        </div>
        <div className="hero-panel hero-stagger">
          {event?.event_start_at ? (
            <Countdown
              targetISO={event.event_start_at}
              tzLabel={event.timezone || "Asia/Kolkata"}
            />
          ) : (
            <div className="skeleton">Loading event details...</div>
          )}
        </div>
      </div>

      <div className="grid highlights">
        <div className="card glass">
          <Ticket size={20} />
          <h3>Badge-first Experience</h3>
          <p>Instant QR badge download with secure scanning.</p>
        </div>
        <div className="card glass">
          <CalendarDays size={20} />
          <h3>Event Control Center</h3>
          <p>Live schedules, venue details, and travel preferences.</p>
        </div>
        <div className="card glass">
          <ShieldCheck size={20} />
          <h3>Private Documents</h3>
          <p>Secure ID uploads with admin-only access.</p>
        </div>
      </div>
      <div className="version-tag">Version {APP_VERSION}</div>
    </div>
  );
}
