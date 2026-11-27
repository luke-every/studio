import { NextResponse, type NextRequest } from "next/server";

import { listItems, startItem, stopItem } from "@/lib/registry/design-qa";
import { forgetServers, QA_PREFIX, restartDevServer, startDevServer, stopDevServer, workingCopiesOn } from "@/lib/registry/local-prototypes";

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A design QA's server is started and stopped by the design QA itself (it is also framed through a second one), so it is that which is asked. */
async function qaServer(id: string, action: "start" | "stop" | "restart"): Promise<{ ok: true } | { ok: false; error: string }> {
  const running = async () => (await listItems()).find((item) => item.id === id)?.state === "running";
  try {
    if (action !== "start") {
      await stopItem(id);
      for (let tries = 0; tries < 20 && (await running()); tries++) await pause(500);
    }
    if (action === "stop") return { ok: true };
    await startItem(id);
    for (let tries = 0; tries < 180; tries++) {
      if (await running()) return { ok: true };
      await pause(500);
    }
    return { ok: false, error: "It didn't come up in time. Its output is on its Design QA page." };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "It couldn't be started." };
  } finally {
    forgetServers();
  }
}

/** Stops the dev server of a prototype in ~/Claude/prototypes. Only on this machine, and only from the studio's own page. */
export async function DELETE(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!workingCopiesOn() || (origin && new URL(origin).host !== request.headers.get("host"))) {
    return new NextResponse("Not found.", { status: 404 });
  }
  const slug = request.nextUrl.searchParams.get("slug") ?? "";
  if (!/^[a-z0-9-]+$/.test(slug)) return new NextResponse("Not found.", { status: 404 });
  if (slug.startsWith(QA_PREFIX)) return NextResponse.json({ stopped: (await qaServer(slug.slice(QA_PREFIX.length), "stop")).ok });
  return NextResponse.json({ stopped: await stopDevServer(slug) });
}

/** Starts or restarts it (`action`). It answers when the server is up, which can take a few seconds. */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!workingCopiesOn() || (origin && new URL(origin).host !== request.headers.get("host"))) {
    return new NextResponse("Not found.", { status: 404 });
  }
  const slug = request.nextUrl.searchParams.get("slug") ?? "";
  const action = request.nextUrl.searchParams.get("action");
  if (!/^[a-z0-9-]+$/.test(slug) || (action !== "start" && action !== "restart")) return new NextResponse("Not found.", { status: 404 });
  if (slug.startsWith(QA_PREFIX)) return NextResponse.json(await qaServer(slug.slice(QA_PREFIX.length), action));
  return NextResponse.json(action === "start" ? await startDevServer(slug) : await restartDevServer(slug));
}
