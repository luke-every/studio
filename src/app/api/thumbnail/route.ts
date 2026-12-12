import { NextResponse, type NextRequest } from "next/server";

import { localRequest } from "@/lib/local";
import { refreshLocalPicture, setLocalPicture } from "@/lib/registry/local-preview";

/** The most a thumbnail may be: it is a small JPEG, 480 wide. */
const MOST = 2 * 1024 * 1024;

/** A prototype's thumbnail chosen on the canvas (Set as thumbnail), for its copy on this Mac. Only on the local studio. */
export async function POST(request: NextRequest) {
  if (!localRequest(request)) return NextResponse.json({ ok: false, error: "Only the studio on this Mac can set a thumbnail." }, { status: 404 });
  const form = await request.formData().catch(() => null);
  const slug = String(form?.get("slug") ?? "");
  const file = form?.get("file");
  // No picture sent: the studio takes one of the working copy as it runs now.
  if (form?.get("take") === "1" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    const problem = await refreshLocalPicture(slug);
    return problem ? NextResponse.json({ ok: false, error: problem }, { status: 502 }) : NextResponse.json({ ok: true });
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || !(file instanceof Blob) || file.type !== "image/jpeg" || file.size > MOST) {
    return NextResponse.json({ ok: false, error: "That picture couldn't be used. Try again." }, { status: 400 });
  }
  try {
    await setLocalPicture(slug, Buffer.from(await file.arrayBuffer()));
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "This prototype has no folder on this Mac." }, { status: 404 });
  }
}
