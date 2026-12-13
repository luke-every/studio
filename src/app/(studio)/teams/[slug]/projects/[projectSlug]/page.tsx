import { workingCopiesOn } from "@/lib/local-mode";
import { getProjects } from "@/lib/registry";

import { ProjectView } from "./project-view";

// Not declared at all on a Mac, where every page is made when it is asked for (see the layout): a route that declares params is treated as prerendered and could not be.
export const generateStaticParams = workingCopiesOn()
  ? undefined
  : async () => {
      return (await getProjects()).map((project) => ({
        slug: project.teamSlug,
        projectSlug: project.slug,
      }));
    };

export const dynamicParams = true;

export default function ProjectPage() {
  return <ProjectView />;
}
