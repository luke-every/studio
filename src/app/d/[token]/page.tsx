import { notFound } from "next/navigation";

import { SharedPrototype } from "@/components/share/shared-prototype";
import { collaborators } from "@/lib/registry/select";
import { mintReviewToken } from "@/lib/review";
import { versionSegment } from "@/lib/registry/version";
import { getPrototype } from "@/lib/registry";
import { resolveShareToken } from "@/lib/share";

/**
 * A version's copy document by itself, to read: for somebody without the password (a stakeholder). The link is a share link's token, which names one version
 * and is signed, so it opens this version's words and nothing else. Nothing on the page can be changed.
 */
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

async function find(token: string) {
  const named = await resolveShareToken(token);
  const prototype = named ? await getPrototype(named.slug) : null;
  const version = prototype?.versions.find((item) => item.key === named?.key);
  return prototype && version ? { prototype, version } : null;
}

export async function generateMetadata({ params }: Props) {
  const found = await find((await params).token);
  return {
    title: found
      ? `Copy · ${found.prototype.name} ${found.version.version}`
      : "Studio",
    robots: { index: false },
  };
}

export default async function CopyDocumentPage({ params }: Props) {
  const { token } = await params;
  const found = await find(token);
  if (!found) notFound();
  const { prototype, version } = found;
  // The same page as a share link, opened on the document: to read and comment on, with the prototype beside it.
  // A version with no prototype to open has no copy to show either: the words are read from what was pushed.
  if (!version.url) notFound();
  return (
    <SharedPrototype
      name={prototype.name}
      description={prototype.description}
      people={collaborators(prototype)}
      updatedAt={prototype.updatedAt}
      version={{
        // The live version (on this machine, never pushed) is its running dev server: the studio's address for it sends the page there, under the name the studio was opened by.
        label: version.live ? "Live" : version.version,
        url: version.url,
        readyForDev: !!version.readyForDev,
      }}
      slug={prototype.slug}
      versionKey={version.key}
      docs={{}}
      token={token}
      stakeholder
      review={mintReviewToken(prototype.slug, versionSegment(version.key), {
        forever: true,
      })}
    />
  );
}
