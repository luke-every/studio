import { redirect } from "next/navigation";

import { Welcome } from "@/components/welcome/welcome";
import { isUnlocked } from "@/lib/gate";
import { getPrototypes } from "@/lib/registry";
import { latestPictures } from "@/lib/registry/select";
import { destination } from "@/lib/session";

/**
 * The door: Sign in with GitHub (see `Welcome` and /api/auth). Someone already in goes straight on. `ask` is someone GitHub signed in
 * who isn't in the studio yet; `problem` is what went wrong on the way back from GitHub.
 */
export default async function UnlockPage({ searchParams }: PageProps<"/unlock">) {
  const { next, ask, problem } = await searchParams;
  const to = destination(typeof next === "string" ? next : null);
  if (await isUnlocked()) redirect(to);

  return <Welcome next={to} ask={ask === "1"} problem={typeof problem === "string" ? problem : undefined} pictures={latestPictures(15, await getPrototypes())} />;
}
