import { NextResponse, type NextRequest } from "next/server";

import { workingCopiesOn } from "@/lib/local";
import { askedAt, hasPhonePass, isPairKey, PHONE_COOKIE, phoneCookie, phonePass } from "@/lib/phone-pass";

/**
 * Where a scanned Add to phone code lands (`key`): a key still good is swapped for a pass, kept as a cookie, and the phone goes on to
 * /phone with the pass in its address. That address is what Add to Home Screen keeps, and an iPhone's home screen app has cookies of its
 * own, not Safari's: opened from there the first time, /phone comes back here with the pass (`pass`), which is kept in the app's own
 * cookies, and it goes on to Live.
 */
export async function GET(request: NextRequest) {
  if (!workingCopiesOn()) return new NextResponse("Not found.", { status: 404 });
  const at = askedAt(request);

  const given = request.nextUrl.searchParams.get("pass");
  if (given) {
    if (!(await hasPhonePass(given))) return NextResponse.redirect(new URL("/phone?expired=1", at));
    const response = NextResponse.redirect(new URL("/live", at));
    response.cookies.set({ name: PHONE_COOKIE, ...phoneCookie(given) });
    return response;
  }

  if (!(await isPairKey(request.nextUrl.searchParams.get("key")))) return NextResponse.redirect(new URL("/phone?expired=1", at));
  const pass = await phonePass();
  if (!pass) return NextResponse.redirect(new URL("/phone?expired=1", at));
  const response = NextResponse.redirect(new URL(`/phone?${new URLSearchParams({ pass })}`, at));
  response.cookies.set({ name: PHONE_COOKIE, ...phoneCookie(pass) });
  return response;
}
