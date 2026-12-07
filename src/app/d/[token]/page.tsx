import { notFound } from "next/navigation";

import { CopyDocPage } from "@/components/share/copy-doc-page";
import { getPrototype } from "@/lib/registry";
import { resolveShareToken } from "@/lib/share";

/**
 * A version's copy document by itself, to read: for somebody without the password (a stakeholder). The link is a share link's token, which names one version
 * and is signed, so it opens this version's words and nothing else. Nothing on the page can be changed.
 */
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ l?: string }> };

async function find(token: string) {
  const named = await resolveShareToken(token);
  const prototype = named ? await getPrototype(named.slug) : null;
  const version = prototype?.versions.find((item) => item.key === named?.key);
  return prototype && version ? { prototype, version } : null;
}

export async function generateMetadata({ params }: Props) {
  const found = await find((await params).token);
  return { title: found ? `Copy · ${found.prototype.name} ${found.version.version}` : "Studio", robots: { index: false } };
}

export default async function CopyDocumentPage({ params, searchParams }: Props) {
  const { token } = await params;
  const found = await find(token);
  if (!found) notFound();
  // The languages a request for translations asked for, from the link; anything that isn't a language is dropped by the page.
  const languages = ((await searchParams).l ?? "").split(",").filter(Boolean);
  return <CopyDocPage token={token} slug={found.prototype.slug} versionKey={found.version.key} name={found.prototype.name} description={found.prototype.description} versionLabel={found.version.version} languages={languages} />;
}
