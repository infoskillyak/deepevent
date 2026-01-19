import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import {
  BadgeCheck,
  CalendarDays,
  FileText,
  LogOut,
  Settings,
  Users,
  QrCode,
  Upload,
} from "lucide-react";
import QRScanner from "qr-scanner";
import {
  apiGet,
  apiPost,
  apiPut,
  apiDelete,
  apiUpload,
  apiUploadWithProgress,
  API_BASE,
} from "../../api.js";
import { useAuth } from "../../hooks/useAuth.js";
import { useTheme } from "../../hooks/useTheme.js";
import { useBranding } from "../../hooks/useBranding.js";
import { APP_VERSION } from "../../version.js";

const sections = [
  { key: "dashboard", label: "Dashboard", icon: BadgeCheck },
  { key: "event", label: "Event", icon: CalendarDays },
  { key: "people", label: "People", icon: Users },
  { key: "scan", label: "Scan", icon: QrCode },
  { key: "reports", label: "Reports", icon: FileText },
  { key: "settings", label: "Settings", icon: Settings },
];

export default function AdminDashboard() {
  const { auth, loading, refresh } = useAuth();
  const navigate = useNavigate();
  const [section, setSection] = useState("dashboard");
  const [focusPersonId, setFocusPersonId] = useState(null);
  const branding = useBranding(auth?.event?.id);
  useTheme(auth?.event?.id);
  const [events, setEvents] = useState([]);
  const [switching, setSwitching] = useState(false);

  useEffect(() => {
    if (!loading && (!auth || auth.type !== "admin")) {
      navigate("/admin/login", { replace: true });
    }
  }, [auth, loading, navigate]);

  useEffect(() => {
    if (auth?.type === "admin") {
      apiGet("/api/admin/events").then(setEvents).catch(() => setEvents([]));
    }
  }, [auth?.type]);

  const handleSwitchEvent = async (eventId) => {
    if (!eventId) return;
    setSwitching(true);
    try {
      await apiPost("/api/admin/events/switch", { event_id: Number(eventId) });
      await refresh();
      apiGet("/api/admin/events").then(setEvents).catch(() => setEvents([]));
      setSection("dashboard");
      setFocusPersonId(null);
    } finally {
      setSwitching(false);
    }
  };

  if (loading || !auth || auth.type !== "admin") {
    return (
      <div className="page center">
        <div className="spinner" />
      </div>
    );
  }

  return (
    <div className="dashboard">
      <aside className="sidebar">
        <div className="brand-block">
          {branding?.logo_url ? (
            <img className="logo mini" src={branding.logo_url} alt="Event logo" />
          ) : (
            <div className="logo mini">JAF</div>
          )}
          <div>
            <h3>Event Portal</h3>
            <p className="muted">Admin</p>
          </div>
        </div>
        <div className="field">
          <span>Active event</span>
          <select
            value={auth?.event?.id || ""}
            onChange={(e) => handleSwitchEvent(e.target.value)}
            disabled={switching}
          >
            <option value="" disabled>
              Select event
            </option>
            {events.map((event) => (
              <option key={event.id} value={event.id}>
                {event.event_name}
              </option>
            ))}
          </select>
        </div>
        <nav className="nav">
          {sections.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                className={`nav-item ${section === item.key ? "active" : ""}`}
                onClick={() => setSection(item.key)}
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
            navigate("/admin/login", { replace: true });
          }}
        >
          <LogOut size={16} /> Logout
        </button>
        <div className="sidebar-footer">v{APP_VERSION}</div>
      </aside>
      <main className="content" key={auth?.event?.id || "no-event"}>
        {section === "dashboard" && (
          <AdminSummary
            onOpenPerson={(id) => {
              setSection("people");
              setFocusPersonId(id);
            }}
          />
        )}
        {section === "event" && (
          <EventPanel
            events={events}
            activeEventId={auth?.event?.id}
            onSwitch={handleSwitchEvent}
            onRefreshEvents={() =>
              apiGet("/api/admin/events")
                .then(setEvents)
                .catch(() => setEvents([]))
            }
          />
        )}
        {section === "people" && (
          <PeoplePanel
            focusPersonId={focusPersonId}
            onFocusHandled={() => setFocusPersonId(null)}
          />
        )}
        {section === "scan" && <ScanPanel />}
        {section === "reports" && <ReportsPanel />}
        {section === "settings" && <SettingsPanel />}
      </main>
    </div>
  );
}

