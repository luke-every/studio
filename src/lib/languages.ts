/**
 * The languages a prototype's copy can be in. English is the prototype's own `copy.ts`; the others are files beside it (`copy.de.ts`, …) holding the lines they
 * translate under the same keys. These are the languages of the website's Storyblok space.
 */
export const LANGUAGES = [
  { id: "en", name: "English" },
  { id: "de", name: "German" },
  { id: "nl", name: "Dutch" },
  { id: "fr", name: "French" },
] as const;
export type LanguageId = (typeof LANGUAGES)[number]["id"];
export const isLanguage = (value: unknown): value is LanguageId => LANGUAGES.some((one) => one.id === value);
export const languageName = (id: string) => LANGUAGES.find((one) => one.id === id)?.name ?? id;
