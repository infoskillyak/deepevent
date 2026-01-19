import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CalendarDays,
  FileText,
  LogOut,
  Ticket,
  Plane,
} from "lucide-react";
import {
  apiGet,
  apiPost,
  apiPut,
  apiUpload,
  apiUploadWithProgress,
  API_BASE,
} from "../../api.js";
import { useAuth } from "../../hooks/useAuth.js";
import { useTheme } from "../../hooks/useTheme.js";
import Countdown from "../../components/Countdown.jsx";
import { useBranding } from "../../hooks/useBranding.js";
import { APP_VERSION } from "../../version.js";

const attendeeTabs = [
  { key: "event", label: "Event", icon: CalendarDays },
  { key: "badge", label: "Badge", icon: Ticket },
  { key: "travel", label: "Travel", icon: Plane },
  { key: "documents", label: "Documents", icon: FileText },
  { key: "logistics", label: "Logistics", icon: Plane },
];

const guestTabs = [
  { key: "event", label: "Event", icon: CalendarDays },
  { key: "badge", label: "Badge", icon: Ticket },
];

export default function AttendeeDashboard() {
  const { auth, loading } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState("event");
  const branding = useBranding(auth?.event?.id);
  useTheme(auth?.event?.id);

  useEffect(() => {
    if (!loading && (!auth || auth.type !== "person")) {
      navigate("/login", { replace: true });
    }
  }, [auth, loading, navigate]);

  if (loading || !auth || auth.type !== "person") {
    return (
      <div className="page center">
        <div className="spinner" />
      </div>
    );
  }

  const tabs = auth.person.personType === "attendee" ? attendeeTabs : guestTabs;

  return (
    <div className="dashboard attendee">
      <aside className="sidebar">
        <div className="brand-block">
          {branding?.logo_url ? (
            <img className="logo mini" src={branding.logo_url} alt="Event logo" />
          ) : (
            <div className="logo mini">JAF</div>
          )}
          <div>
            <h3>Event Portal</h3>
            <p className="muted">{auth.person.personType}</p>
          </div>
        </div>
        <nav className="nav">
          {tabs.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                className={`nav-item ${tab === item.key ? "active" : ""}`}
                onClick={() => setTab(item.key)}
              >
                <Icon size={16} />
                {item.label}
              </button>
            );
          })}
        </nav>
        <button
          className="nav-item ghost"
          onClick={async () => {
            await apiPost("/api/auth/logout");
            navigate("/login", { replace: true });
          }}
        >
          <LogOut size={16} /> Logout
        </button>
        <div className="sidebar-footer">v{APP_VERSION}</div>
      </aside>
      <main className="content">
        {tab === "event" && <EventTab />}
        {tab === "badge" && <BadgeTab />}
        {tab === "travel" && auth.person.personType === "attendee" && (
          <TravelTab />
        )}
        {tab === "documents" && auth.person.personType === "attendee" && (
          <DocumentsTab />
        )}
        {tab === "logistics" && auth.person.personType === "attendee" && (
          <LogisticsTab />
        )}
      </main>
    </div>
  );
}