function AdminSummary({ onOpenPerson }) {
  const [data, setData] = useState(null);
  const [drilldown, setDrilldown] = useState(null);
  const [drillItems, setDrillItems] = useState([]);
  const [drillTotal, setDrillTotal] = useState(0);
  const [drillPage, setDrillPage] = useState(1);
  const [drillSearch, setDrillSearch] = useState("");
  const pageSize = 10;

  useEffect(() => {
    apiGet("/api/admin/dashboard").then(setData).catch(() => setData(null));
  }, []);

  useEffect(() => {
    if (!drilldown) return;
    const load = async () => {
      const params = new URLSearchParams({
        category: drilldown.category,
        status: drilldown.status,
        page: String(drillPage),
        pageSize: String(pageSize),
        search: drillSearch,
      });
      const res = await apiGet(`/api/admin/dashboard/attendees?${params}`);
      setDrillItems(res.items || []);
      setDrillTotal(res.total || 0);
    };
    load().catch(() => {
      setDrillItems([]);
      setDrillTotal(0);
    });
  }, [drilldown, drillPage, drillSearch]);

  const openDrilldown = (category, status, title) => {
    setDrilldown({ category, status, title });
    setDrillPage(1);
    setDrillSearch("");
  };

  const toggleStatus = () => {
    if (!drilldown) return;
    if (drilldown.category === "confirmation") {
      setDrilldown((prev) => ({
        ...prev,
        status: prev.status === "confirmed" ? "not_confirmed" : "confirmed",
      }));
    } else {
      setDrilldown((prev) => ({
        ...prev,
        status: prev.status === "assigned" ? "not_assigned" : "assigned",
      }));
    }
    setDrillPage(1);
  };

  const statusLabel = () => {
    if (!drilldown) return "";
    if (drilldown.category === "confirmation") {
      return drilldown.status === "confirmed" ? "Confirmed" : "Not confirmed";
    }
    return drilldown.status === "assigned" ? "Assigned" : "Not assigned";
  };

  return (
    <>
      <div className="grid two">
        <button
          type="button"
          className="card clickable"
          onClick={() => openDrilldown("confirmation", "confirmed", "Confirmed attendees")}
        >
          <h3>Attendees Confirmed</h3>
          <p className="metric">
            {data?.confirmed_attendees ?? 0} / {data?.total_attendees ?? 0}
          </p>
          <span className="muted">View confirmed + not confirmed</span>
        </button>
        <button
          type="button"
          className="card clickable"
          onClick={() => openDrilldown("stay", "assigned", "Stay assignments")}
        >
          <h3>Stay Details Completed</h3>
          <p className="metric">{data?.stay_assigned ?? 0}</p>
          <span className="muted">View assigned + not assigned</span>
        </button>
        <button
          type="button"
          className="card clickable"
          onClick={() => openDrilldown("transport", "assigned", "Transport assignments")}
        >
          <h3>Transport Booked</h3>
          <p className="metric">{data?.transport_assigned ?? data?.flight_booked ?? 0}</p>
          <span className="muted">View assigned + not assigned</span>
        </button>
        <button
          type="button"
          className="card clickable"
          onClick={() => openDrilldown("cab", "assigned", "Cab assignments")}
        >
          <h3>Cabs Assigned</h3>
          <p className="metric">{data?.cab_assigned ?? 0}</p>
          <span className="muted">View assigned + not assigned</span>
        </button>
      </div>

      {drilldown && (
        <div className="modal-backdrop">
          <div className="modal card">
            <div className="card-header">
              <div>
                <h3>{drilldown.title}</h3>
                <p className="muted">
                  {statusLabel()} · {drillTotal} attendees
                </p>
              </div>
              <button
                className="btn ghost"
                type="button"
                onClick={() => setDrilldown(null)}
              >
                Close
              </button>
            </div>
            <div className="card-body">
              <div className="row">
                <input
                  placeholder="Search by name, email, firm"
                  value={drillSearch}
                  onChange={(e) => setDrillSearch(e.target.value)}
                />
                <button className="btn ghost" onClick={() => setDrillPage(1)}>
                  Search
                </button>
                <button className="btn ghost" onClick={toggleStatus}>
                  {drilldown.category === "confirmation"
                    ? drilldown.status === "confirmed"
                      ? "Show not confirmed"
                      : "Show confirmed"
                    : drilldown.status === "assigned"
                    ? "Show not assigned"
                    : "Show assigned"}
                </button>
              </div>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Firm</th>
                      <th>Type</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {drillItems.map((item) => (
                      <tr key={item.event_person_id}>
                        <td>{item.name}</td>
                        <td>{item.email || "-"}</td>
                        <td>{item.firm || "-"}</td>
                        <td>
                          <span className="chip">{item.person_type}</span>
                        </td>
                        <td>
                          <button
                            className="btn ghost"
                            type="button"
                            onClick={() => {
                              onOpenPerson?.(item.event_person_id);
                              setDrilldown(null);
                            }}
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                    {drillItems.length === 0 && (
                      <tr>
                        <td colSpan={5} className="muted">
                          No attendees found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="row">
                <span className="muted">
                  Page {drillPage} of {Math.max(1, Math.ceil(drillTotal / pageSize))}
                </span>
                <div className="row">
                  <button
                    className="btn ghost"
                    type="button"
                    disabled={drillPage <= 1}
                    onClick={() => setDrillPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <button
                    className="btn ghost"
                    type="button"
                    disabled={drillPage >= Math.ceil(drillTotal / pageSize)}
                    onClick={() =>
                      setDrillPage((p) => Math.min(p + 1, Math.ceil(drillTotal / pageSize)))
                    }
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function CollapsibleCard({
  title,
  titleSize = "h3",
  className = "",
  defaultCollapsed = false,
  children,
}) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const TitleTag = titleSize;

  return (
    <div className={`card ${className} ${collapsed ? "collapsed" : ""}`}>
      <div className="card-header">
        <TitleTag>{title}</TitleTag>
        <button
          className="btn ghost collapse-toggle"
          onClick={() => setCollapsed((prev) => !prev)}
          type="button"
        >
          {collapsed ? "Expand" : "Collapse"}
        </button>
      </div>
      {!collapsed && <div className="card-body">{children}</div>}
    </div>
  );
}

function EventPanel({ events, activeEventId, onSwitch, onRefreshEvents }) {
  const [settings, setSettings] = useState(null);
  const [schedule, setSchedule] = useState([]);
  const [status, setStatus] = useState(null);
  const [eventStatus, setEventStatus] = useState(null);
  const [newEvent, setNewEvent] = useState({
    event_name: "",
    event_start_at: "",
    event_end_at: "",
    timezone: "Asia/Kolkata",
  });
  const rootRef = useRef(null);

  useEffect(() => {
    apiGet("/api/admin/event-settings").then(setSettings);
    apiGet("/api/admin/event-schedule").then(setSchedule);
  }, []);

  useGSAP(
    () => {
      const prefersReducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (prefersReducedMotion) return;
      gsap.fromTo(
        ".dash-card",
        { y: 16, opacity: 0 },
        { y: 0, opacity: 1, stagger: 0.08, duration: 0.6, ease: "power3.out" }
      );
    },
    { scope: rootRef }
  );

  const updateSettings = async () => {
    setStatus(null);
    try {
      const res = await apiPut("/api/admin/event-settings", settings);
      setSettings(res);
      setStatus("Saved.");
    } catch (err) {
      setStatus(err.message);
    }
  };

  const updateSchedule = async () => {
    setStatus(null);
    try {
      const res = await apiPut("/api/admin/event-schedule", { items: schedule });
      setSchedule(res);
      setStatus("Schedule updated.");
    } catch (err) {
      setStatus(err.message);
    }
  };

  const createEvent = async () => {
    setEventStatus(null);
    try {
      const created = await apiPost("/api/admin/events", newEvent);
      setEventStatus("Event created.");
      setNewEvent({
        event_name: "",
        event_start_at: "",
        event_end_at: "",
        timezone: "Asia/Kolkata",
      });
      await onRefreshEvents?.();
      if (created?.id) {
        await onSwitch?.(created.id);
      }
    } catch (err) {
      setEventStatus(err.message);
    }
  };

  const makePublic = async (eventId) => {
    setEventStatus(null);
    try {
      await apiPost(`/api/admin/events/${eventId}/activate`);
      setEventStatus("Public event updated.");
      await onRefreshEvents?.();
    } catch (err) {
      setEventStatus(err.message);
    }
  };

  return (
    <div ref={rootRef} className="stack">
      <CollapsibleCard title="Events" titleSize="h2" className="dash-card">
        <div className="stack">
          {events.map((event) => (
            <div key={event.id} className="row between">
              <div>
                <strong>{event.event_name}</strong>
                <div className="muted">
                  {formatDateLabel(event.event_start_at)}
                  {event.is_active ? " · Public" : ""}
                  {event.id === activeEventId ? " · In admin" : ""}
                </div>
              </div>
              <div className="row">
                <button
                  className="btn ghost"
                  onClick={() => onSwitch?.(event.id)}
                >
                  Use in admin
                </button>
                <button
                  className="btn ghost"
                  onClick={() => makePublic(event.id)}
                >
                  Set public
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="divider" />
        <div className="grid two">
          <label className="field">
            <span>New event name</span>
            <input
              value={newEvent.event_name}
              onChange={(e) =>
                setNewEvent((prev) => ({ ...prev, event_name: e.target.value }))
              }
            />
          </label>
          <label className="field">
            <span>Timezone</span>
            <input
              value={newEvent.timezone}
              onChange={(e) =>
                setNewEvent((prev) => ({ ...prev, timezone: e.target.value }))
              }
            />
          </label>
          <label className="field">
            <span>Start date/time</span>
            <input
              type="datetime-local"
              value={newEvent.event_start_at}
              onChange={(e) =>
                setNewEvent((prev) => ({
                  ...prev,
                  event_start_at: e.target.value,
                }))
              }
            />
          </label>
          <label className="field">
            <span>End date/time</span>
            <input
              type="datetime-local"
              value={newEvent.event_end_at}
              onChange={(e) =>
                setNewEvent((prev) => ({
                  ...prev,
                  event_end_at: e.target.value,
                }))
              }
            />
          </label>
        </div>
        <button className="btn primary" onClick={createEvent}>
          Create event
        </button>
        {eventStatus && <p className="muted">{eventStatus}</p>}
      </CollapsibleCard>

      <CollapsibleCard title="Event Settings" titleSize="h2" className="dash-card">
        <div className="grid two">
          <label className="field">
            <span>Event name</span>
            <input
              value={settings?.event_name || ""}
              onChange={(e) =>
                setSettings((s) => ({ ...s, event_name: e.target.value }))
              }
            />
          </label>
          <label className="field">
            <span>Timezone</span>
            <input
              value={settings?.timezone || "Asia/Kolkata"}
              onChange={(e) =>
                setSettings((s) => ({ ...s, timezone: e.target.value }))
              }
            />
          </label>
          <label className="field">
            <span>Event start</span>
            <input
              type="datetime-local"
              value={formatDateInput(settings?.event_start_at)}
              onChange={(e) =>
                setSettings((s) => ({ ...s, event_start_at: e.target.value }))
              }
            />
          </label>
          <label className="field">
            <span>Event end</span>
            <input
              type="datetime-local"
              value={formatDateInput(settings?.event_end_at)}
              onChange={(e) =>
                setSettings((s) => ({ ...s, event_end_at: e.target.value }))
              }
            />
          </label>
          <label className="field full">
            <span>Venue address</span>
            <input
              value={settings?.venue_address || ""}
              onChange={(e) =>
                setSettings((s) => ({ ...s, venue_address: e.target.value }))
              }
            />
          </label>
          <label className="field full">
            <span>Map link</span>
            <input
              value={settings?.venue_map_link || ""}
              onChange={(e) =>
                setSettings((s) => ({ ...s, venue_map_link: e.target.value }))
              }
            />
          </label>
          <label className="field full">
            <span>Lunch notes</span>
            <textarea
              value={settings?.lunch_notes || ""}
              onChange={(e) =>
                setSettings((s) => ({ ...s, lunch_notes: e.target.value }))
              }
            />
          </label>
        </div>
        <button className="btn primary" onClick={updateSettings}>
          Save settings
        </button>
        {status && <p className="muted">{status}</p>}
      </CollapsibleCard>

      <CollapsibleCard title="Schedule" titleSize="h2" className="dash-card">
        <div className="stack">
          {schedule.map((item, index) => (
            <div key={item.id || index} className="schedule-row">
              <input
                type="date"
                value={item.day_date || ""}
                onChange={(e) =>
                  updateScheduleRow(schedule, setSchedule, index, {
                    day_date: e.target.value,
                  })
                }
              />
              <input
                placeholder="Title"
                value={item.title || ""}
                onChange={(e) =>
                  updateScheduleRow(schedule, setSchedule, index, {
                    title: e.target.value,
                  })
                }
              />
              <input
                type="time"
                value={item.start_time || ""}
                onChange={(e) =>
                  updateScheduleRow(schedule, setSchedule, index, {
                    start_time: e.target.value,
                  })
                }
              />
              <input
                type="time"
                value={item.end_time || ""}
                onChange={(e) =>
                  updateScheduleRow(schedule, setSchedule, index, {
                    end_time: e.target.value,
                  })
                }
              />
              <input
                placeholder="Location"
                value={item.location || ""}
                onChange={(e) =>
                  updateScheduleRow(schedule, setSchedule, index, {
                    location: e.target.value,
                  })
                }
              />
              <button
                className="btn ghost"
                onClick={() =>
                  setSchedule((prev) => prev.filter((_, i) => i !== index))
                }
              >
                Remove
              </button>
            </div>
          ))}
          <button
            className="btn ghost"
            onClick={() =>
              setSchedule((prev) => [
                ...prev,
                {
                  day_date: "",
                  title: "",
                  start_time: "",
                  end_time: "",
                  location: "",
                  notes: "",
                },
              ])
            }
          >
            Add schedule row
          </button>
        </div>
        <button className="btn primary" onClick={updateSchedule}>
          Save schedule
        </button>
      </CollapsibleCard>
    </div>
  );
}

function PeoplePanel({ focusPersonId, onFocusHandled }) {
  const [people, setPeople] = useState([]);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    designation: "",
    membership_no: "",
    landline_number: "",
    address: "",
    institute: "",
  });
  const [selected, setSelected] = useState(null);
  const [logisticsSummary, setLogisticsSummary] = useState({
    transport_status: "not_assigned",
    transport_mode: "",
    stay_status: "not_assigned",
    cab_status: "not_assigned",
  });
  const [transportLegs, setTransportLegs] = useState([]);
  const [stayRooms, setStayRooms] = useState([]);
  const [cabBookings, setCabBookings] = useState([]);
  const [transportFiles, setTransportFiles] = useState({});
  const [roomFiles, setRoomFiles] = useState({});
  const [newLeg, setNewLeg] = useState({
    mode: "flight",
    carrier: "",
    service_number: "",
    booking_ref: "",
    pnr: "",
    from_location: "",
    to_location: "",
    depart_at: "",
    arrive_at: "",
    file: null,
  });
  const [newRoom, setNewRoom] = useState({
    hotel_name: "",
    room_number: "",
    room_type: "",
    occupancy: "",
    check_in: "",
    check_out: "",
    booking_ref: "",
    file: null,
  });
  const [newCab, setNewCab] = useState({
    driver_name: "",
    vehicle_number: "",
    vehicle_color: "",
    pickup_at: "",
    pickup_location: "",
    drop_location: "",
    notes: "",
  });
  const [logisticsStatus, setLogisticsStatus] = useState(null);
  const [emailComposeOpen, setEmailComposeOpen] = useState(false);
  const [emailRecipients, setEmailRecipients] = useState([]);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [emailStatus, setEmailStatus] = useState(null);
  const [emailResults, setEmailResults] = useState(null);
  const [importStatus, setImportStatus] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [customFields, setCustomFields] = useState([]);
  const [customValues, setCustomValues] = useState([]);
  const [newFieldName, setNewFieldName] = useState("");
  const [viewMode, setViewMode] = useState("grid");
  const [sortMode, setSortMode] = useState("recent");

  useEffect(() => {
    loadPeople();
    refreshCustomFields();
  }, []);

  useEffect(() => {
    if (logisticsSummary.transport_mode) {
      setNewLeg((prev) =>
        prev.mode === logisticsSummary.transport_mode
          ? prev
          : { ...prev, mode: logisticsSummary.transport_mode }
      );
    }
  }, [logisticsSummary.transport_mode]);

  const loadPeople = async () => {
    const data = await apiGet(
      `/api/admin/people?search=${encodeURIComponent(search)}`
    );
    setPeople(data);
    setSelectedIds([]);
  };

  const sortedPeople = useMemo(() => {
    const list = [...people];
    if (sortMode === "name-asc") {
      list.sort((a, b) =>
        (a.name || "").localeCompare(b.name || "", "en", { sensitivity: "base" })
      );
    } else if (sortMode === "name-desc") {
      list.sort((a, b) =>
        (b.name || "").localeCompare(a.name || "", "en", { sensitivity: "base" })
      );
    }
    return list;
  }, [people, sortMode]);

  const refreshCustomFields = async () => {
    const fields = await apiGet("/api/admin/custom-fields");
    setCustomFields(fields || []);
    if (selected?.id) {
      const values = await apiGet(
        `/api/admin/people/${selected.id}/custom-fields`
      );
      setCustomValues(values || []);
    }
  };

  const createPerson = async () => {
    const res = await apiPost("/api/admin/people", form);
    setPeople((prev) => [res, ...prev]);
    setForm({
      name: "",
      email: "",
      phone: "",
      designation: "",
      membership_no: "",
      landline_number: "",
      address: "",
      institute: "",
    });
  };

  const updatePerson = async () => {
    const res = await apiPut(`/api/admin/people/${selected.id}`, selected);
    setPeople((prev) => prev.map((p) => (p.id === res.id ? res : p)));
    setSelected(res);
  };

  const saveLogistics = async () => {
    if (!selected?.id) return;
    const res = await apiPut(
      `/api/admin/people/${selected.id}/logistics`,
      logisticsSummary
    );
    setLogisticsSummary((prev) => ({ ...prev, ...res }));
    setLogisticsStatus("Logistics status saved.");
    setTimeout(() => setLogisticsStatus(null), 1500);
  };

  const handleImport = async (file) => {
    const formData = new FormData();
    formData.append("file", file);
    const res = await apiUpload("/api/admin/people/import", formData);
    setImportStatus(`Created ${res.created}, updated ${res.updated}.`);
    loadPeople();
  };

  const onSelect = (person) => {
    setSelected(person);
    setLogisticsStatus(null);
    apiGet(`/api/admin/people/${person.id}/logistics`)
      .then((data) => {
        setLogisticsSummary({
          transport_status: data?.statuses?.transport_status || "not_assigned",
          transport_mode: data?.statuses?.transport_mode || "",
          stay_status: data?.statuses?.stay_status || "not_assigned",
          cab_status: data?.statuses?.cab_status || "not_assigned",
        });
        setTransportLegs(data?.transport_legs || []);
        setStayRooms(data?.stay_rooms || []);
        setCabBookings(data?.cab_bookings || []);
      })
      .catch(() => {
        setLogisticsSummary({
          transport_status: "not_assigned",
          transport_mode: "",
          stay_status: "not_assigned",
          cab_status: "not_assigned",
        });
        setTransportLegs([]);
        setStayRooms([]);
        setCabBookings([]);
      });
    apiGet(`/api/admin/people/${person.id}/custom-fields`)
      .then((data) => setCustomValues(data || []))
      .catch(() => setCustomValues([]));
  };

  const openEmailCompose = (recipients) => {
    if (!recipients.length) {
      setEmailStatus("Select at least one attendee.");
      return;
    }
    const missing = recipients.filter((r) => !r.email);
    if (missing.length) {
      setEmailStatus("All recipients must have an email address.");
      return;
    }
    if (recipients.length > 30) {
      setEmailStatus(
        "You can send to a maximum of 30 attendees at a time. Please reduce selection."
      );
      return;
    }
    setEmailRecipients(recipients);
    setEmailSubject("");
    setEmailBody("");
    setEmailResults(null);
    setEmailStatus(null);
    setEmailComposeOpen(true);
  };

  const openEmailForSelection = () => {
    const recipients = people.filter((p) => selectedIds.includes(p.id));
    openEmailCompose(recipients);
  };

  const openEmailForPerson = () => {
    if (!selected) return;
    openEmailCompose([
      {
        id: selected.id,
        name: selected.name,
        email: selected.email,
      },
    ]);
  };

  const sendEmail = async () => {
    if (!emailRecipients.length) {
      setEmailStatus("Select at least one attendee.");
      return;
    }
    if (emailRecipients.length > 30) {
      setEmailStatus(
        "You can send to a maximum of 30 attendees at a time. Please reduce selection."
      );
      return;
    }
    if (!emailSubject.trim() || !emailBody.trim()) {
      setEmailStatus("Subject and body are required.");
      return;
    }
    setEmailStatus("Sending...");
    try {
      const res = await apiPost("/api/admin/emails/send", {
        recipient_ids: emailRecipients.map((r) => r.id),
        subject: emailSubject.trim(),
        body: emailBody.trim(),
      });
      setEmailResults(res);
      setEmailStatus(
        `Sent to ${res.sent} recipients; failed for ${res.failed} recipients.`
      );
    } catch (err) {
      setEmailStatus(err.message);
    }
  };

  const addTransportLeg = async () => {
    if (!selected?.id) return;
    if (logisticsSummary.transport_status !== "assigned") {
      setLogisticsStatus("Set transport to assigned before adding tickets.");
      return;
    }
    if (!newLeg.file && (!newLeg.from_location || !newLeg.to_location || !newLeg.depart_at)) {
      setLogisticsStatus(
        "Provide from, to, and depart time or upload a ticket file."
      );
      return;
    }
    try {
      const hadFile = Boolean(newLeg.file);
      const formData = new FormData();
      Object.entries(newLeg).forEach(([key, value]) => {
        if (key === "file") return;
        if (value) formData.append(key, value);
      });
      if (newLeg.file) formData.append("file", newLeg.file);
      const res = await apiUpload(
        `/api/admin/people/${selected.id}/transport-legs`,
        formData
      );
      setTransportLegs((prev) => [...prev, res]);
      setLogisticsSummary((prev) => ({
        ...prev,
        transport_status: "assigned",
        transport_mode: res.mode || prev.transport_mode,
      }));
      setNewLeg({
        mode: logisticsSummary.transport_mode || "flight",
        carrier: "",
        service_number: "",
        booking_ref: "",
        pnr: "",
        from_location: "",
        to_location: "",
        depart_at: "",
        arrive_at: "",
        file: null,
      });
      if (hadFile) {
        await scanTransportLeg(res.id);
      } else {
        setLogisticsStatus(null);
      }
    } catch (err) {
      setLogisticsStatus(err.message);
    }
  };

  const saveTransportLeg = async (legId) => {
    const leg = transportLegs.find((item) => item.id === legId);
    if (!leg) return;
    const file = transportFiles[legId];
    const payload = {
      mode: leg.mode,
      carrier: leg.carrier,
      service_number: leg.service_number,
      booking_ref: leg.booking_ref,
      pnr: leg.pnr,
      from_location: leg.from_location,
      to_location: leg.to_location,
      depart_at: leg.depart_at,
      arrive_at: leg.arrive_at,
    };
    try {
      let res;
      if (file) {
        const formData = new FormData();
        Object.entries(payload).forEach(([key, value]) => {
          if (value) formData.append(key, value);
        });
        formData.append("file", file);
        res = await apiUpload(
          `/api/admin/transport-legs/${legId}`,
          formData,
          "PUT"
        );
        setTransportFiles((prev) => {
          const next = { ...prev };
          delete next[legId];
          return next;
        });
      } else {
        res = await apiPut(`/api/admin/transport-legs/${legId}`, payload);
      }
      setTransportLegs((prev) =>
        prev.map((item) => (item.id === legId ? res : item))
      );
      setLogisticsStatus(null);
    } catch (err) {
      setLogisticsStatus(err.message);
    }
  };

  const scanTransportLeg = async (legId) => {
    setLogisticsStatus("Scanning ticket...");
    try {
      const res = await apiPost(`/api/admin/transport-legs/${legId}/scan-ticket`, {});
      const suggestion = res?.fields?.transport_leg || null;
      if (suggestion) {
        setTransportLegs((prev) =>
          prev.map((item) => {
            if (item.id !== legId) return item;
            return {
              ...item,
              carrier: item.carrier || suggestion.carrier || "",
              service_number: item.service_number || suggestion.service_number || "",
              booking_ref: item.booking_ref || suggestion.booking_ref || "",
              pnr: item.pnr || suggestion.pnr || "",
              from_location: item.from_location || suggestion.from_location || "",
              to_location: item.to_location || suggestion.to_location || "",
              depart_at: item.depart_at || suggestion.depart_at || item.depart_at,
              arrive_at: item.arrive_at || suggestion.arrive_at || item.arrive_at,
            };
          })
        );
        setLogisticsStatus("Scan complete. Review and click Save.");
      } else {
        setLogisticsStatus("Scan complete. No structured fields detected.");
      }
    } catch (err) {
      setLogisticsStatus(err.message);
    }
  };

  const deleteTransportLeg = async (legId) => {
    try {
      await apiDelete(`/api/admin/transport-legs/${legId}`);
      setTransportLegs((prev) => prev.filter((item) => item.id !== legId));
    } catch (err) {
      setLogisticsStatus(err.message);
    }
  };

  const addStayRoom = async () => {
    if (!selected?.id) return;
    if (logisticsSummary.stay_status !== "assigned") {
      setLogisticsStatus("Set stay to assigned before adding rooms.");
      return;
    }
    if (!newRoom.file && (!newRoom.hotel_name || !newRoom.check_in || !newRoom.check_out)) {
      setLogisticsStatus(
        "Provide hotel name and check-in/out dates or upload confirmation."
      );
      return;
    }
    try {
      const formData = new FormData();
      Object.entries(newRoom).forEach(([key, value]) => {
        if (key === "file") return;
        if (value) formData.append(key, value);
      });
      if (newRoom.file) formData.append("file", newRoom.file);
      const res = await apiUpload(
        `/api/admin/people/${selected.id}/stay-rooms`,
        formData
      );
      setStayRooms((prev) => [...prev, res]);
      setLogisticsSummary((prev) => ({ ...prev, stay_status: "assigned" }));
      setNewRoom({
        hotel_name: "",
        room_number: "",
        room_type: "",
        occupancy: "",
        check_in: "",
        check_out: "",
        booking_ref: "",
        file: null,
      });
      setLogisticsStatus(null);
    } catch (err) {
      setLogisticsStatus(err.message);
    }
  };

  const saveStayRoom = async (roomId) => {
    const room = stayRooms.find((item) => item.id === roomId);
    if (!room) return;
    const file = roomFiles[roomId];
    const payload = {
      hotel_name: room.hotel_name,
      room_number: room.room_number,
      room_type: room.room_type,
      occupancy: room.occupancy,
      check_in: room.check_in,
      check_out: room.check_out,
      booking_ref: room.booking_ref,
    };
    try {
      let res;
      if (file) {
        const formData = new FormData();
        Object.entries(payload).forEach(([key, value]) => {
          if (value) formData.append(key, value);
        });
        formData.append("file", file);
        res = await apiUpload(`/api/admin/stay-rooms/${roomId}`, formData, "PUT");
        setRoomFiles((prev) => {
          const next = { ...prev };
          delete next[roomId];
          return next;
        });
      } else {
        res = await apiPut(`/api/admin/stay-rooms/${roomId}`, payload);
      }
      setStayRooms((prev) => prev.map((item) => (item.id === roomId ? res : item)));
      setLogisticsStatus(null);
    } catch (err) {
      setLogisticsStatus(err.message);
    }
  };

  const deleteStayRoom = async (roomId) => {
    try {
      await apiDelete(`/api/admin/stay-rooms/${roomId}`);
      setStayRooms((prev) => prev.filter((item) => item.id !== roomId));
    } catch (err) {
      setLogisticsStatus(err.message);
    }
  };

  const addCab = async () => {
    if (!selected?.id) return;
    if (logisticsSummary.cab_status !== "assigned") {
      setLogisticsStatus("Set cab to assigned before adding bookings.");
      return;
    }
    if (!newCab.driver_name || !newCab.pickup_at || !newCab.pickup_location) {
      setLogisticsStatus("Driver, pickup time, and pickup location are required.");
      return;
    }
    try {
      const res = await apiPost(`/api/admin/people/${selected.id}/cabs`, newCab);
      setCabBookings((prev) => [...prev, res]);
      setLogisticsSummary((prev) => ({ ...prev, cab_status: "assigned" }));
      setNewCab({
        driver_name: "",
        vehicle_number: "",
        vehicle_color: "",
        pickup_at: "",
        pickup_location: "",
        drop_location: "",
        notes: "",
      });
      setLogisticsStatus(null);
    } catch (err) {
      setLogisticsStatus(err.message);
    }
  };

  const saveCab = async (cabId) => {
    const cab = cabBookings.find((item) => item.id === cabId);
    if (!cab) return;
    const payload = {
      driver_name: cab.driver_name,
      vehicle_number: cab.vehicle_number,
      vehicle_color: cab.vehicle_color,
      pickup_at: cab.pickup_at,
      pickup_location: cab.pickup_location,
      drop_location: cab.drop_location,
      notes: cab.notes,
    };
    try {
      const res = await apiPut(`/api/admin/cabs/${cabId}`, payload);
      setCabBookings((prev) =>
        prev.map((item) => (item.id === cabId ? res : item))
      );
      setLogisticsStatus(null);
    } catch (err) {
      setLogisticsStatus(err.message);
    }
  };

  const deleteCab = async (cabId) => {
    try {
      await apiDelete(`/api/admin/cabs/${cabId}`);
      setCabBookings((prev) => prev.filter((item) => item.id !== cabId));
    } catch (err) {
      setLogisticsStatus(err.message);
    }
  };

  useEffect(() => {
    if (!focusPersonId || people.length === 0) return;
    const match = people.find((p) => p.id === focusPersonId);
    if (match) {
      onSelect(match);
      onFocusHandled?.();
    }
  }, [focusPersonId, people]);

  return (
    <div className="stack">
      <CollapsibleCard title="People" titleSize="h2">
        <div className="grid two">
          <input
            placeholder="Search by name, email, phone"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button className="btn ghost" onClick={loadPeople}>
            Search
          </button>
        </div>
        <div className="row">
          <div className="row">
            <button
              className={`btn ghost ${viewMode === "grid" ? "active" : ""}`}
              onClick={() => setViewMode("grid")}
            >
              Grid view
            </button>
            <button
              className={`btn ghost ${viewMode === "list" ? "active" : ""}`}
              onClick={() => setViewMode("list")}
            >
              List view
            </button>
          </div>
          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value)}
          >
            <option value="recent">Recently added</option>
            <option value="name-asc">Name A-Z</option>
            <option value="name-desc">Name Z-A</option>
          </select>
        </div>
        <div className="row">
          <button
            className="btn ghost"
            onClick={async () => {
              await apiPost("/api/admin/people/bulk-portal-access", {
                ids: selectedIds,
                enabled: true,
              });
              loadPeople();
            }}
          >
            Enable portal access
          </button>
          <button
            className="btn ghost"
            onClick={async () => {
              await apiPost("/api/admin/people/bulk-portal-access", {
                ids: selectedIds,
                enabled: false,
              });
              loadPeople();
            }}
          >
            Disable portal access
          </button>
          <button
            className="btn ghost"
            onClick={openEmailForSelection}
            disabled={selectedIds.length === 0}
          >
            Send email ({selectedIds.length || 0})
          </button>
        </div>
        {emailStatus && !emailComposeOpen && <p className="muted">{emailStatus}</p>}
        <div className={`people-grid ${viewMode}`}>
          {sortedPeople.map((person) => (
            <button
              key={person.id}
              className={`person-card ${
                selected?.id === person.id ? "active" : ""
              }`}
              onClick={() => onSelect(person)}
            >
              <div>
                <strong>{person.name}</strong>
                <div className="muted">{person.email || "No email"}</div>
              </div>
              <div className="row">
                <input
                  type="checkbox"
                  checked={selectedIds.includes(person.id)}
                  onChange={(e) => {
                    e.stopPropagation();
                    setSelectedIds((prev) =>
                      prev.includes(person.id)
                        ? prev.filter((id) => id !== person.id)
                        : [...prev, person.id]
                    );
                  }}
                />
                <span className="chip">{person.person_type}</span>
              </div>
            </button>
          ))}
        </div>
      </CollapsibleCard>

      <CollapsibleCard title="Add person" titleSize="h3">
        <div className="grid two">
          <input
            placeholder="Name"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
          <input
            placeholder="Email"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
          />
          <input
            placeholder="Mobile number"
            value={form.phone}
            onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
          />
          <input
            placeholder="Position / Designation"
            value={form.designation}
            onChange={(e) =>
              setForm((f) => ({ ...f, designation: e.target.value }))
            }
          />
          <input
            placeholder="Membership No."
            value={form.membership_no}
            onChange={(e) =>
              setForm((f) => ({ ...f, membership_no: e.target.value }))
            }
          />
          <input
            placeholder="Landline number"
            value={form.landline_number}
            onChange={(e) =>
              setForm((f) => ({ ...f, landline_number: e.target.value }))
            }
          />
          <input
            placeholder="Address"
            value={form.address}
            onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
          />
          <input
            placeholder="Institute"
            value={form.institute}
            onChange={(e) =>
              setForm((f) => ({ ...f, institute: e.target.value }))
            }
          />
        </div>
        <button className="btn primary" onClick={createPerson}>
          Create
        </button>
      </CollapsibleCard>

      <CollapsibleCard title="Import attendees (CSV/Excel)" titleSize="h3">
        <a className="btn ghost" href={`${API_BASE}/api/admin/people/template`}>
          Download template
        </a>
        <label className="file-field">
          <Upload size={16} />
          <input
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={(e) => e.target.files?.[0] && handleImport(e.target.files[0])}
          />
          Upload file
        </label>
        {importStatus && <p className="muted">{importStatus}</p>}
      </CollapsibleCard>

      {selected && (
        <CollapsibleCard title="Edit person" titleSize="h3">
          <div className="grid two">
            <CollapsibleCard
              title="Contact"
              titleSize="h4"
              className="subcard contact-card"
            >
              <div className="stack">
                <input
                  placeholder="Name"
                  value={selected.name || ""}
                  onChange={(e) =>
                    setSelected((p) => ({ ...p, name: e.target.value }))
                  }
                />
                <input
                  placeholder="Email"
                  value={selected.email || ""}
                  onChange={(e) =>
                    setSelected((p) => ({ ...p, email: e.target.value }))
                  }
                />
                <input
                  placeholder="Mobile number"
                  value={selected.phone || ""}
                  onChange={(e) =>
                    setSelected((p) => ({ ...p, phone: e.target.value }))
                  }
                />
                <input
                  placeholder="Landline number"
                  value={selected.landline_number || ""}
                  onChange={(e) =>
                    setSelected((p) => ({ ...p, landline_number: e.target.value }))
                  }
                />
                <input
                  placeholder="Address"
                  value={selected.address || ""}
                  onChange={(e) =>
                    setSelected((p) => ({ ...p, address: e.target.value }))
                  }
                />
                <input
                  placeholder="Institute"
                  value={selected.institute || ""}
                  onChange={(e) =>
                    setSelected((p) => ({ ...p, institute: e.target.value }))
                  }
                />
                <input
                  placeholder="Firm"
                  value={selected.firm || ""}
                  onChange={(e) =>
                    setSelected((p) => ({ ...p, firm: e.target.value }))
                  }
                />
                <input
                  placeholder="Position / Designation"
                  value={selected.designation || ""}
                  onChange={(e) =>
                    setSelected((p) => ({ ...p, designation: e.target.value }))
                  }
                />
                <input
                  placeholder="Membership No."
                  value={selected.membership_no || ""}
                  onChange={(e) =>
                    setSelected((p) => ({ ...p, membership_no: e.target.value }))
                  }
                />
                <label className="check">
                  <input
                    type="checkbox"
                    checked={selected.participation_confirmed || false}
                    onChange={(e) =>
                      setSelected((p) => ({
                        ...p,
                        participation_confirmed: e.target.checked,
                      }))
                    }
                  />
                  Participation confirmed
                </label>
                <select
                  value={selected.person_type || "attendee"}
                  onChange={(e) =>
                    setSelected((p) => ({ ...p, person_type: e.target.value }))
                  }
                >
                  <option value="attendee">Attendee</option>
                  <option value="guest">Guest</option>
                  <option value="visitor">Visitor</option>
                  <option value="vip">VIP</option>
                </select>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={selected.portal_access_enabled || false}
                    onChange={(e) =>
                      setSelected((p) => ({
                        ...p,
                        portal_access_enabled: e.target.checked,
                      }))
                    }
                  />
                  Portal access enabled
                </label>
              </div>
            </CollapsibleCard>
            <CollapsibleCard
              title="Transport"
              titleSize="h4"
              className="subcard transport-card"
            >
              <div className="stack">
                <select
                  value={logisticsSummary.transport_status || "not_assigned"}
                  onChange={(e) =>
                    setLogisticsSummary((l) => ({
                      ...l,
                      transport_status: e.target.value,
                    }))
                  }
                >
                  <option value="not_assigned">Transport not assigned</option>
                  <option value="assigned">Transport assigned</option>
                </select>
                {logisticsSummary.transport_status !== "assigned" ? (
                  <p className="muted">Transport details are hidden until assigned.</p>
                ) : (
                  <>
                    <select
                      value={logisticsSummary.transport_mode || ""}
                      onChange={(e) =>
                        setLogisticsSummary((l) => ({
                          ...l,
                          transport_mode: e.target.value,
                        }))
                      }
                    >
                      <option value="" disabled>
                        Select transport mode
                      </option>
                      <option value="flight">Flight</option>
                      <option value="train">Train</option>
                      <option value="bus">Bus</option>
                      <option value="cab">Cab</option>
                    </select>
                    <div className="entry-list">
                      {transportLegs.map((leg) => (
                        <div key={leg.id} className="entry-card">
                          <div className="entry-grid">
                            <select
                              value={leg.mode || "flight"}
                              onChange={(e) =>
                                setTransportLegs((prev) =>
                                  prev.map((item) =>
                                    item.id === leg.id
                                      ? { ...item, mode: e.target.value }
                                      : item
                                  )
                                )
                              }
                            >
                              <option value="flight">Flight</option>
                              <option value="train">Train</option>
                              <option value="bus">Bus</option>
                              <option value="cab">Cab</option>
                            </select>
                            <input
                              placeholder="Carrier"
                              value={leg.carrier || ""}
                              onChange={(e) =>
                                setTransportLegs((prev) =>
                                  prev.map((item) =>
                                    item.id === leg.id
                                      ? { ...item, carrier: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                            <input
                              placeholder="Service number"
                              value={leg.service_number || ""}
                              onChange={(e) =>
                                setTransportLegs((prev) =>
                                  prev.map((item) =>
                                    item.id === leg.id
                                      ? { ...item, service_number: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                            <input
                              placeholder="Booking ref"
                              value={leg.booking_ref || ""}
                              onChange={(e) =>
                                setTransportLegs((prev) =>
                                  prev.map((item) =>
                                    item.id === leg.id
                                      ? { ...item, booking_ref: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                            <input
                              placeholder="PNR"
                              value={leg.pnr || ""}
                              onChange={(e) =>
                                setTransportLegs((prev) =>
                                  prev.map((item) =>
                                    item.id === leg.id
                                      ? { ...item, pnr: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                            <input
                              placeholder="From"
                              value={leg.from_location || ""}
                              onChange={(e) =>
                                setTransportLegs((prev) =>
                                  prev.map((item) =>
                                    item.id === leg.id
                                      ? { ...item, from_location: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                            <input
                              placeholder="To"
                              value={leg.to_location || ""}
                              onChange={(e) =>
                                setTransportLegs((prev) =>
                                  prev.map((item) =>
                                    item.id === leg.id
                                      ? { ...item, to_location: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                            <input
                              type="datetime-local"
                              value={formatDateInput(leg.depart_at)}
                              onChange={(e) =>
                                setTransportLegs((prev) =>
                                  prev.map((item) =>
                                    item.id === leg.id
                                      ? { ...item, depart_at: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                            <input
                              type="datetime-local"
                              value={formatDateInput(leg.arrive_at)}
                              onChange={(e) =>
                                setTransportLegs((prev) =>
                                  prev.map((item) =>
                                    item.id === leg.id
                                      ? { ...item, arrive_at: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                          </div>
                          <div className="row entry-actions">
                            {leg.ticket_file_name ? (
                              <a
                                className="btn ghost"
                                href={`${API_BASE}/api/admin/transport-legs/${leg.id}/ticket`}
                              >
                                Download ticket
                              </a>
                            ) : (
                              <span className="muted">No ticket file</span>
                            )}
                            {leg.ticket_file_name && (
                              <button
                                className="btn ghost"
                                type="button"
                                onClick={() => scanTransportLeg(leg.id)}
                              >
                                Scan ticket
                              </button>
                            )}
                            <label className="file-field small">
                              <input
                                type="file"
                                onChange={(e) =>
                                  setTransportFiles((prev) => ({
                                    ...prev,
                                    [leg.id]: e.target.files?.[0] || null,
                                  }))
                                }
                              />
                              Replace file
                            </label>
                            <button
                              className="btn ghost"
                              onClick={() => saveTransportLeg(leg.id)}
                              type="button"
                            >
                              Save
                            </button>
                            <button
                              className="btn ghost"
                              onClick={() => deleteTransportLeg(leg.id)}
                              type="button"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="entry-card dashed">
                      <h5>Add ticket / leg</h5>
                      <div className="entry-grid">
                        <select
                          value={newLeg.mode}
                          onChange={(e) =>
                            setNewLeg((prev) => ({ ...prev, mode: e.target.value }))
                          }
                        >
                          <option value="flight">Flight</option>
                          <option value="train">Train</option>
                          <option value="bus">Bus</option>
                          <option value="cab">Cab</option>
                        </select>
                        <input
                          placeholder="Carrier"
                          value={newLeg.carrier}
                          onChange={(e) =>
                            setNewLeg((prev) => ({ ...prev, carrier: e.target.value }))
                          }
                        />
                        <input
                          placeholder="Service number"
                          value={newLeg.service_number}
                          onChange={(e) =>
                            setNewLeg((prev) => ({
                              ...prev,
                              service_number: e.target.value,
                            }))
                          }
                        />
                        <input
                          placeholder="Booking ref"
                          value={newLeg.booking_ref}
                          onChange={(e) =>
                            setNewLeg((prev) => ({
                              ...prev,
                              booking_ref: e.target.value,
                            }))
                          }
                        />
                        <input
                          placeholder="PNR"
                          value={newLeg.pnr}
                          onChange={(e) =>
                            setNewLeg((prev) => ({ ...prev, pnr: e.target.value }))
                          }
                        />
                        <input
                          placeholder="From"
                          value={newLeg.from_location}
                          onChange={(e) =>
                            setNewLeg((prev) => ({
                              ...prev,
                              from_location: e.target.value,
                            }))
                          }
                        />
                        <input
                          placeholder="To"
                          value={newLeg.to_location}
                          onChange={(e) =>
                            setNewLeg((prev) => ({
                              ...prev,
                              to_location: e.target.value,
                            }))
                          }
                        />
                        <input
                          type="datetime-local"
                          value={newLeg.depart_at}
                          onChange={(e) =>
                            setNewLeg((prev) => ({
                              ...prev,
                              depart_at: e.target.value,
                            }))
                          }
                        />
                        <input
                          type="datetime-local"
                          value={newLeg.arrive_at}
                          onChange={(e) =>
                            setNewLeg((prev) => ({
                              ...prev,
                              arrive_at: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className="row entry-actions">
                        <label className="file-field small">
                          <input
                            type="file"
                            onChange={(e) =>
                              setNewLeg((prev) => ({
                                ...prev,
                                file: e.target.files?.[0] || null,
                              }))
                            }
                          />
                          Upload ticket
                        </label>
                        <button className="btn ghost" onClick={addTransportLeg} type="button">
                          Add ticket / leg
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </CollapsibleCard>
            <CollapsibleCard title="Stay" titleSize="h4" className="subcard stay-card">
              <div className="stack">
                <select
                  value={logisticsSummary.stay_status || "not_assigned"}
                  onChange={(e) =>
                    setLogisticsSummary((l) => ({ ...l, stay_status: e.target.value }))
                  }
                >
                  <option value="not_assigned">Stay not assigned</option>
                  <option value="assigned">Stay assigned</option>
                </select>
                {logisticsSummary.stay_status !== "assigned" ? (
                  <p className="muted">Stay details are hidden until assigned.</p>
                ) : (
                  <>
                    <select
                      value={selected.occupancy_preference || "single"}
                      onChange={(e) =>
                        setSelected((p) => ({
                          ...p,
                          occupancy_preference: e.target.value,
                        }))
                      }
                    >
                      <option value="single">Single</option>
                      <option value="double">Double</option>
                    </select>
                    <input
                      placeholder="Roommate ID"
                      value={selected.roommate_person_id || ""}
                      onChange={(e) =>
                        setSelected((p) => ({
                          ...p,
                          roommate_person_id: e.target.value,
                        }))
                      }
                    />
                    <div className="entry-list">
                      {stayRooms.map((room) => (
                        <div key={room.id} className="entry-card">
                          <div className="entry-grid">
                            <input
                              placeholder="Hotel name"
                              value={room.hotel_name || ""}
                              onChange={(e) =>
                                setStayRooms((prev) =>
                                  prev.map((item) =>
                                    item.id === room.id
                                      ? { ...item, hotel_name: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                            <input
                              placeholder="Room number"
                              value={room.room_number || ""}
                              onChange={(e) =>
                                setStayRooms((prev) =>
                                  prev.map((item) =>
                                    item.id === room.id
                                      ? { ...item, room_number: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                            <input
                              placeholder="Room type"
                              value={room.room_type || ""}
                              onChange={(e) =>
                                setStayRooms((prev) =>
                                  prev.map((item) =>
                                    item.id === room.id
                                      ? { ...item, room_type: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                            <input
                              placeholder="Occupancy"
                              value={room.occupancy || ""}
                              onChange={(e) =>
                                setStayRooms((prev) =>
                                  prev.map((item) =>
                                    item.id === room.id
                                      ? { ...item, occupancy: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                            <input
                              type="date"
                              value={formatDateOnly(room.check_in)}
                              onChange={(e) =>
                                setStayRooms((prev) =>
                                  prev.map((item) =>
                                    item.id === room.id
                                      ? { ...item, check_in: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                            <input
                              type="date"
                              value={formatDateOnly(room.check_out)}
                              onChange={(e) =>
                                setStayRooms((prev) =>
                                  prev.map((item) =>
                                    item.id === room.id
                                      ? { ...item, check_out: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                            <input
                              placeholder="Booking ref"
                              value={room.booking_ref || ""}
                              onChange={(e) =>
                                setStayRooms((prev) =>
                                  prev.map((item) =>
                                    item.id === room.id
                                      ? { ...item, booking_ref: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                          </div>
                          <div className="row entry-actions">
                            {room.confirmation_file_name ? (
                              <a
                                className="btn ghost"
                                href={`${API_BASE}/api/admin/stay-rooms/${room.id}/confirmation`}
                              >
                                Download confirmation
                              </a>
                            ) : (
                              <span className="muted">No confirmation file</span>
                            )}
                            <label className="file-field small">
                              <input
                                type="file"
                                onChange={(e) =>
                                  setRoomFiles((prev) => ({
                                    ...prev,
                                    [room.id]: e.target.files?.[0] || null,
                                  }))
                                }
                              />
                              Replace file
                            </label>
                            <button
                              className="btn ghost"
                              onClick={() => saveStayRoom(room.id)}
                              type="button"
                            >
                              Save
                            </button>
                            <button
                              className="btn ghost"
                              onClick={() => deleteStayRoom(room.id)}
                              type="button"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="entry-card dashed">
                      <h5>Add room</h5>
                      <div className="entry-grid">
                        <input
                          placeholder="Hotel name"
                          value={newRoom.hotel_name}
                          onChange={(e) =>
                            setNewRoom((prev) => ({ ...prev, hotel_name: e.target.value }))
                          }
                        />
                        <input
                          placeholder="Room number"
                          value={newRoom.room_number}
                          onChange={(e) =>
                            setNewRoom((prev) => ({
                              ...prev,
                              room_number: e.target.value,
                            }))
                          }
                        />
                        <input
                          placeholder="Room type"
                          value={newRoom.room_type}
                          onChange={(e) =>
                            setNewRoom((prev) => ({ ...prev, room_type: e.target.value }))
                          }
                        />
                        <input
                          placeholder="Occupancy"
                          value={newRoom.occupancy}
                          onChange={(e) =>
                            setNewRoom((prev) => ({ ...prev, occupancy: e.target.value }))
                          }
                        />
                        <input
                          type="date"
                          value={newRoom.check_in}
                          onChange={(e) =>
                            setNewRoom((prev) => ({ ...prev, check_in: e.target.value }))
                          }
                        />
                        <input
                          type="date"
                          value={newRoom.check_out}
                          onChange={(e) =>
                            setNewRoom((prev) => ({ ...prev, check_out: e.target.value }))
                          }
                        />
                        <input
                          placeholder="Booking ref"
                          value={newRoom.booking_ref}
                          onChange={(e) =>
                            setNewRoom((prev) => ({ ...prev, booking_ref: e.target.value }))
                          }
                        />
                      </div>
                      <div className="row entry-actions">
                        <label className="file-field small">
                          <input
                            type="file"
                            onChange={(e) =>
                              setNewRoom((prev) => ({
                                ...prev,
                                file: e.target.files?.[0] || null,
                              }))
                            }
                          />
                          Upload confirmation
                        </label>
                        <button className="btn ghost" onClick={addStayRoom} type="button">
                          Add room
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </CollapsibleCard>
            <CollapsibleCard title="Cab" titleSize="h4" className="subcard cab-card">
              <div className="stack">
                <select
                  value={logisticsSummary.cab_status || "not_assigned"}
                  onChange={(e) =>
                    setLogisticsSummary((l) => ({ ...l, cab_status: e.target.value }))
                  }
                >
                  <option value="not_assigned">Cab not assigned</option>
                  <option value="assigned">Cab assigned</option>
                </select>
                {logisticsSummary.cab_status !== "assigned" ? (
                  <p className="muted">Cab details are hidden until assigned.</p>
                ) : (
                  <>
                    <div className="entry-list">
                      {cabBookings.map((cab) => (
                        <div key={cab.id} className="entry-card">
                          <div className="entry-grid">
                            <input
                              placeholder="Driver name"
                              value={cab.driver_name || ""}
                              onChange={(e) =>
                                setCabBookings((prev) =>
                                  prev.map((item) =>
                                    item.id === cab.id
                                      ? { ...item, driver_name: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                            <input
                              placeholder="Vehicle number"
                              value={cab.vehicle_number || ""}
                              onChange={(e) =>
                                setCabBookings((prev) =>
                                  prev.map((item) =>
                                    item.id === cab.id
                                      ? { ...item, vehicle_number: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                            <input
                              placeholder="Vehicle color"
                              value={cab.vehicle_color || ""}
                              onChange={(e) =>
                                setCabBookings((prev) =>
                                  prev.map((item) =>
                                    item.id === cab.id
                                      ? { ...item, vehicle_color: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                            <input
                              type="datetime-local"
                              value={formatDateInput(cab.pickup_at)}
                              onChange={(e) =>
                                setCabBookings((prev) =>
                                  prev.map((item) =>
                                    item.id === cab.id
                                      ? { ...item, pickup_at: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                            <input
                              placeholder="Pickup location"
                              value={cab.pickup_location || ""}
                              onChange={(e) =>
                                setCabBookings((prev) =>
                                  prev.map((item) =>
                                    item.id === cab.id
                                      ? { ...item, pickup_location: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                            <input
                              placeholder="Drop location"
                              value={cab.drop_location || ""}
                              onChange={(e) =>
                                setCabBookings((prev) =>
                                  prev.map((item) =>
                                    item.id === cab.id
                                      ? { ...item, drop_location: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                            <input
                              placeholder="Notes"
                              value={cab.notes || ""}
                              onChange={(e) =>
                                setCabBookings((prev) =>
                                  prev.map((item) =>
                                    item.id === cab.id
                                      ? { ...item, notes: e.target.value }
                                      : item
                                  )
                                )
                              }
                            />
                          </div>
                          <div className="row entry-actions">
                            <button className="btn ghost" onClick={() => saveCab(cab.id)}>
                              Save
                            </button>
                            <button className="btn ghost" onClick={() => deleteCab(cab.id)}>
                              Remove
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="entry-card dashed">
                      <h5>Add cab</h5>
                      <div className="entry-grid">
                        <input
                          placeholder="Driver name"
                          value={newCab.driver_name}
                          onChange={(e) =>
                            setNewCab((prev) => ({ ...prev, driver_name: e.target.value }))
                          }
                        />
                        <input
                          placeholder="Vehicle number"
                          value={newCab.vehicle_number}
                          onChange={(e) =>
                            setNewCab((prev) => ({
                              ...prev,
                              vehicle_number: e.target.value,
                            }))
                          }
                        />
                        <input
                          placeholder="Vehicle color"
                          value={newCab.vehicle_color}
                          onChange={(e) =>
                            setNewCab((prev) => ({
                              ...prev,
                              vehicle_color: e.target.value,
                            }))
                          }
                        />
                        <input
                          type="datetime-local"
                          value={newCab.pickup_at}
                          onChange={(e) =>
                            setNewCab((prev) => ({ ...prev, pickup_at: e.target.value }))
                          }
                        />
                        <input
                          placeholder="Pickup location"
                          value={newCab.pickup_location}
                          onChange={(e) =>
                            setNewCab((prev) => ({
                              ...prev,
                              pickup_location: e.target.value,
                            }))
                          }
                        />
                        <input
                          placeholder="Drop location"
                          value={newCab.drop_location}
                          onChange={(e) =>
                            setNewCab((prev) => ({
                              ...prev,
                              drop_location: e.target.value,
                            }))
                          }
                        />
                        <input
                          placeholder="Notes"
                          value={newCab.notes}
                          onChange={(e) =>
                            setNewCab((prev) => ({ ...prev, notes: e.target.value }))
                          }
                        />
                      </div>
                      <div className="row entry-actions">
                        <button className="btn ghost" onClick={addCab} type="button">
                          Add cab
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </CollapsibleCard>
          </div>
          <div className="row">
            <button className="btn primary" onClick={updatePerson}>
              Save
            </button>
            <button className="btn ghost" onClick={openEmailForPerson}>
              Email attendee
            </button>
            <button
              className="btn ghost"
              onClick={async () => {
                await apiPost(`/api/admin/people/${selected.id}/portal-access`, {
                  enabled: selected.portal_access_enabled,
                });
                loadPeople();
              }}
            >
              Apply portal access
            </button>
            <button
              className="btn ghost"
              onClick={async () => {
                await apiPost(`/api/admin/people/${selected.id}/roommate`, {
                  roommate_person_id: selected.roommate_person_id || null,
                });
              }}
            >
              Save roommate
            </button>
            <a
              className="btn ghost"
              href={`${API_BASE}/api/admin/people/${selected.id}/badge/download`}
            >
              Download badge
            </a>
          </div>

          <div className="divider" />
          <h4>Custom fields</h4>
          <div className="row">
            <input
              placeholder="New field name"
              value={newFieldName}
              onChange={(e) => setNewFieldName(e.target.value)}
            />
            <button
              className="btn ghost"
              onClick={async () => {
                if (!newFieldName.trim()) return;
                await apiPost("/api/admin/custom-fields", {
                  name: newFieldName,
                });
                setNewFieldName("");
                await refreshCustomFields();
              }}
            >
              Add field
            </button>
          </div>
          <div className="stack">
            {customFields.map((field) => (
              <div key={field.id} className="row">
                <input
                  value={field.name || ""}
                  onChange={(e) =>
                    setCustomFields((prev) =>
                      prev.map((item) =>
                        item.id === field.id
                          ? { ...item, name: e.target.value }
                          : item
                      )
                    )
                  }
                />
                <button
                  className="btn ghost"
                  onClick={async () => {
                    await apiPut(`/api/admin/custom-fields/${field.id}`, {
                      name: field.name,
                    });
                    setCustomValues((prev) =>
                      prev.map((item) =>
                        item.id === field.id ? { ...item, name: field.name } : item
                      )
                    );
                  }}
                >
                  Save
                </button>
                <button
                  className="btn ghost"
                  onClick={async () => {
                    await apiDelete(`/api/admin/custom-fields/${field.id}`);
                    setCustomFields((prev) =>
                      prev.filter((item) => item.id !== field.id)
                    );
                    setCustomValues((prev) =>
                      prev.filter((item) => item.id !== field.id)
                    );
                  }}
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
          <div className="grid two">
            {customValues.map((field) => (
              <label key={field.id} className="field">
                <span>{field.name}</span>
                <input
                  value={field.value_text || ""}
                  onChange={(e) =>
                    setCustomValues((prev) =>
                      prev.map((item) =>
                        item.id === field.id
                          ? { ...item, value_text: e.target.value }
                          : item
                      )
                    )
                  }
                />
              </label>
            ))}
          </div>
          <button
            className="btn primary"
            onClick={async () => {
              await apiPut(`/api/admin/people/${selected.id}/custom-fields`, {
                values: customValues.map((item) => ({
                  field_id: item.id,
                  value_text: item.value_text || "",
                })),
              });
            }}
          >
            Save custom fields
          </button>

          <div className="divider" />
          <div className="row">
            <button className="btn primary" onClick={saveLogistics}>
              Save logistics status
            </button>
            {logisticsStatus && <span className="muted">{logisticsStatus}</span>}
          </div>

          <div className="divider" />
          <h4>Documents</h4>
          <DocumentUpload
            personId={selected.id}
            onApplyPersonFields={(updates) =>
              setSelected((prev) => ({ ...prev, ...updates }))
            }
          />
        </CollapsibleCard>
      )}

      {emailComposeOpen && (
        <div className="modal-backdrop">
          <div className="modal card">
            <div className="card-header">
              <div>
                <h3>Compose email</h3>
                <p className="muted">
                  Recipients: {emailRecipients.length} / 30
                </p>
              </div>
              <button
                className="btn ghost"
                type="button"
                onClick={() => setEmailComposeOpen(false)}
              >
                Close
              </button>
            </div>
            <div className="card-body">
              <div className="recipient-list">
                {emailRecipients.map((r) => (
                  <span key={r.id} className="chip">
                    {r.name || "Unnamed"} {r.email ? `• ${r.email}` : ""}
                  </span>
                ))}
              </div>
              <div className="stack">
                <input
                  placeholder="Subject"
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                />
                <textarea
                  placeholder="Write your message"
                  rows={8}
                  value={emailBody}
                  onChange={(e) => setEmailBody(e.target.value)}
                />
              </div>
              <div className="row">
                <button className="btn primary" onClick={sendEmail} type="button">
                  Send email
                </button>
                {emailStatus && <span className="muted">{emailStatus}</span>}
              </div>
              {emailResults && (
                <div className="stack">
                  <p className="muted">
                    Sent: {emailResults.sent} · Failed: {emailResults.failed}
                  </p>
                  {emailResults.failed > 0 && (
                    <div className="entry-list">
                      {emailResults.results
                        .filter((r) => r.status === "failed")
                        .map((r) => (
                          <div key={`${r.event_person_id}-${r.email}`} className="entry-card">
                            <strong>{r.email || "Unknown recipient"}</strong>
                            <span className="muted">{r.error || "Failed"}</span>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ScanPanel() {
  const [dayDate, setDayDate] = useState("");
  const [scanStatus, setScanStatus] = useState(null);
  const [scanFlash, setScanFlash] = useState(false);
  const videoRef = useRef(null);
  const scannerRef = useRef(null);

  useEffect(() => {
    if (!videoRef.current) return;
    const secure = window.isSecureContext || window.location.hostname === "localhost";
    if (!secure) {
      setScanStatus("Camera access requires HTTPS or localhost.");
      return;
    }
    const scanner = new QRScanner(
      videoRef.current,
      (result) => {
        if (!result?.data) return;
        handleScan(result.data);
      },
      { highlightScanRegion: true, highlightCodeOutline: true }
    );
    scannerRef.current = scanner;
    scanner.start().catch(() => {
      setScanStatus("Camera not available.");
    });
    return () => {
      scanner.stop();
      scanner.destroy();
    };
  }, []);

  useEffect(() => {
    if (!scanFlash) return;
    const t = setTimeout(() => setScanFlash(false), 1200);
    gsap.fromTo(
      ".scan-overlay",
      { opacity: 0, scale: 0.98 },
      { opacity: 1, scale: 1, duration: 0.2, yoyo: true, repeat: 1 }
    );
    return () => clearTimeout(t);
  }, [scanFlash]);

  const handleScan = async (qrToken) => {
    if (!dayDate) {
      setScanStatus("Select a day before scanning.");
      return;
    }
    try {
      const res = await apiPost("/api/admin/checkins/scan", {
        qr_token: qrToken,
        day_date: dayDate,
      });
      setScanFlash(true);
      setScanStatus(
        `${res.person.name} ${res.status === "checked_in" ? "checked in" : "already checked"}`
      );
    } catch (err) {
      setScanStatus(err.message);
    }
  };

  return (
    <CollapsibleCard title="Check-in Scanner" titleSize="h2" className="scan-panel">
      <label className="field">
        <span>Event day</span>
        <input
          type="date"
          value={dayDate}
          onChange={(e) => setDayDate(e.target.value)}
        />
      </label>
      <div className="scanner-frame">
        <video ref={videoRef} className="scanner-video" />
        {scanFlash && <div className="scan-overlay">Checked in</div>}
      </div>
      {scanStatus && <div className="scan-status">{scanStatus}</div>}
    </CollapsibleCard>
  );
}

function ReportsPanel() {
  const reportOptions = [
    {
      id: "people",
      label: "People master list",
      preview: "/api/admin/reports/people",
      download: "/api/admin/reports/people.csv",
      columns: [
        { key: "name", label: "Name" },
        { key: "email", label: "Email" },
        { key: "phone", label: "Phone" },
        { key: "firm", label: "Firm" },
        { key: "designation", label: "Designation" },
        { key: "membership_no", label: "Membership" },
        { key: "person_type", label: "Type" },
        { key: "portal_access_enabled", label: "Portal Access" },
        { key: "participation_confirmed", label: "Confirmed" },
        { key: "transport_status", label: "Transport" },
        { key: "stay_status", label: "Stay" },
        { key: "cab_status", label: "Cab" },
        { key: "has_aadhaar", label: "Aadhaar" },
      ],
    },
    {
      id: "travel",
      label: "Travel preferences",
      preview: "/api/admin/reports/travel",
      download: "/api/admin/reports/travel.csv",
      columns: [
        { key: "name", label: "Name" },
        { key: "email", label: "Email" },
        { key: "person_type", label: "Type" },
        { key: "preferred_datetime", label: "Preferred time" },
        { key: "notes", label: "Notes" },
        { key: "status", label: "Status" },
      ],
    },
    {
      id: "stay",
      label: "Stay / rooming list",
      preview: "/api/admin/reports/stay",
      download: "/api/admin/reports/stay.csv",
      columns: [
        { key: "name", label: "Name" },
        { key: "email", label: "Email" },
        { key: "person_type", label: "Type" },
        { key: "occupancy_preference", label: "Preference" },
        { key: "hotel_name", label: "Hotel" },
        { key: "room_number", label: "Room" },
        { key: "room_type", label: "Room type" },
        { key: "occupancy", label: "Occupancy" },
        { key: "check_in", label: "Check-in" },
        { key: "check_out", label: "Check-out" },
        { key: "booking_ref", label: "Booking ref" },
      ],
    },
    {
      id: "missing-docs",
      label: "Missing documents",
      preview: "/api/admin/reports/missing-docs",
      download: "/api/admin/reports/missing-docs.csv",
      columns: [
        { key: "name", label: "Name" },
        { key: "email", label: "Email" },
        { key: "person_type", label: "Type" },
      ],
    },
    {
      id: "checkins",
      label: "Check-in logs",
      preview: "/api/admin/reports/checkins",
      download: "/api/admin/reports/checkins.csv",
      columns: [
        { key: "name", label: "Name" },
        { key: "email", label: "Email" },
        { key: "person_type", label: "Type" },
        { key: "day_date", label: "Day" },
        { key: "checked_in_at", label: "Checked in at" },
        { key: "checked_in_by", label: "Checked in by" },
      ],
    },
  ];

  const [activeReport, setActiveReport] = useState(reportOptions[0]);
  const [reportRows, setReportRows] = useState([]);
  const [reportTotal, setReportTotal] = useState(0);
  const [reportPage, setReportPage] = useState(1);
  const [reportSearch, setReportSearch] = useState("");
  const [reportMeta, setReportMeta] = useState({ generated_at: null, search: "" });

  useEffect(() => {
    const load = async () => {
      if (!activeReport) return;
      const params = new URLSearchParams({
        page: String(reportPage),
        pageSize: "10",
        search: reportSearch,
      });
      const res = await apiGet(`${activeReport.preview}?${params}`);
      setReportRows(res.rows || []);
      setReportTotal(res.total || 0);
      setReportMeta({
        generated_at: res.generated_at,
        search: res.search || "",
      });
    };
    load().catch(() => {
      setReportRows([]);
      setReportTotal(0);
    });
  }, [activeReport, reportPage, reportSearch]);

  const totalPages = Math.max(1, Math.ceil(reportTotal / 10));

  return (
    <CollapsibleCard title="Reports" titleSize="h2">
      <div className="row">
        {reportOptions.map((option) => (
          <button
            key={option.id}
            className={`btn ghost ${activeReport?.id === option.id ? "active" : ""}`}
            onClick={() => {
              setActiveReport(option);
              setReportPage(1);
              setReportSearch("");
            }}
          >
            <BadgeCheck size={16} />
            {option.label}
          </button>
        ))}
      </div>
      <div className="card-body">
        <div className="row">
          <input
            placeholder="Search report"
            value={reportSearch}
            onChange={(e) => {
              setReportSearch(e.target.value);
              setReportPage(1);
            }}
          />
          <button className="btn ghost" onClick={() => setReportPage(1)}>
            Search
          </button>
          <a
            className="btn primary"
            href={`${API_BASE}${activeReport.download}?search=${encodeURIComponent(
              reportSearch
            )}`}
          >
            Download CSV
          </a>
        </div>
        <div className="muted">
          Generated: {reportMeta.generated_at || "-"} · Filter:{" "}
          {reportMeta.search || "None"}
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                {activeReport.columns.map((col) => (
                  <th key={col.key}>{col.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {reportRows.map((row, index) => (
                <tr key={`${row.email || "row"}-${index}`}>
                  {activeReport.columns.map((col) =>
                    col.key === "has_aadhaar" ? (
                      <td key={col.key}>
                        {row.has_aadhaar ? (
                          <span>Yes - <a href={`${API_BASE}/api/admin/people/${row.event_person_id}/aadhaar`} target="_blank">View Image</a></span>
                        ) : (
                          "No"
                        )}
                      </td>
                    ) : (
                      <td key={col.key}>{formatCell(row[col.key])}</td>
                    )
                  )}
                </tr>
              ))}
              {reportRows.length === 0 && (
                <tr>
                  <td colSpan={activeReport.columns.length} className="muted">
                    No data for this report.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="row">
          <span className="muted">
            Page {reportPage} of {totalPages}
          </span>
          <div className="row">
            <button
              className="btn ghost"
              disabled={reportPage <= 1}
              onClick={() => setReportPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </button>
            <button
              className="btn ghost"
              disabled={reportPage >= totalPages}
              onClick={() => setReportPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </CollapsibleCard>
  );
}

function SettingsPanel() {
  const { preset, setPreset } = useTheme();
  const [smtp, setSmtp] = useState({});
  const [brandingFile, setBrandingFile] = useState({});
  const [status, setStatus] = useState(null);
  const [testEmail, setTestEmail] = useState("");
  const [adminCreds, setAdminCreds] = useState({ username: "", email: "" });
  const [newPassword, setNewPassword] = useState("");

  useEffect(() => {
    apiGet("/api/admin/settings/smtp").then((data) => setSmtp(data || {}));
    apiGet("/api/admin/settings/admin-credentials").then((data) => {
      setAdminCreds(data || { username: "", email: "" });
    });
  }, []);

  const saveTheme = async (value) => {
    await apiPut("/api/admin/settings/theme", { preset: value });
    setPreset(value);
  };

  const saveBranding = async () => {
    const formData = new FormData();
    if (brandingFile.logo) formData.append("logo", brandingFile.logo);
    if (brandingFile.favicon) formData.append("favicon", brandingFile.favicon);
    await apiUpload("/api/admin/settings/branding", formData);
    setStatus("Branding updated.");
  };

  const saveSmtp = async () => {
    await apiPut("/api/admin/settings/smtp", smtp);
    setStatus("SMTP saved.");
  };

  const sendTest = async () => {
    await apiPost("/api/admin/settings/smtp/test", { to_email: testEmail });
    setStatus("Test email sent.");
  };

  const saveAdminCreds = async () => {
    await apiPut("/api/admin/settings/admin-credentials", {
      username: adminCreds.username,
      password: newPassword,
    });
    setNewPassword("");
    setStatus("Admin credentials updated.");
  };

  return (
    <div className="stack">
      <CollapsibleCard title="Theme presets" titleSize="h2">
        <div className="grid two">
          {[
            { id: "neon-night", label: "Neon Night" },
            { id: "royal-indigo", label: "Royal Indigo" },
            { id: "sandstone-luxe", label: "Sandstone Luxe" },
            { id: "minimal-graphite", label: "Minimal Graphite" },
          ].map((theme) => (
            <button
              key={theme.id}
              className={`btn ghost ${preset === theme.id ? "active" : ""}`}
              onClick={() => saveTheme(theme.id)}
            >
              {theme.label}
            </button>
          ))}
        </div>
      </CollapsibleCard>

      <CollapsibleCard title="Branding" titleSize="h2">
        <div className="grid two">
          <label className="file-field">
            <Upload size={16} />
            <input
              type="file"
              accept="image/*"
              onChange={(e) =>
                setBrandingFile((prev) => ({
                  ...prev,
                  logo: e.target.files?.[0],
                }))
              }
            />
            Upload logo
          </label>
          <label className="file-field">
            <Upload size={16} />
            <input
              type="file"
              accept="image/*"
              onChange={(e) =>
                setBrandingFile((prev) => ({
                  ...prev,
                  favicon: e.target.files?.[0],
                }))
              }
            />
            Upload favicon
          </label>
        </div>
        <button className="btn primary" onClick={saveBranding}>
          Save branding
        </button>
      </CollapsibleCard>

      <CollapsibleCard title="SMTP settings" titleSize="h2">
        <div className="grid two">
          <input
            placeholder="Host"
            value={smtp.host || ""}
            onChange={(e) => setSmtp((s) => ({ ...s, host: e.target.value }))}
          />
          <input
            placeholder="Port"
            value={smtp.port || ""}
            onChange={(e) => setSmtp((s) => ({ ...s, port: e.target.value }))}
          />
          <input
            placeholder="Username"
            value={smtp.username || ""}
            onChange={(e) =>
              setSmtp((s) => ({ ...s, username: e.target.value }))
            }
          />
          <input
            placeholder="Password"
            type="password"
            value={smtp.password || ""}
            onChange={(e) =>
              setSmtp((s) => ({ ...s, password: e.target.value }))
            }
          />
          <input
            placeholder="From email"
            value={smtp.from_email || ""}
            onChange={(e) =>
              setSmtp((s) => ({ ...s, from_email: e.target.value }))
            }
          />
          <label className="check">
            <input
              type="checkbox"
              checked={smtp.secure || false}
              onChange={(e) => setSmtp((s) => ({ ...s, secure: e.target.checked }))}
            />
            Use SSL
          </label>
        </div>
        <div className="row">
          <button className="btn primary" onClick={saveSmtp}>
            Save SMTP
          </button>
          <input
            placeholder="Send test to"
            value={testEmail}
            onChange={(e) => setTestEmail(e.target.value)}
          />
          <button className="btn ghost" onClick={sendTest}>
            Send test
          </button>
        </div>
        {status && <p className="muted">{status}</p>}
      </CollapsibleCard>

      <CollapsibleCard title="Admin access" titleSize="h2">
        <div className="grid two">
          <input value={adminCreds.email || ""} disabled />
          <input
            placeholder="Username"
            value={adminCreds.username || ""}
            onChange={(e) =>
              setAdminCreds((prev) => ({ ...prev, username: e.target.value }))
            }
          />
          <input
            placeholder="New password"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
        </div>
        <button className="btn primary" onClick={saveAdminCreds}>
          Save admin credentials
        </button>
      </CollapsibleCard>
    </div>
  );
}

function DocumentUpload({ personId, onApplyPersonFields }) {
  const [docType, setDocType] = useState("Aadhaar");
  const [status, setStatus] = useState(null);
  const [progress, setProgress] = useState(0);
  const [scanAfterUpload, setScanAfterUpload] = useState(true);
  const [scanStatus, setScanStatus] = useState(null);
  const [scanResult, setScanResult] = useState(null);

  const onUpload = async (file) => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("doc_type", docType);
    setProgress(0);
    const uploaded = await apiUploadWithProgress(
      `/api/admin/people/${personId}/documents`,
      formData,
      setProgress
    );
    setStatus("Uploaded.");
    setScanResult(null);
    setScanStatus(null);
    if (scanAfterUpload && uploaded?.id) {
      try {
        setScanStatus("Scanning...");
        const res = await apiPost(`/api/admin/documents/${uploaded.id}/scan`, {});
        setScanResult(res);
        setScanStatus(null);
      } catch (err) {
        setScanStatus(err.message);
      }
    }
    setTimeout(() => setProgress(0), 1200);
  };

  const suggestions = scanResult?.fields?.person || null;
  const applySuggestions = () => {
    if (!suggestions || typeof onApplyPersonFields !== "function") return;
    const updates = Object.fromEntries(
      Object.entries(suggestions).filter(([, value]) => value)
    );
    onApplyPersonFields(updates);
    setStatus("Applied scan suggestions. Review and click Save attendee.");
  };

  return (
    <div className="stack">
      <div className="row">
        <select value={docType} onChange={(e) => setDocType(e.target.value)}>
          <option value="Aadhaar">Aadhaar</option>
          <option value="Passport">Passport</option>
          <option value="Driving License">Driving License</option>
        </select>
        <label className="check">
          <input
            type="checkbox"
            checked={scanAfterUpload}
            onChange={(e) => setScanAfterUpload(e.target.checked)}
          />
          Scan after upload
        </label>
        <label className="file-field">
          <Upload size={16} />
          <input
            type="file"
            onChange={(e) => e.target.files?.[0] && onUpload(e.target.files[0])}
          />
          Upload document
        </label>
        {progress > 0 && (
          <div className="upload-progress">
            <div className="upload-bar" style={{ width: `${progress}%` }} />
            <span>{progress}%</span>
          </div>
        )}
        {status && <span className="muted">{status}</span>}
        {scanStatus && <span className="muted">{scanStatus}</span>}
      </div>

      {suggestions && (
        <div className="card">
          <div className="row">
            <strong>Scan suggestions</strong>
            {typeof onApplyPersonFields === "function" && (
              <button className="btn ghost" type="button" onClick={applySuggestions}>
                Apply to attendee
              </button>
            )}
          </div>
          <div className="grid two">
            <label className="field">
              <span>Name</span>
              <input value={suggestions.name || ""} disabled />
            </label>
            <label className="field">
              <span>Phone</span>
              <input value={suggestions.phone || ""} disabled />
            </label>
            <label className="field">
              <span>Email</span>
              <input value={suggestions.email || ""} disabled />
            </label>
            <label className="field">
              <span>Address</span>
              <input value={suggestions.address || ""} disabled />
            </label>
          </div>
        </div>
      )}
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

function formatDateOnly(value) {
  if (!value) return "";
  if (typeof value === "string") {
    if (value.includes("T")) return value.split("T")[0];
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  }
  const date = new Date(value);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}`;
}

function formatCell(value) {
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function formatDateLabel(value) {
  if (!value) return "";
  return new Date(value).toLocaleDateString("en-IN", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function updateScheduleRow(items, setItems, index, updates) {
  setItems((prev) =>
    prev.map((item, i) => (i === index ? { ...item, ...updates } : item))
  );
}
