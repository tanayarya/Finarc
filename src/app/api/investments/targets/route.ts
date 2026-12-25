import { NextRequest } from "next/server";
import { fail, handleError, ok } from "@/lib/api";
import { parseTargetMix } from "@/lib/finance/target-mix";
import { setAppSetting } from "@/lib/services/settings";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const KEY = "targetMix";

export async function GET() {
  try {
    const row = await prisma.appSetting.findUnique({ where: { key: KEY } });
    let saved: unknown = null;
    try {
      saved = row?.value ? JSON.parse(row.value) : null;
    } catch {
      // Unreadable value: treated as no target yet.
    }
    return ok({ targets: parseTargetMix(saved) });
  } catch (error) {
    return handleError(error);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const targets = parseTargetMix((await req.json())?.targets);
    if (!targets) return fail("Targets must be whole percentages that add up to 100.");
    await setAppSetting(KEY, JSON.stringify(targets));
    return ok({ targets });
  } catch (error) {
    return handleError(error);
  }
}
