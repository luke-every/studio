import { NextResponse, type NextRequest } from "next/server";

import { workingCopiesOn } from "@/lib/local";
import { askedAt, hasPhonePass, isPairKey, PHONE_COOKIE, phoneCookie, phonePass } from "@/lib/phone-pass";

/** Where a scanned Add to phone code lands: a key still good is swapped for the phone's pass, and the phone goes on to /phone. */
export async function GET(request: NextRequest) {
  if (!workingCopiesOn()) return new NextResponse("Not found.", { status: 404 });
  const already = await hasPhonePass(request.cookies.get(PHONE_COOKIE)?.value);
  if (!already && !(await isPairKey(request.nextUrl.searchParams.get("key")))) {
    return NextResponse.redirect(new URL("/phone?expired=1", askedAt(request)));
  }
  const response = NextResponse.redirect(new URL("/phone", askedAt(request)));
  const pass = already ? null : await phonePass();
  if (pass) response.cookies.set({ name: PHONE_COOKIE, ...phoneCookie(pass) });
  return response;
}
