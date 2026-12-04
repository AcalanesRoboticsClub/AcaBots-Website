import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.jsx";
import "./styles.css";

if (new URLSearchParams(window.location.search).has("confirm_acabots")) {
  // Confirmation is handled by Supabase. Members log in with their password.
  window.history.replaceState(null, "", window.location.pathname);
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
