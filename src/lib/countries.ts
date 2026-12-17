/** Markets we could offer. Which of these are actually selectable depends on the engines (see engines/markets.ts). */
export const MARKET_CODES = [
  "ZA", "US", "GB", "AU", "CA", "IE", "NZ", "IN", "SG", "AE", "SA", "EG", "NG", "KE", "GH",
  "TZ", "UG", "ZW", "ZM", "BW", "NA", "MU", "DE", "FR", "ES", "IT", "NL", "BE", "CH", "AT",
  "SE", "NO", "DK", "FI", "PL", "PT", "GR", "CZ", "RO", "HU", "TR", "IL", "BR", "MX", "AR",
  "CL", "CO", "PE", "JP", "KR", "CN", "HK", "TW", "TH", "VN", "ID", "MY", "PH", "PK", "BD", "LK",
] as const;

export type MarketCode = (typeof MARKET_CODES)[number];

export const POPULAR_MARKETS: readonly MarketCode[] = [
  "ZA", "US", "GB", "AU", "CA", "IN", "NG", "KE", "DE", "FR",
];

const names = new Intl.DisplayNames(["en"], { type: "region" });

export function countryName(code: string) {
  return names.of(code) ?? code;
}

/** Emoji flag from a two-letter code. No network, no image host. */
export function flagEmoji(code: string) {
  return String.fromCodePoint(
    ...[...code.toUpperCase()].map((char) => 127397 + char.charCodeAt(0)),
  );
}

export type CountryOption = { code: MarketCode; name: string; flag: string };

export function toCountryOption(code: MarketCode): CountryOption {
  return { code, name: countryName(code), flag: flagEmoji(code) };
}
