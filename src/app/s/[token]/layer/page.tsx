import { notFound } from "next/navigation";

import { ShareLayer } from "@/components/share/share-layer";
import { collaborators } from "@/lib/registry/select";
import { versionSegment } from "@/lib/registry/version";
import { mintReviewToken } from "@/lib/review";

import { shared } from "../shared";

export const metadata = { robots: { index: false } };

/**
 * The share page's layer over the prototype's own page on a phone: what a press and hold opens there (Comment or Controls), drawn by the
 * studio in a see-through frame the prototype's comment script lays over its page, and taken away again when it closes.
 */
export default async function ShareLayerPage({ params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token;
  const found = await shared(token);
  if (!found) notFound();
  const { prototype, version } = found;
  return (
    <ShareLayer
      name={prototype.name}
      description={prototype.description}
      people={collaborators(prototype)}
      updatedAt={prototype.updatedAt}
      version={{ label: version.version, url: version.url! }}
      slug={prototype.slug}
      token={token}
      review={mintReviewToken(prototype.slug, versionSegment(version.key), { forever: true })}
    />
  );
}
