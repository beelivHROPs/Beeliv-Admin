"use client";

import { useEffect } from "react";
import { installMotionWatch } from "@/lib/shared/motion-watch";

/** App-wide motion: content fading in after loading, big numbers counting up, press on tap (lib/shared/motion-watch.ts). */
export function MotionWatch() {
  useEffect(() => installMotionWatch(), []);
  return null;
}
