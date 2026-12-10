import { StudioStar } from "@/components/ui/studio-star";
import { Welcome } from "@/components/welcome/welcome";
import { getPrototypes } from "@/lib/registry";
import { latestPictures } from "@/lib/registry/select";

/**
 * The welcome, to look at from inside the studio. `/unlock` sends anyone
 * already in straight on, so this is the way to see the door without a
 * private window. It works the same: the password still opens the studio.
 *
 * For now it also shows the 3D star large in a corner, to judge it at a size
 * the loaders don't give it. Not on `/unlock`.
 */
export default async function SplashPage() {
  return (
    <>
      <Welcome next="/" pictures={latestPictures(15, await getPrototypes())} />
      <div className="pointer-events-none fixed right-8 bottom-8 z-[var(--z-raised)]">
        <StudioStar className="size-80" />
      </div>
    </>
  );
}
