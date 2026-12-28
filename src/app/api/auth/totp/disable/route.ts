import type { NextRequest } from "next/server";
import { ok, handleError } from "@/lib/api";
import { refuseOpenPass } from "@/lib/services/app-lock";
import { deleteSetting, setAuthPrimaryMethod } from "@/lib/services/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const refused = await refuseOpenPass(req);
    if (refused) return refused;

    await Promise.all([
      deleteSetting("authTotpSecret"),
      deleteSetting("authTotpPendingSecret"),
    ]);
    await setAuthPrimaryMethod("pin");
    return ok({ enabled: false });
  } catch (e) {
    return handleError(e);
  }
}
