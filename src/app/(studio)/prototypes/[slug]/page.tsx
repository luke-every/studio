import { workingCopiesOn } from "@/lib/local-mode";
import { PrototypeView } from "./prototype-view";
import { getPrototypes } from "@/lib/registry";

export async function generateStaticParams() {
  // On a Mac every page is made when it is asked for (see the layout): nothing to make ahead, and no reading GitHub while building.
  if (workingCopiesOn()) return [];
  return (await getPrototypes()).map((prototype) => ({ slug: prototype.slug }));
}

/** A prototype pushed after the last build still opens: its page is made on first visit. */
export const dynamicParams = true;

export default function PrototypePage() {
  return <PrototypeView />;
}
