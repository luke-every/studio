import { NextResponse, type NextRequest } from "next/server";

import { githubAccount, studioPerson } from "@/lib/members";
import { doorOn, openSession, SESSION_COOKIE } from "@/lib/session";

/**
 * Who is using the studio, as the studio knows them: their name and picture. Deployed, it is whoever is signed in (`signedIn`, so they
 * can sign out). On a Mac it is whoever the Mac app is signed in to GitHub as: the studio there runs with their sign-in.
 */
export async function GET(request: NextRequest) {
  const none = () => NextResponse.json({ error: "Nobody is signed in." }, { status: 401 });
  if (doorOn()) {
    const session = await openSession(request.cookies.get(SESSION_COOKIE)?.value);
    if (!session) return none();
    return NextResponse.json({ name: session.name, image: session.avatar, login: session.login, signedIn: true }, { headers: { "cache-control": "no-store" } });
  }
  const token = process.env.STUDIO_GITHUB_TOKEN?.trim();
  const account = token ? await githubAccount(token) : null;
  if (!account) return none();
  const person = await studioPerson(account);
  return NextResponse.json({ name: person.name, image: person.avatar, login: person.login, signedIn: false }, { headers: { "cache-control": "no-store" } });
}
