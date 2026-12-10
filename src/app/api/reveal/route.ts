import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import { promisify } from "node:util";

import { NextResponse, type NextRequest } from "next/server";

import { localRequest } from "@/lib/local";
import { workingFolder } from "@/lib/registry/local-prototypes";

const run = promisify(execFile);

/** A prototype's folder on this machine, if it has one. Only on the local studio. */
async function folderOf(request: NextRequest) {
  if (!localRequest(request)) return null;
  try {
    const folder = workingFolder(request.nextUrl.searchParams.get("slug") ?? "");
    return (await stat(folder)).isDirectory() ? folder : null;
  } catch {
    return null;
  }
}

/** Whether there is a folder to show: the menu offers Open in Finder only then. */
export async function GET(request: NextRequest) {
  return NextResponse.json({ folder: (await folderOf(request)) !== null });
}

/** Opens the prototype's folder in Finder. */
export async function POST(request: NextRequest) {
  const folder = await folderOf(request);
  if (!folder) return NextResponse.json({ ok: false, error: "This prototype has no folder on this Mac." }, { status: 404 });
  try {
    await run("open", [folder]);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "Finder didn't open it. Try again." }, { status: 500 });
  }
}
