// Checks the Storyblok mapping: reading a story's words, matching them to a prototype's lines, and reading a pasted address. Run: node --experimental-strip-types --no-warnings scripts/check-storyblok.mjs
import assert from "node:assert/strict";
import { checkPairing, pageTags, storyBlocks } from "../src/lib/storyblok-pairing.ts";
import { buildSnapshot, copyTree, fingerprint, writeField, guessFlag, matchCopy, parseStoryAddress, readRichText, renderCopy, schemaChanges, scopeSections, settledMappings, storyFields, tally, tidy } from "../src/lib/storyblok.ts";

const doc = (text) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const schemas = {
  global_reviews_carousel: { title: { type: "text" }, background_color: { type: "text" }, review_item: { type: "bloks" } },
  subcomponent_expert_review_item: { name_credentials: { type: "text" }, quote: { type: "richtext" }, Image: { type: "asset" }, tag: { type: "text" } },
};
const content = {
  body: [
    {
      _uid: "c1",
      component: "global_reviews_carousel",
      title: "Over 200,000 happy customers",
      review_item: [
        { _uid: "r1", component: "subcomponent_expert_review_item", name_credentials: "Frank P.", quote: doc("It’s great"), Image: { filename: "x.png" }, tag: "" },
        { _uid: "r2", component: "subcomponent_expert_review_item", name_credentials: "Ina", quote: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Linked", marks: [{ type: "link" }] }] }] } },
      ],
    },
    { _uid: "c2", component: "global_reviews_carousel", title: "Over 200,000 happy customers", review_item: [] },
  ],
};

const fields = storyFields(content, schemas);
assert.equal(fields.length, 6, "title x2, two names, two quotes; the empty tag and the asset are not words");
const frank = fields.find((f) => f.uid === "r1" && f.field === "quote");
assert.equal(frank.label, "Global reviews carousel (Over 200,000 happy customers) › Expert review item (Frank P.) › Quote");
assert.equal(fields.find((f) => f.uid === "r2" && f.field === "quote").rich, true, "a link makes it read-only");
assert.equal(frank.rich, false);

assert.deepEqual(readRichText(doc("a")), { text: "a", plain: true });
assert.equal(readRichText({ type: "doc", content: [{ type: "paragraph" }] }).text, "");
assert.equal(tidy("  It’s  – ok "), "It's - ok");

const report = matchCopy(
  [
    { key: "hero.title", value: "Over 200,000 happy customers" }, // in both carousels
    { key: "hero.frank", value: "It's great" }, // curly vs straight apostrophe still matches
    { key: "hero.new", value: "Brand new line" },
    { key: "hero.empty", value: "  " },
  ],
  fields,
);
const states = Object.fromEntries(report.lines.map((l) => [l.key, l.state]));
assert.deepEqual(states, { "hero.title": "several", "hero.frank": "matched", "hero.new": "new" });
assert.equal(report.lines.find((l) => l.key === "hero.title").targets.length, 2);
assert.deepEqual(tally(report), { matched: 1, several: 1, isNew: 1, onlyInStory: 3 });
const settled = settledMappings(report);
assert.equal(settled.length, 1);
assert.deepEqual([settled[0].key, settled[0].targets[0].uid, settled[0].targets[0].baseline], ["hero.frank", "r1", "It's great"]);

// A section with no matching line (the navigation) is elsewhere until somebody pulls it in.
const scoped = matchCopy(
  [
    { key: "hero.title", value: "Over 200,000 happy customers", section: "Hero" },
    { key: "hero.cta", value: "Brand new", section: "Hero" },
    { key: "nav.home", value: "Home", section: "Navigation" },
    { key: "nav.cart", value: "Cart", section: "Navigation" },
    { key: "extra.a", value: "Only here", section: "Extra" },
  ],
  fields,
);
const scopes = Object.fromEntries(scopeSections(scoped.lines, ["Extra"]).map((s) => [s.name, s.inScope]));
assert.deepEqual(scopes, { Hero: true, Navigation: false, Extra: true });
assert.equal(scopeSections(scoped.lines, []).find((s) => s.name === "Extra").inScope, false);

assert.deepEqual(parseStoryAddress("https://app.storyblok.com/#/me/spaces/291086118523370/stories/0/0/240822562689587"), { spaceId: 291086118523370, storyId: 240822562689587 });
assert.deepEqual(parseStoryAddress("291086118523370 / 240822562689587"), { spaceId: 291086118523370, storyId: 240822562689587 });
assert.equal(parseStoryAddress("hello"), null);
// The schema snapshot: guesses, a person's choice kept, a skipped field not read, changes named.
assert.equal(guessFlag("background_color", true), "skip");
assert.equal(guessFlag("headline", true), "copy");
assert.equal(guessFlag("kcal", false), "check");
const live = { card: { headline: { type: "text", translatable: true }, kcal: { type: "text", translatable: false }, image: { type: "asset" } } };
const first = buildSnapshot(live, null, "t1");
assert.deepEqual(Object.keys(first.components.card), ["headline", "kcal"], "only fields that can hold words");
const decided = { ...first, components: { card: { ...first.components.card, kcal: { ...first.components.card.kcal, flag: "skip" } } } };
const next = buildSnapshot({ card: { ...live.card, tagline: { type: "text", translatable: true } }, other: { text: { type: "text", translatable: true } } }, decided, "t2");
assert.equal(next.components.card.kcal.flag, "skip", "a person's choice survives a rebuild");
assert.equal(next.components.card.tagline.flag, "copy");
assert.deepEqual(schemaChanges(decided, next), ["Card: Tagline added", "Other is new"]);
assert.deepEqual(schemaChanges(null, next), []);
const skipped = storyFields({ _uid: "x", component: "card", headline: "Hello", kcal: "250" }, live, decided);
assert.deepEqual(skipped.map((f) => f.field), ["headline"], "kcal is skipped by the snapshot");
// Keys in Storyblok's own names: a page-level block by its component (a repeat with its place), a list by its field and place.
const keyed = Object.fromEntries(storyFields(content, schemas).map((f) => [f.key, f.text]));
assert.equal(keyed["global_reviews_carousel.0.title"], "Over 200,000 happy customers");
assert.equal(keyed["global_reviews_carousel.1.title"], "Over 200,000 happy customers");
assert.equal(keyed["global_reviews_carousel.0.review_item.0.name_credentials"], "Frank P.");
assert.equal(keyed["global_reviews_carousel.0.review_item.0.quote"], "It\u2019s great");
const tree = copyTree([{ key: "faq.items.0.question", text: "Q?" }, { key: "faq.items.1.question", text: "Q2" }, { key: "faq.headline", text: "Hi \"you\"" }]);
assert.deepEqual(tree, { faq: { items: [{ question: "Q?" }, { question: "Q2" }], headline: 'Hi "you"' } });
assert.equal(renderCopy(tree), `{\n  faq: {\n    items: [\n      {\n        question: "Q?"\n      },\n      {\n        question: "Q2"\n      }\n    ],\n    headline: "Hi \\"you\\""\n  }\n}`);
// Pairing: a page's components against the story's blocks, by component and order; what doesn't pair is listed.
const map = {
  templateTags: ["BundleContent"],
  components: {
    global_usp_grid_v2: { copyFields: ["headline"], exports: ["GlobalUspGridV2"] },
    global_pillars_v2: { copyFields: ["eyebrow", "headline"], exports: ["GlobalPillarsV2"] },
    faq: { copyFields: ["eyebrow", "headline"], exports: ["FaqComponent"] },
    featured_by: { copyFields: ["headline"], exports: ["FeaturedByComponent"] },
  },
};
const pageSource = `
import { GlobalUspGridV2 } from "@/components/website/usp-grid/GlobalUspGridV2";
import { GlobalPillarsV2 } from "@/components/website/pillars/GlobalPillarsV2";
import { FeaturedByComponent } from "@/components/website/featured-by/FeaturedByComponent";
import { BundleContent } from "@/components/website/bundle-v3/BundleContent";
import { BrandNewSection } from "@/components/website/new/BrandNewSection";
import { HeaderV2 } from "@/components/website/HeaderV2";
export default function P() { return (<><BundleContent/><GlobalUspGridV2/><GlobalPillarsV2/><GlobalPillarsV2/><BrandNewSection/><FeaturedByComponent/></>); }`;
const tags = await pageTags(pageSource);
assert.deepEqual(tags.map((x) => x.tag), ["BundleContent", "GlobalUspGridV2", "GlobalPillarsV2", "GlobalPillarsV2", "BrandNewSection", "FeaturedByComponent"]);
const storyContent = { component: "bundle", body: [
  { _uid: "u", component: "global_usp_grid_v2", items: [{ _uid: "i", component: "subcomponent_usp_item" }] },
  { _uid: "p1", component: "global_pillars_v2", eyebrow: "ONE" },
  { _uid: "faq", component: "faq", headline: "Q" },
] };
const blocks = storyBlocks(storyContent);
assert.deepEqual(blocks.map((b) => b.component), ["global_usp_grid_v2", "global_pillars_v2", "faq"], "root and subcomponents are left out");
const snap = { updatedAt: "t", components: { global_pillars_v2: { eyebrow: { type: "text", translatable: true, flag: "copy" }, headline: { type: "richtext", translatable: true, flag: "copy" }, subtitle: { type: "text", translatable: true, flag: "copy" } } } };
const paired = checkPairing({ tags, story: blocks, map, snapshot: snap });
assert.deepEqual(paired.ready.map((r) => r.component), ["global_usp_grid_v2", "global_pillars_v2"], "the first pillars pairs; the usp grid pairs");
const kinds = paired.needs.map((n) => `${n.kind}:${n.component}`).sort();
assert.deepEqual(kinds, ["block-only-in-story:faq", "field-added:global_pillars_v2", "new-component:BrandNewSection", "no-block:featured_by", "no-block:global_pillars_v2"].sort());

// Writing: a plain field gets the string, a plain rich text gets plain paragraphs (a line each), and a block is found however deep it sits.
const page = { component: "page", _uid: "p", body: [{ component: "faq", _uid: "f", eyebrow: "Old", items: [{ component: "subcomponent_faq_item", _uid: "i", answer: { type: "doc", content: [{ type: "paragraph", attrs: { textAlign: null }, content: [{ type: "text", text: "was" }] }] } }] }] };
const copy = structuredClone(page);
assert.equal(writeField(copy, "f", "eyebrow", "New"), true);
assert.equal(writeField(copy, "i", "answer", "One\nTwo"), true);
assert.equal(copy.body[0].eyebrow, "New");
assert.deepEqual(readRichText(copy.body[0].items[0].answer), { text: "One\nTwo", plain: true });
assert.deepEqual(copy.body[0].items[0].answer.content[0].attrs, { textAlign: null }, "the paragraph keeps its attributes");
assert.equal(writeField(copy, "nope", "eyebrow", "x"), false);
assert.equal(writeField(copy, "f", "missing", "x"), false);
assert.equal(page.body[0].eyebrow, "Old", "the original is untouched");
assert.equal(fingerprint("Don’t  stop"), fingerprint("Don't stop"), "quotes and spaces don't change a fingerprint");
assert.notEqual(fingerprint("a"), fingerprint("b"));
console.log("ok");
