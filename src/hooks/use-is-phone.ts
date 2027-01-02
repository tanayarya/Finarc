"use client";

import * as React from "react";

const PHONE = "(max-width: 767px)";

/** Below the width where the sidebar appears. False on the server and for the first paint there. */
export function useIsPhone() {
  const [phone, setPhone] = React.useState(() => typeof window !== "undefined" && window.matchMedia(PHONE).matches);
  React.useEffect(() => {
    const query = window.matchMedia(PHONE);
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return phone;
}
