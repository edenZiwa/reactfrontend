import { useEffect, useState } from "react";
import { apiRequest } from "../services/api.js";
import { API_ORIGIN } from "../services/api-config.js";
import "./PushNotificationPrompt.css";

const DISMISS_KEY = "gom:push-prompt-dismissed";
const AUTO_DISMISS_MS = 7000;

function decodeKey(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function wasDismissed() {
  try { return sessionStorage.getItem(DISMISS_KEY) === "1"; } catch { return false; }
}
function markDismissed() {
  try { sessionStorage.setItem(DISMISS_KEY, "1"); } catch {}
}

async function getCsrfToken() {
  const response = await fetch(`${API_ORIGIN}/auth/csrf`, {
    credentials: "include",
    cache: "no-store"
  });
  if (!response.ok) throw new Error("Could not obtain CSRF token.");
  const data = await response.json();
  if (!data.csrfToken) throw new Error("Secure session token unavailable.");
  return data.csrfToken;
}

export default function PushNotificationPrompt() {
  const [state, setState] = useState("checking");
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setState("unsupported");
      return undefined;
    }
    if (Notification.permission === "denied") {
      setState("denied");
      return undefined;
    }

    let cancelled = false;
    const update = (next) => { if (!cancelled) setState(next); };

    if (Notification.permission === "granted") {
      navigator.serviceWorker.ready.then(async (registration) => {
        const subscription = await registration.pushManager.getSubscription();
        if (!subscription) {
          update(wasDismissed() ? "dismissed" : "ready");
          return;
        }
        try {
          // Re-sync the endpoint only. The server deliberately preserves all
          // existing preferences and initializes defaults only for new rows.
          await apiRequest("/push/subscriptions", {
            method: "POST",
            headers: { "X-CSRF-Token": await getCsrfToken() },
            body: JSON.stringify({ subscription: subscription.toJSON() })
          });
          update("subscribed");
        } catch (error) {
          console.error("Existing push subscription could not be synchronized:", error);
          update(error?.status === 409 ? "conflict" : "error");
        }
      }).catch(() => update(wasDismissed() ? "dismissed" : "ready"));
      return () => { cancelled = true; };
    }

    update(wasDismissed() ? "dismissed" : "ready");
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!["ready", "error"].includes(state)) return undefined;
    const timeout = window.setTimeout(() => setClosing(true), AUTO_DISMISS_MS);
    return () => window.clearTimeout(timeout);
  }, [state]);

  useEffect(() => {
    if (!closing) return undefined;
    const timeout = window.setTimeout(() => setState("dismissed"), 350);
    return () => window.clearTimeout(timeout);
  }, [closing]);

  async function subscribe() {
    setBusy(true);
    setClosing(false);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "ready");
        return;
      }
      const keyData = await apiRequest("/push/vapid-public-key");
      const registration = await navigator.serviceWorker.ready;
      const existingSubscription = await registration.pushManager.getSubscription();
      const subscription = existingSubscription || await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeKey(keyData.publicKey)
      });
      await apiRequest("/push/subscriptions", {
        method: "POST",
        headers: { "X-CSRF-Token": await getCsrfToken() },
        body: JSON.stringify({ subscription: subscription.toJSON() })
      });
      setState("subscribed");
    } catch (error) {
      console.error("Push subscription could not be completed:", error);
      setState(error?.status === 409 ? "conflict" : "error");
    } finally {
      setBusy(false);
    }
  }

  async function resetConflictingSubscription() {
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) await subscription.unsubscribe();
      setClosing(false);
      setState("ready");
    } catch (error) {
      console.error("Could not reset the conflicting browser subscription:", error);
      setState("conflict");
    } finally {
      setBusy(false);
    }
  }

  if (!["ready", "error", "conflict"].includes(state)) return null;

  return (
    <aside className={`gom-push-prompt ${closing ? "is-closing" : ""}`} aria-label="Notification settings">
      <div className="gom-push-prompt__inner container">
        <div className="gom-push-prompt__icon" aria-hidden="true"><i className="bi bi-bell-fill" /></div>
        <div className="gom-push-prompt__content">
          <strong>Stay connected with Garden of Mercy</strong>
          <p>Receive important foundation announcements, program updates and impact stories.</p>
          {state === "error" && <span className="gom-push-prompt__error" role="alert">We couldn't enable notifications. Please try again.</span>}
          {state === "conflict" && <span className="gom-push-prompt__error" role="alert">This browser subscription is linked to another account. Reset this browser link, then enable notifications again while signed in to the intended account.</span>}
        </div>
        <div className="gom-push-prompt__actions">
          {state === "conflict" ? <button type="button" className="btn btn-success btn-sm" onClick={resetConflictingSubscription} disabled={busy}>{busy ? "Resetting…" : "Reset browser link"}</button> : <button type="button" className="btn btn-success btn-sm" onClick={subscribe} disabled={busy}>
            {busy ? <><span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />Enabling…</> : "Enable"}
          </button>}
          <button type="button" className="gom-push-prompt__dismiss" aria-label="Dismiss notification prompt" onClick={() => {
            markDismissed();
            setClosing(true);
          }}><i className="bi bi-x-lg" aria-hidden="true" /></button>
        </div>
      </div>
    </aside>
  );
}
