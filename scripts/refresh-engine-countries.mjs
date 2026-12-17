/**
 * Refreshes src/lib/engines/supported-countries.json from Bright Data's public country lists.
 *   node scripts/refresh-engine-countries.mjs
 * Review the diff, run the tests, and commit it like any other change.
 */
import { writeFile } from "node:fs/promises";

const BASE = "https://raw.githubusercontent.com/brightdata/answer-engines-country-codes/main";
const FILES = { chatgpt: "chatgpt_countries.csv", google_aimode: "google_aimode_countries.csv" };
const OUTPUT = "src/lib/engines/supported-countries.json";

async function fetchCodes(file) {
  const response = await fetch(`${BASE}/${file}`);
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);

  const [header, ...rows] = (await response.text()).split(/\r?\n/).filter(Boolean);
  if (!/^country code/i.test(header)) throw new Error(`${file}: unexpected header "${header}"`);

  const codes = rows.map((row) => row.split(",")[0].trim().toUpperCase()).filter((code) => /^[A-Z]{2}$/.test(code));
  // A sanity floor: refuse to overwrite a good snapshot with a broken download.
  if (codes.length < 100) throw new Error(`${file}: only ${codes.length} codes, refusing to write`);
  return [...new Set(codes)].sort();
}

function formatList(codes) {
  const lines = [];
  for (let i = 0; i < codes.length; i += 16) {
    lines.push("      " + codes.slice(i, i + 16).map((code) => `"${code}"`).join(", "));
  }
  return `[\n${lines.join(",\n")}\n    ]`;
}

const engines = {};
for (const [engine, file] of Object.entries(FILES)) engines[engine] = await fetchCodes(file);

const json = `{
  "generatedAt": "${new Date().toISOString().slice(0, 10)}",
  "source": "https://github.com/brightdata/answer-engines-country-codes",
  "engines": {
${Object.entries(engines).map(([engine, codes]) => `    "${engine}": ${formatList(codes)}`).join(",\n")}
  }
}
`;

await writeFile(OUTPUT, json);
console.log(Object.entries(engines).map(([engine, codes]) => `${engine}: ${codes.length} countries`).join(", "));
