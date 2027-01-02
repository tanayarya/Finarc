"use client";

import * as React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { haptic, hapticsEnabled, hapticsSupported, setHapticsEnabled } from "@/lib/haptics";

/** Only on phones that can vibrate (Android); iPhones and desktops never see it. */
export function HapticsSetting() {
  const [supported, setSupported] = React.useState(false);
  const [on, setOn] = React.useState(true);
  React.useEffect(() => {
    setSupported(hapticsSupported());
    setOn(hapticsEnabled());
  }, []);
  if (!supported) return null;
  return (
    <Card className="mt-4">
      <CardContent className="flex items-center justify-between gap-4 pt-6">
        <div>
          <p className="text-sm font-medium">Haptic feedback</p>
          <p className="text-xs text-muted-foreground">A light buzz when you save, tap the tab bar or numbers roll in</p>
        </div>
        <Switch
          checked={on}
          aria-label="Haptic feedback"
          onCheckedChange={(v) => {
            setHapticsEnabled(v);
            setOn(v);
            if (v) haptic("success");
          }}
        />
      </CardContent>
    </Card>
  );
}
