"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { whenIdle } from "@/lib/when-idle";

const load = () => import("./transaction-form-dialog").then((m) => m.TransactionFormDialog);
const Form = dynamic(load, { ssr: false });

/**
 * The transaction form, with its validation and calendar, loads once the page
 * has settled, so no page waits for it. It stays mounted after the first open.
 */
export function TransactionDialog(props: React.ComponentProps<typeof Form>) {
  const [wanted, setWanted] = React.useState(props.open);
  if (props.open && !wanted) setWanted(true);
  React.useEffect(() => whenIdle(load), []);
  return wanted ? <Form {...props} /> : null;
}