function EventTab() {
  const [data, setData] = useState(null);
  useEffect(() => {
    apiGet("/api/attendee/event").then(setData);
  }, []);

  return (
    <div className="stack">
      <div className="card">
        <h2>{data?.settings?.event_name || "Event Details"}</h2>
        {data?.settings?.event_start_at && (
          <Countdown
            targetISO={data.settings.event_start_at}
            tzLabel={data.settings.timezone || "Asia/Kolkata"}
          />
        )}
        <div className="grid two">
          <div>
            <h4>Venue</h4>
            <p className="muted">{data?.settings?.venue_address || "TBD"}</p>
          </div>
          <div>
            <h4>Lunch notes</h4>
            <p className="muted">{data?.settings?.lunch_notes || "TBD"}</p>
          </div>
        </div>
      </div>
      <div className="card">
        <h3>Schedule</h3>
        <div className="schedule-list">
          {data?.schedule?.map((item) => (
            <div key={item.id} className="schedule-card">
              <strong>{item.title}</strong>
              <span className="muted">
                {item.day_date} {item.start_time || ""} {item.end_time || ""}
              </span>
              <span className="muted">{item.location || ""}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function BadgeTab() {
  const [badge, setBadge] = useState(null);

  useEffect(() => {
    apiGet("/api/attendee/badge").then(setBadge);
  }, []);

  const scanUrl = useMemo(() => {
    if (!badge?.badge?.qr_token) return null;
    return `${window.location.origin}/scan/${badge.badge.qr_token}`;
  }, [badge]);

  return (
    <div className="card">
      <h2>My Badge</h2>
      {badge && (
        <div className="badge-preview">
          <div>
            <h3>{badge.person.name}</h3>
            <p className="muted">{badge.person.firm || "—"}</p>
            <span className="chip">{badge.person.person_type}</span>
          </div>
          {scanUrl && (
            <a className="btn ghost" href={scanUrl} target="_blank" rel="noreferrer">
              View QR
            </a>
          )}
        </div>
      )}
      <a className="btn primary" href={`${API_BASE}/api/attendee/badge/download`}>
        Download badge PDF
      </a>
    </div>
  );
}

function TravelTab() {
  const [prefs, setPrefs] = useState({
    preferred_datetime: "",
    notes: "",
  });
  const [status, setStatus] = useState(null);

  useEffect(() => {
    apiGet("/api/attendee/travel-preferences").then((data) => {
      if (data) {
        setPrefs({
          preferred_datetime: data.preferred_datetime || "",
          notes: data.notes || "",
        });
      }
    });
  }, []);

  const submit = async () => {
    await apiPut("/api/attendee/travel-preferences", prefs);
    setStatus("Preferences submitted.");
  };

  return (
    <div className="card">
      <h2>Travel Preferences</h2>
      <div className="grid two">
        <input
          type="datetime-local"
          value={formatDateInput(prefs.preferred_datetime)}
          onChange={(e) =>
            setPrefs((p) => ({ ...p, preferred_datetime: e.target.value }))
          }
        />
        <textarea
          placeholder="Notes"
          value={prefs.notes}
          onChange={(e) => setPrefs((p) => ({ ...p, notes: e.target.value }))}
        />
      </div>
      <button className="btn primary" onClick={submit}>
        Submit
      </button>
      {status && <p className="muted">{status}</p>}
    </div>
  );
}

function DocumentsTab() {
  const [docType, setDocType] = useState("Aadhaar");
  const [status, setStatus] = useState(null);
  const [docs, setDocs] = useState([]);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    apiGet("/api/attendee/documents").then(setDocs);
  }, []);

  const upload = async (file) => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("doc_type", docType);
    setProgress(0);
    const res = await apiUploadWithProgress(
      "/api/attendee/documents",
      formData,
      setProgress
    );
    setDocs((prev) => [res, ...prev]);
    setStatus("Uploaded.");
    setTimeout(() => setProgress(0), 1200);
  };

  return (
    <div className="card">
      <h2>Documents</h2>
      <div className="row">
        <select value={docType} onChange={(e) => setDocType(e.target.value)}>
          <option value="Aadhaar">Aadhaar</option>
          <option value="Passport">Passport</option>
          <option value="Driving License">Driving License</option>
        </select>
        <label className="file-field">
          <input type="file" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          Upload document
        </label>
        {progress > 0 && (
          <div className="upload-progress">
            <div className="upload-bar" style={{ width: `${progress}%` }} />
            <span>{progress}%</span>
          </div>
        )}
      </div>
      {status && <p className="muted">{status}</p>}
      <div className="doc-list">
        {docs.map((doc) => (
          <div key={doc.id} className="doc-card">
            <strong>{doc.doc_type}</strong>
            <span className="muted">{doc.file_name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function LogisticsTab() {
  const [data, setData] = useState(null);
  useEffect(() => {
    apiGet("/api/attendee/logistics").then(setData);
  }, []);

  if (!data) {
    return (
      <div className="card">
        <h2>Logistics</h2>
        <p className="muted">Loading logistics...</p>
      </div>
    );
  }

  const statuses = data.statuses || {};
  const transport = data.transport_legs || [];
  const rooms = data.stay_rooms || [];
  const cabs = data.cab_bookings || [];
  const hasAny =
    statuses.transport_status === "assigned" ||
    statuses.stay_status === "assigned" ||
    statuses.cab_status === "assigned";

  if (!hasAny && transport.length === 0 && rooms.length === 0 && cabs.length === 0) {
    return (
      <div className="card">
        <h2>Logistics</h2>
        <p className="muted">No logistics assigned yet.</p>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="card">
        <h2>Transport</h2>
        {statuses.transport_status !== "assigned" ? (
          <p className="muted">Transport not assigned yet.</p>
        ) : (
          <>
            {transport.length === 0 ? (
              <p className="muted">No tickets added yet.</p>
            ) : (
              <div className="entry-list">
                {transport.map((leg) => (
                  <div key={leg.id} className="entry-card">
                    <strong>{leg.mode?.toUpperCase() || "Ticket"}</strong>
                    <div className="grid two">
                      <span className="muted">{leg.carrier || "-"}</span>
                      <span className="muted">{leg.service_number || "-"}</span>
                      <span className="muted">
                        {leg.from_location || "-"} → {leg.to_location || "-"}
                      </span>
                      <span className="muted">{leg.depart_at || "-"}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      <div className="card">
        <h2>Stay</h2>
        {statuses.stay_status !== "assigned" ? (
          <p className="muted">Stay not assigned yet.</p>
        ) : (
          <>
            {rooms.length === 0 ? (
              <p className="muted">No rooms added yet.</p>
            ) : (
              <div className="entry-list">
                {rooms.map((room) => (
                  <div key={room.id} className="entry-card">
                    <strong>{room.hotel_name || "Hotel"}</strong>
                    <div className="grid two">
                      <span className="muted">Room {room.room_number || "-"}</span>
                      <span className="muted">{room.room_type || "-"}</span>
                      <span className="muted">Check-in: {room.check_in || "-"}</span>
                      <span className="muted">Check-out: {room.check_out || "-"}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      <div className="card">
        <h2>Cab</h2>
        {statuses.cab_status !== "assigned" ? (
          <p className="muted">Cab not assigned yet.</p>
        ) : (
          <>
            {cabs.length === 0 ? (
              <p className="muted">No cab bookings added yet.</p>
            ) : (
              <div className="entry-list">
                {cabs.map((cab) => (
                  <div key={cab.id} className="entry-card">
                    <strong>{cab.driver_name || "Cab booking"}</strong>
                    <div className="grid two">
                      <span className="muted">{cab.vehicle_number || "-"}</span>
                      <span className="muted">{cab.vehicle_color || "-"}</span>
                      <span className="muted">{cab.pickup_location || "-"}</span>
                      <span className="muted">{cab.pickup_at || "-"}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function formatDateInput(value) {
  if (!value) return "";
  const date = new Date(value);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
