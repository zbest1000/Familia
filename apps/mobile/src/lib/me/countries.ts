import { t } from "@familia/copy";
import { CountryCode } from "@familia/domain";

export type Country = { code: CountryCode; name: string };

/** The names come from our own words: the language engine of the app doesn't know them. */
export const countryName = (code: CountryCode): string => t("en", `country.${code}`);

/** Every country, by its name. */
export const COUNTRIES: Country[] = CountryCode.options
  .map((code) => ({ code, name: countryName(code) }))
  .sort((a, b) => (a.name < b.name ? -1 : 1));

/** As it is compared: "cote" finds "Côte d’Ivoire". */
const plain = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** Those that have the text at the start of a word. Those that begin with it come first. */
export function findCountries(text: string): Country[] {
  const wanted = plain(text);
  if (!wanted) return [];
  const names = COUNTRIES.map((country) => ({ country, name: plain(country.name) }));
  const first = names.filter(({ name }) => name.startsWith(wanted));
  const others = names.filter(
    ({ name }) => !name.startsWith(wanted) && ` ${name}`.includes(` ${wanted}`),
  );
  return [...first, ...others].map(({ country }) => country);
}
