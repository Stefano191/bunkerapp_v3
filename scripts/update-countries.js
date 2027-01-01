/**
 * Refreshes the countries the app knows:
 *   - src/domain/countries.data.json: every country's name in the app's languages, and
 *     the codes of the countries the server lists;
 *   - assets/flags/*.png and src/components/flag-images.ts: a round flag for each.
 *
 * Reading the server's list needs an account:
 *   HWT_USER=name HWT_PASSWORD=... npm run countries
 * Without one the listed countries are left as they were. Add `--force` to fetch all
 * flags again.
 */
const fs = require('node:fs');
const path = require('node:path');

const { Resvg } = require('@resvg/resvg-js');

const root = path.resolve(__dirname, '..');
const dataFile = path.join(root, 'src/domain/countries.data.json');
const flagDir = path.join(root, 'assets/flags');
const imagesFile = path.join(root, 'src/components/flag-images.ts');
const aliases = require('../src/domain/country-aliases.json');

const SERVER = process.env.HWT_URL ?? 'https://bunkerapp.nl';
/** Round flags under the MIT licence: https://github.com/HatScripts/circle-flags */
const CIRCLE_FLAGS = 'https://hatscripts.github.io/circle-flags';
/** Builders that are no country, or no longer one; their flags are the server's own. */
const SERVER_FLAGS = ['ddr', 'navo', 'jood'];
const OTHER_FLAGS = ['gb-sct', 'yu'];
/** The size of the server's flags, which the map is drawn for. */
const FLAG_SIZE = 48;

// ISO 3166-1, and Kosovo.
const CODES = (
  'ad ae af ag ai al am ao aq ar as at au aw ax az ba bb bd be bf bg bh bi bj bl bm bn bo bq br ' +
  'bs bt bv bw by bz ca cc cd cf cg ch ci ck cl cm cn co cr cu cv cw cx cy cz de dj dk dm do dz ' +
  'ec ee eg eh er es et fi fj fk fm fo fr ga gb gd ge gf gg gh gi gl gm gn gp gq gr gs gt gu gw ' +
  'gy hk hm hn hr ht hu id ie il im in io iq ir is it je jm jo jp ke kg kh ki km kn kp kr kw ky ' +
  'kz la lb lc li lk lr ls lt lu lv ly ma mc md me mf mg mh mk ml mm mn mo mp mq mr ms mt mu mv ' +
  'mw mx my mz na nc ne nf ng ni nl no np nr nu nz om pa pe pf pg ph pk pl pm pn pr ps pt pw py ' +
  'qa re ro rs ru rw sa sb sc sd se sg sh si sj sk sl sm sn so sr ss st sv sx sy sz tc td tf tg ' +
  'th tj tk tl tm tn to tr tt tv tw tz ua ug um us uy uz va vc ve vg vi vn vu wf ws xk ye yt za ' +
  'zm zw'
).split(' ');

const languages = fs
  .readdirSync(path.join(root, 'src/i18n/locales'))
  .filter((file) => file.endsWith('.json'))
  .map((file) => file.replace('.json', ''))
  .sort();

const plain = (name) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f\s\-'’.()]/g, '')
    .toLowerCase();

function countryNames() {
  const displays = languages.map(
    (language) => new Intl.DisplayNames([language === 'no' ? 'nb' : language], { type: 'region' }),
  );
  return Object.fromEntries(
    CODES.map((code) => [code, displays.map((names) => names.of(code.toUpperCase()))]),
  );
}

async function fetchOk(url, init) {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  return response;
}

