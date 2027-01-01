// Cross-checks the three OSM catalogues with each other and with council pins that have no OSM playground within 60 m.
// Usage: node workstreams/osm-source/cross-check.mjs <dir containing osm/osm-Lisboa.json>   (run from the repository root)
import fs from 'fs';
const [S]=process.argv.slice(2); const j=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const KX=86800,KY=111320, d=(a,b)=>Math.hypot((a.lat-b.lat)*KY,(a.lon-b.lon)*KX);
const places=j('public/data/places.json'); const play=j(`${S}/osm/osm-Lisboa.json`).elements.filter(e=>e.tags?.leisure==='playground').map(e=>({id:e.type+'/'+e.id,pts:e.lat?[e]:(e.geometry??(e.members??[]).flatMap(m=>m.geometry??[]))}));
const lo=j('data/catalogue/lisboa-osm.json').places.map(p=>({id:p.id,name:p.values.name,...p.values}));
const miss=places.filter(p=>p.source==='lisbonPlay').filter(p=>Math.min(...play.flatMap(o=>o.pts.map(q=>d(p,q))))>60);
for(const p of miss){const n=lo.map(l=>[l.id,l.name,Math.round(d(p,l))]).sort((a,b)=>a[2]-b[2])[0];console.log(p.id,p.name,'|',p.address,'| nearest new:',...n)}
const all=['oeiras','lisboa-osm','amadora'].flatMap(f=>j(`data/catalogue/${f}.json`).places.map(p=>({id:p.id,name:p.values.name,...p.values})));
const nn=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
all.forEach((a,i)=>all.slice(i+1).forEach(b=>{if(d(a,b)<250||nn(a.name)===nn(b.name))console.log('PAIR',a.id,b.id,Math.round(d(a,b)),a.name,'/',b.name)}));
for(const a of all) for(const p of places) if(p.municipality!=='Amadora'&&d(a,p)<100) console.log('NEAR',a.id,a.name,p.id,p.name,p.kind,Math.round(d(a,p)));
