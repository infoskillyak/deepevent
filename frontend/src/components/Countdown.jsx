import React, { useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

export default function Countdown({ targetISO, tzLabel }) {
  const target = useMemo(() => new Date(targetISO), [targetISO]);
  const [now, setNow] = useState(Date.now());
  const rootRef = useRef(null);
  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const diff = Math.max(0, target.getTime() - now);
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;

  useGSAP(
    () => {
      if (prefersReducedMotion) return;
      gsap.fromTo(
        ".countdown-tile",
        { y: 14, opacity: 0 },
        { y: 0, opacity: 1, stagger: 0.08, duration: 0.6, ease: "power3.out" }
      );
    },
    { scope: rootRef }
  );

  useEffect(() => {
    if (prefersReducedMotion) return;
    gsap.fromTo(
      ".countdown-num",
      { scale: 1 },
      { scale: 1.05, duration: 0.2, yoyo: true, repeat: 1 }
    );
  }, [days, hours, mins, secs, prefersReducedMotion]);

  const done = diff === 0;

  return (
    <div ref={rootRef}>
      <div className="pill">
        <span>Countdown</span>
        <span className="accent">{tzLabel}</span>
      </div>

      {done ? (
        <h2 className="headline">Event is Live</h2>
      ) : (
        <div className="countdown">
          <div className="tile countdown-tile">
            <div className="num countdown-num">{days}</div>
            <div className="label">Days</div>
          </div>
          <div className="tile countdown-tile">
            <div className="num countdown-num">{hours}</div>
            <div className="label">Hours</div>
          </div>
          <div className="tile countdown-tile">
            <div className="num countdown-num">{mins}</div>
            <div className="label">Minutes</div>
          </div>
          <div className="tile countdown-tile">
            <div className="num countdown-num">{secs}</div>
            <div className="label">Seconds</div>
          </div>
        </div>
      )}
    </div>
  );
}
