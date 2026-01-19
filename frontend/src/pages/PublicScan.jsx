import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { QrCode } from "lucide-react";
import { apiGet } from "../api.js";
import { useTheme } from "../hooks/useTheme.js";

export default function PublicScan() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useTheme();

  useEffect(() => {
    apiGet(`/api/scan/${token}`)
      .then(setData)
      .catch((err) => setError(err.message));
  }, [token]);

  return (
    <div className="page scan">
      <div className="scan-card">
        <div className="scan-icon">
          <QrCode size={26} />
        </div>
        <h2>Scan Result</h2>
        {error && <p className="alert error">{error}</p>}
        {data && (
          <div className="scan-details">
            <div className="scan-row">
              <span>Name</span>
              <strong>{data.name}</strong>
            </div>
            <div className="scan-row">
              <span>Firm</span>
              <strong>{data.firm || "—"}</strong>
            </div>
            <div className="scan-row">
              <span>Type</span>
              <strong>{data.person_type}</strong>
            </div>
            <div className="scan-row">
              <span>Check-ins</span>
              <strong>
                {data.checkins?.length
                  ? `${data.checkins.length} day(s)`
                  : "Not checked in"}
              </strong>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
