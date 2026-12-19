import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import "./sujian.css";
import App from "./App";
import { ErrorBoundary } from "./ErrorBoundary";
import SystemKeyboard from './SystemKeyboard'
import { android, systemKeyboard } from './android'

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      {systemKeyboard ? <SystemKeyboard /> : <App />}
    </ErrorBoundary>
  </StrictMode>
);

if (!android && import.meta.env.PROD && window.isSecureContext && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // Embedded browsers can block local caches. Typing does not depend on registration.
    void navigator.serviceWorker.register('./keyboard-worker.js').catch(() => {})
  })
}