async function serverRows() {
  const login = await fetchOk(`${SERVER}/authentication_service/api/authenticate/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: process.env.HWT_USER,
      password: process.env.HWT_PASSWORD,
      license: '',
      cpu: null,
      language: 'en',
    }),
  });
  const token = (await login.text()).trim().replace(/^"|"$/g, '');
  const response = await fetchOk(`${SERVER}/location_service/api/location/countries`, {
    headers: { Authorization: token },
  });
  return response.json();
}

/** The same rules as `codeOfServerCountry` in src/domain/countries.ts. */
function codeOf(row, byName) {
  const names = [row.countrynameen, row.countryname].map((name) => plain(name ?? ''));
  for (const name of names) if (aliases[name]) return aliases[name];
  const iso = String(row.iso_code ?? '').toLowerCase();
  const code = iso === 'uk' ? 'gb' : iso;
  if (CODES.includes(code)) return code;
  return names.map((name) => byName.get(name)).find(Boolean);
}

async function listedCodes(names, previous) {
  if (!process.env.HWT_USER || !process.env.HWT_PASSWORD) {
    console.log('No HWT_USER/HWT_PASSWORD: the listed countries are unchanged.');
    return previous;
  }
  const byName = new Map();
  for (const [code, translated] of Object.entries(names)) {
    for (const language of ['en', 'nl']) {
      byName.set(plain(translated[languages.indexOf(language)]), code);
    }
  }
  const rows = await serverRows();
  const unknown = [];
  const codes = rows.map((row) => {
    const code = codeOf(row, byName);
    if (!code) unknown.push(`${row.countryname} / ${row.countrynameen}`);
    return code;
  });
  const listed = [...new Set(codes.filter(Boolean))].sort();
  console.log(`${rows.length} server rows: ${listed.length} countries.`);
  if (unknown.length > 0) {
    console.warn(`Not recognised (add to country-aliases.json):\n  ${unknown.join('\n  ')}`);
    process.exitCode = 1;
  }
  return listed;
}

async function circleFlag(name) {
  const text = await (await fetchOk(`${CIRCLE_FLAGS}/flags/${name}`)).text();
  // Some are links to another flag, served as its file name.
  return text.startsWith('<') ? text : circleFlag(text.trim());
}

async function flagPng(code) {
  if (SERVER_FLAGS.includes(code)) {
    const response = await fetchOk(`${SERVER}/assets/img/flags/${code}.png`);
    return Buffer.from(await response.arrayBuffer());
  }
  const svg = await circleFlag(`${code}.svg`);
  return new Resvg(svg, { fitTo: { mode: 'width', value: FLAG_SIZE } }).render().asPng();
}

async function writeFlags(codes) {
  fs.mkdirSync(flagDir, { recursive: true });
  const force = process.argv.includes('--force');
  const wanted = codes.filter(
    (code) => force || !fs.existsSync(path.join(flagDir, `${code}.png`)),
  );
  const missing = [];
  for (let start = 0; start < wanted.length; start += 12) {
    await Promise.all(
      wanted.slice(start, start + 12).map(async (code) => {
        try {
          fs.writeFileSync(path.join(flagDir, `${code}.png`), await flagPng(code));
        } catch (error) {
          missing.push(`${code} (${error.message})`);
        }
      }),
    );
  }
  if (missing.length > 0) {
    console.warn(`Without a flag:\n  ${missing.join('\n  ')}`);
    process.exitCode = 1;
  }
  const licence = await (
    await fetchOk('https://raw.githubusercontent.com/HatScripts/circle-flags/gh-pages/LICENSE.md')
  ).text();
  fs.writeFileSync(
    path.join(flagDir, 'LICENSE'),
    `Country flags from circle-flags (https://github.com/HatScripts/circle-flags);\n` +
      `${SERVER_FLAGS.join(', ')} are from ${SERVER}.\n\n${licence}`,
  );
}

function writeImages() {
  const codes = fs
    .readdirSync(flagDir)
    .filter((file) => file.endsWith('.png'))
    .map((file) => file.replace('.png', ''))
    .sort();
  const entries = codes.map((code) => {
    const key = /^[a-z]+$/.test(code) ? code : `'${code}'`;
    return `  ${key}: require('../../assets/flags/${code}.png'),`;
  });
  fs.writeFileSync(
    imagesFile,
    `/* Written by scripts/update-countries.js. */\n` +
      `export const FLAG_IMAGES: Readonly<Record<string, number>> = {\n${entries.join('\n')}\n};\n`,
  );
  console.log(`${codes.length} flags.`);
}

async function main() {
  const previous = fs.existsSync(dataFile)
    ? JSON.parse(fs.readFileSync(dataFile, 'utf8')).listed
    : [];
  const names = countryNames();
  const listed = await listedCodes(names, previous);
  const rows = Object.entries(names).map(
    ([code, translated]) => `    ${JSON.stringify(code)}: ${JSON.stringify(translated)}`,
  );
  fs.writeFileSync(
    dataFile,
    `{\n  "languages": ${JSON.stringify(languages)},\n` +
      `  "listed": ${JSON.stringify(listed)},\n` +
      `  "names": {\n${rows.join(',\n')}\n  }\n}\n`,
  );
  await writeFlags([...CODES, ...OTHER_FLAGS, ...SERVER_FLAGS]);
  writeImages();
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
