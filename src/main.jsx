import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.jsx";
import { readClubSignup } from "./clubSignup.js";
import "./styles.css";

const signup = readClubSignup();

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App initialSignup={signup} />
  </React.StrictMode>,
);
