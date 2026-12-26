import { onBackButtonPress } from "@tauri-apps/api/app";
import { isTauri } from "@tauri-apps/api/core";
import { useEffect, useRef } from "react";

/**
 * Handles Android's Back button while the component is on screen. Afterwards
 * Android handles it again. Other systems have no Back button.
 */
export function useBackButton(onBack: () => void) {
  const latest = useRef(onBack);

  useEffect(() => {
    latest.current = onBack;
  });

  useEffect(() => {
    if (!isTauri() || !navigator.userAgent.includes("Android")) {
      return;
    }

    const listener = onBackButtonPress(() => latest.current());
    listener.catch((error) => {
      console.error("The Back button can't be handled.", error);
    });
    return () => {
      listener.then((active) => active.unregister()).catch(() => {});
    };
  }, []);
}
