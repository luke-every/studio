import { notFound } from "next/navigation";

import { SharedPrototype } from "@/components/share/shared-prototype";
import { getPrototype } from "@/lib/registry";
import { copyWriterFor } from "@/lib/registry/copy-requests";
import { collaborators } from "@/lib/registry/select";
import { versionSegment } from "@/lib/registry/version";
import { mintReviewToken } from "@/lib/review";
import { mintShareToken } from "@/lib/share";

import { CopyOpened } from "./copy-opened";

/**
 * A copy request, for the person asked: the version it was made on, in Content mode as themselves, and none of the studio around it. The link carries a
 * key that is theirs alone, which says who they are: nobody signs in and there is no password. Made when it is asked for, since requests are made after the build.
 */
export const dynamic = "force-dynamic";

async function find(slug: string, id: string, key: string | undefined) {
  try {
    const { request, writer } = await copyWriterFor(slug, id, key ?? "");
    const prototype = await getPrototype(slug);
    const version = prototype?.versions.find((item) => !item.live && !item.blank && item.version === request.version);
    return prototype && version?.url ? { prototype, writer, version, languages: request.languages ?? [], message: request.message ?? "" } : null;
  } catch {
    return null;
  }
}

type Props = { params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ k?: string }> };

export async function generateMetadata({ params, searchParams }: Props) {
  const { slug, id } = await params;
  const found = await find(slug, id, (await searchParams).k);
  return { title: found ? `Copy · ${found.prototype.name} ${found.version.version}` : "Studio", robots: { index: false } };
}

export default async function CopyPage({ params, searchParams }: Props) {
  const { slug, id } = await params;
  const { k: key } = await searchParams;
  const found = await find(slug, id, key);
  if (!found || !key) notFound();
  const { prototype, writer, version, languages, message } = found;

  return (
    <>
      <CopyOpened slug={slug} id={id} keyOf={key} />
      <SharedPrototype
        name={prototype.name}
        description={prototype.description}
        people={collaborators(prototype)}
        updatedAt={prototype.updatedAt}
        version={{ label: version.version, url: version.url!, readyForDev: !!version.readyForDev }}
        slug={prototype.slug}
        versionKey={version.key}
        docs={{}}
        languages={languages}
        asked={{ message }}
        // What lets this one version's words be read and suggested on, and nothing else.
        token={mintShareToken(prototype.slug, version.key)}
        review={mintReviewToken(prototype.slug, versionSegment(version.key), { forever: true })}
        reviewer={{ name: writer.name, key }}
      />
    </>
  );
}
