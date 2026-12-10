import { NextResponse, type NextRequest } from "next/server";

import { localRequest } from "@/lib/local";
import { ON_THIS_MAC, pairKey } from "@/lib/phone-pass";

/**
 * The address the Add to phone code in Settings holds: this studio at the Mac's network name (which the app finds and keeps as
 * NEXT_PUBLIC_LOCAL_HOSTNAME), with a pairing key that runs out after a few minutes. Only for the Mac itself.
 */
export async function GET(request: NextRequest) {
  if (!localRequest(request) || !ON_THIS_MAC.has(request.nextUrl.hostname)) return new NextResponse("Not found.", { status: 404 });
  const network = process.env.NEXT_PUBLIC_LOCAL_HOSTNAME?.trim();
  if (!network) return NextResponse.json({ error: "This Mac's network name isn't known yet. Quit Studio and open it again." }, { status: 409 });
  const key = await pairKey();
  if (!key) return NextResponse.json({ error: "This studio has no key to sign with. Run Studio's setup again." }, { status: 409 });
  const url = new URL("/api/phone/pair", `http://${network}:${request.nextUrl.port || "4747"}`);
  url.searchParams.set("key", key);
  return NextResponse.json({ url: url.href, name: network.replace(/\.local$/, "") });
}
