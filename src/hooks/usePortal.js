import { useEffect, useSyncExternalStore } from "react";
import { portalState, subscribePortal, loadPortal } from "../lib/portal.js";

/* The Chalkpad link's state, read from the server the first time a
   screen needs it (pages outside the app shell, like onboarding, don't
   load it on their own). */
export default function usePortal() {
  const portal = useSyncExternalStore(subscribePortal, portalState);
  useEffect(() => { if (!portalState().loaded) loadPortal(); }, []);
  return portal;
}
