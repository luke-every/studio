import { workingCopiesOn } from "@/lib/local-mode";
import { getPrototypes } from "@/lib/registry";

import { ReviewsView } from "./reviews-view";

// Not declared at all on a Mac, where every page is made when it is asked for (see the layout): a route that declares params is treated as prerendered and could not be.
export const generateStaticParams = workingCopiesOn()
  ? undefined
  : async () => {
      return (await getPrototypes()).map((prototype) => ({
        slug: prototype.slug,
      }));
    };

/** A prototype pushed after the last build still opens: its page is made on first visit. */
export const dynamicParams = true;

export default function ReviewsPage() {
  return <ReviewsView />;
}
