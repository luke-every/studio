import { Welcome } from "@/components/welcome/welcome";
import { getPrototypes } from "@/lib/registry";
import { latestPictures } from "@/lib/registry/select";

/**
 * The welcome, to look at from inside the studio. `/unlock` sends anyone
 * already in straight on, so this is the way to see the door without a
 * private window. It works the same: signing in with GitHub goes on into the studio.
 */
export default async function SplashPage() {
  return <Welcome next="/" pictures={latestPictures(15, await getPrototypes())} />;
}
