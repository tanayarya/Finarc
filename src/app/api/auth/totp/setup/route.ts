import type { NextRequest } from "next/server";
import { ok, handleError } from "@/lib/api";
import { refuseOpenPass } from "@/lib/services/app-lock";
import { generateTotpSecret, getTotpUri, setSetting } from "@/lib/services/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const refused = await refuseOpenPass(req);
    if (refused) return refused;

    const secret = generateTotpSecret();
    await setSetting("authTotpPendingSecret", secret);
    return ok({ secret, otpauthUrl: getTotpUri(secret) });
  } catch (e) {
    return handleError(e);
  }
}
