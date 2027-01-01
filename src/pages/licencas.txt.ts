// The licence texts of the packages shipped to browsers (the bundles carry no notices).
// Read at build time: a missing file fails the build. Add a line here for each new package (maplibre-gl next).
import leaflet from '../../node_modules/leaflet/LICENSE?raw';
import fredoka from '../../node_modules/@fontsource-variable/fredoka/LICENSE?raw';
import nunitoSans from '../../node_modules/@fontsource-variable/nunito-sans/LICENSE?raw';

const packages: [string, string][] = [
  ['Leaflet', leaflet],
  ['Fredoka (font)', fredoka],
  ['Nunito Sans (font)', nunitoSans],
];

export function GET() {
  const body = packages.map(([name, licence]) => `===== ${name} =====\n\n${licence.trim()}\n`).join('\n\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
