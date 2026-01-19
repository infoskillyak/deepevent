import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import Landing from "./pages/Landing.jsx";
import Login from "./pages/Login.jsx";
import Verify from "./pages/Verify.jsx";
import AdminDashboard from "./pages/admin/AdminDashboard.jsx";
import AttendeeDashboard from "./pages/attendee/AttendeeDashboard.jsx";
import PublicScan from "./pages/PublicScan.jsx";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login audience="person" />} />
      <Route path="/admin/login" element={<Login audience="admin" />} />
      <Route path="/auth/verify" element={<Verify />} />
      <Route path="/scan/:token" element={<PublicScan />} />
      <Route path="/admin/*" element={<AdminDashboard />} />
      <Route path="/app/*" element={<AttendeeDashboard />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
