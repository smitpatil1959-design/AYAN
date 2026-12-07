import React from "react";
import ReactDOM from "react-dom/client";
import Router from "./Router";
import "./styles.css";
import "./interface.css";
import "./shapes.css";
import { AppErrorBoundary } from "./components/AppErrorBoundary";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <Router />
    </AppErrorBoundary>
  </React.StrictMode>,
);
