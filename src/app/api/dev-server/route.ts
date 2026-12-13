import { NextResponse, type NextRequest } from "next/server";

import { listItems, startItem, stopItem } from "@/lib/registry/design-qa";
import { forgetServers, QA_PREFIX, restartDevServer, startDevServer, stopDevServer, touchDevServer } from "@/lib/registry/local-prototypes";
import { localRequest } from "@/lib/local";
import { localPicture } from "@/lib/registry/local-preview";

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

/** Stops the dev server of a prototype in ~/Library/Studio/workspace/prototypes. Only on this machine, and only from the studio's own page. */
export async function DELETE(request: NextRequest) {
  if (!localRequest(request)) {
    return new NextResponse("Not found.", { status: 404 });
  }
  const slug = request.nextUrl.searchParams.get("slug") ?? "";
  if (!/^[a-z0-9-]+$/.test(slug)) return new NextResponse("Not found.", { status: 404 });
  if (slug.startsWith(QA_PREFIX)) return NextResponse.json({ stopped: (await qaServer(slug.slice(QA_PREFIX.length), "stop")).ok });
  return NextResponse.json({ stopped: await stopDevServer(slug) });
}

/** Starts or restarts it (`action`). It answers when the server is up, which can take a few seconds. `found`: the helper has just made it and
 * started its server, and the studio's list is read again, so the prototype's page opens with it. */
export async function POST(request: NextRequest) {
  if (!localRequest(request)) {
    return new NextResponse("Not found.", { status: 404 });
  }
  const slug = request.nextUrl.searchParams.get("slug") ?? "";
  const action = request.nextUrl.searchParams.get("action");
  if (!/^[a-z0-9-]+$/.test(slug) || (action !== "start" && action !== "restart" && action !== "found" && action !== "touch")) return new NextResponse("Not found.", { status: 404 });
  // A page with this prototype open says so now and then, so its server is not taken for unused.
  if (action === "touch") {
    touchDevServer(slug);
    return NextResponse.json({ ok: true });
  }
  if (action === "found") {
    forgetServers();
    return NextResponse.json({ ok: true });
  }
  if (slug.startsWith(QA_PREFIX)) return NextResponse.json(await qaServer(slug.slice(QA_PREFIX.length), action));
  const result = action === "start" ? await startDevServer(slug) : await restartDevServer(slug);
  // Up now and compiled on the first visit: the tile's picture is taken in the background, so it is there when the feed is next opened.
  if (result.ok) void localPicture(slug);
  return NextResponse.json(result);
}
