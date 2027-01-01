// Plan 012 prototype. Run from the repo root: node workstreams/filter-summary/build-prototype.cjs <output.html>
// Needs npm ci. The output embeds published data, so keep it out of Git (Amadora rows are ODbL, see public/data/LICENCE.md).
const fs=require('fs'),out=process.argv[2],R='./',b=f=>fs.readFileSync(f).toString('base64');
const P=JSON.parse(fs.readFileSync(R+'public/data/places.json')),E=JSON.parse(fs.readFileSync(R+'public/data/events.json'));
const by=k=>P.filter(p=>p.kind==k&&p.setting),mix=[];const q=[by('park'),by('playground'),by('library')];while(q.some(x=>x.length))q.forEach(x=>x.length&&mix.push(x.shift()));
const p=mix.map(x=>({n:x.name,a:x.address,m:x.municipality,k:x.kind,s:x.setting,g:x.ages,t:x.thumb}));
const e=E.map(x=>({n:x.title,v:x.venue,m:x.municipality,e:x.end,d:x.dates.filter(d=>d>='2027-01-01'&&d<='2027-01-07')})).filter(x=>x.d.length);
const t={};for(const f of fs.readdirSync(R+'public/img/thumbs'))t[f.replace('.webp','')]='data:image/webp;base64,'+b(R+'public/img/thumbs/'+f);
const font=n=>{const d=R+'node_modules/@fontsource-variable/'+n+'/files/';return b(d+fs.readdirSync(d).find(f=>f.endsWith('latin-wght-normal.woff2')&&!f.includes('ext')))};
let h=fs.readFileSync(__dirname+'/prototype.template.html','utf8');for(const [k,v] of Object.entries({__P__:JSON.stringify(p),__E__:JSON.stringify(e),__T__:JSON.stringify(t),__FRED__:font('fredoka'),__NUN__:font('nunito-sans')}))h=h.replace(k,()=>v);
if(!out)throw new Error('Give an output path outside the repo');fs.writeFileSync(out,h);
