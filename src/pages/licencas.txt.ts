// The licence texts of the packages shipped to browsers (the bundles carry no notices), read at build time.
// Libraries bundled inside a listed package are found through its dependencies. Add a line for each new package.
// A package that publishes its notice in the README is handled explicitly.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const shipped = [
  'leaflet', 'maplibre-gl', '@maplibre/maplibre-gl-leaflet',
  '@fontsource-variable/fredoka', '@fontsource-variable/nunito-sans',
];

function collect(names: string[]) {
  const texts = new Map<string, string>();
  const visit = (name: string) => {
    if (texts.has(name) || name.startsWith('@types/')) return; // types are not shipped
    const dir = join(process.cwd(), 'node_modules', name);
    if (!existsSync(dir)) throw new Error(`licencas.txt: ${name} is not installed`);
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
    const readmeNotice = name === 'murmurhash-js' && readFileSync(join(dir, 'README.md'), 'utf8').split('## License (MIT)')[1]?.trim();
    if (name === 'murmurhash-js' && !readmeNotice) throw new Error('licencas.txt: missing murmurhash-js MIT notice');
    if (!file && !pkg.license) throw new Error(`licencas.txt: no licence for ${name}`);
    const author = typeof pkg.author === 'string' ? pkg.author : pkg.author?.name;
    texts.set(name, file
      ? readFileSync(join(dir, file), 'utf8').trim()
      : readmeNotice || [`Licence: ${pkg.license}`, author && `Author: ${author.replace(/\s*<[^>]*>/, '')}`, `https://www.npmjs.com/package/${name}`].filter(Boolean).join('\n'));
    Object.keys(pkg.dependencies ?? {}).forEach(visit);
  };
  names.forEach(visit);
  return texts;
}

export function GET() {
  const body = [...collect(shipped)].map(([name, text]) => `===== ${name} =====\n\n${text}\n`).join('\n\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
