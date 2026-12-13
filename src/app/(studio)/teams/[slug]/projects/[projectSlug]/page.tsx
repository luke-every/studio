import { workingCopiesOn } from "@/lib/local-mode";
import { getProjects } from "@/lib/registry";

import { ProjectView } from "./project-view";

export async function generateStaticParams() {
  // On a Mac every page is made when it is asked for (see the layout): nothing to make ahead, and no reading GitHub while building.
  if (workingCopiesOn()) return [];
  return (await getProjects()).map((project) => ({
    slug: project.teamSlug,
    projectSlug: project.slug,
  }));
}

export const dynamicParams = true;

export default function ProjectPage() {
  return <ProjectView />;
}
