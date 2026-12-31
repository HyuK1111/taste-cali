const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const vm=require('node:vm');
const {parseHTML}=require('linkedom');
const root=path.resolve(__dirname,'..');
const report=require('../seo-build-report.json');
const config=require('../seo.config.json');
const content=require('../agenda-data.json');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const document=parseHTML(html).document;
function atBuild(file){
 const now=Date.parse(report.builtAt),RealDate=Date;
 class BuildDate extends RealDate{constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}}
 const context={module:{exports:{}},URL,URLSearchParams,Intl,Date:BuildDate,console};
 vm.runInNewContext(fs.readFileSync(file,'utf8'),context,{filename:file});
 return context.module.exports;
}
const after=atBuild(path.join(root,'agenda.js'));
const rows=after.visibleEvents(content);
const identity=e=>e.weekly&&after.validDate(e.date)?e.id+'-'+e.date:e.id;
test('the built HTML uses the current extract and retains both existing canonical logos',()=>{
 assert.equal(report.dataSha256,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'agenda-data.json'))).digest('hex'));
 assert.ok(document.querySelector('.signature img').getAttribute('src').endsWith('/logo-warm.svg'));
 assert.ok(document.querySelector('link[rel="icon"]').getAttribute('href').endsWith('/logo-fucsia.svg'));
});
test('one agenda in two languages: English canonical and only the approved language variant',()=>{
 assert.equal(document.documentElement.lang,'en');
 assert.equal(document.title,config.title);
 assert.equal(document.querySelectorAll('meta[name="description"]').length,1);
 assert.equal(document.querySelector('meta[name="description"]').content,config.description);
 assert.equal(document.querySelectorAll('link[rel="canonical"]').length,1);
 assert.equal(document.querySelector('link[rel="canonical"]').href,config.canonicalUrl);
 assert.deepEqual(report.pages,['index.html','es/index.html']);
 assert.ok(!fs.existsSync(path.join(root,'en')));
 assert.ok(fs.existsSync(path.join(root,'es/index.html')));
});
test('all current approved occurrences are in the initial HTML once, with stable source IDs',()=>{
 const cards=[...document.querySelectorAll('.event')];
 assert.equal(cards.length,rows.length);
 assert.equal(new Set(cards.map(e=>e.id)).size,cards.length);
 assert.deepEqual(new Set(cards.map(e=>e.id)),new Set(rows.map(identity)));
 for(const row of rows){
  const card=document.getElementById(identity(row));
  assert.ok(card.querySelector('.event-title').textContent.includes(row.title),row.id);
  assert.ok(card.querySelector('time').getAttribute('datetime')===row.date,row.id);
 }
});
test('only approved, unexpired occurrences appear, with the closure and regular Feria pause respected',()=>{
 assert.ok(rows.every(e=>e.approvedForPublication===true&&e.status!=='completed'));
 assert.ok(!rows.some(e=>e.weekly&&['2026-12-07','2026-12-08'].includes(e.date)));
 assert.ok(!rows.some(e=>e.weekly&&e.date>='2026-12-24'&&e.date<='2026-12-30'&&!e.classDates?.includes(e.date)));
 for(const row of rows)assert.ok(!after.eventEndsAt(row)||after.eventEndsAt(row)>new Date(report.builtAt));
 for(let i=1;i<rows.length;i++)assert.ok((rows[i-1].date+' '+(rows[i-1].startTime||'99:99'))<=(rows[i].date+' '+(rows[i].startTime||'99:99')));
});
test('Calendar uses the card date in Cali and route actions retain specific destinations without visitor location',()=>{
 for(const row of rows)for(const action of ['calendarLink','directionsLink','uberLink']){
  const url=after[action](row);
  if(url&&action==='calendarLink'){
   const u=new URL(url);assert.equal(u.searchParams.get('stz'),'America/Bogota');
   assert.equal(u.searchParams.get('etz'),'America/Bogota');
   assert.ok(!u.searchParams.get('recur'));
   const dates=u.searchParams.get('dates');
   const start=dates.split('/')[0];
   if(start.length===8)assert.equal(start,row.date.replaceAll('-',''));
   else assert.equal(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',dateStyle:'short'}).format(new Date(start.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/,'$1-$2-$3T$4:$5:$6Z'))),new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',dateStyle:'short'}).format(new Date(row.date+'T12:00:00-05:00')));
  }
  if(url&&action==='directionsLink'){
   const u=new URL(url);assert.equal(u.hostname,'www.google.com');
   assert.ok(u.searchParams.get('destination').includes(row.venue));
   assert.ok(u.searchParams.get('destination').includes(row.address));
   assert.equal(u.searchParams.has('origin'),false);
  }
  if(url&&action==='uberLink'){
   const u=new URL(url);assert.equal(u.hostname,'m.uber.com');
   const drop=JSON.parse(u.searchParams.get('drop[0]'));
   assert.ok(Number.isFinite(drop.latitude)&&Number.isFinite(drop.longitude));
   assert.ok(drop.id&&drop.addressLine1);assert.equal(u.searchParams.has('pickup'),false);
  }
 }
});
test('the prerendered action links are the same links the app creates for each date',()=>{
 for(const row of rows){
  const card=document.getElementById(identity(row));
  for(const [service,fn]of [['calendar','calendarLink'],['maps','directionsLink'],['uber','uberLink']]){
   const expected=after[fn](row)||(service==='maps'?after.httpsUrl(row.mapsSearchUrl):null);
   const control=card.querySelector('[data-service="'+service+'"]');
   if(expected)assert.equal(control.getAttribute('href'),expected,service+' '+identity(row));
   else if(service!=='calendar')assert.equal(control,null);
  }
 }
});
test('Today, Monday-to-Sunday week, category and school filters constrain the displayed occurrences',()=>{
 const cases=[{mode:'day',date:'2026-12-08'},{mode:'week',date:'2026-12-21'},{category:'music'},{category:'classes'},
  {view:'classes'},{view:'classes',mode:'day',date:'2026-12-09'},
  {view:'classes',mode:'week',date:'2026-12-14',school:'Salsa Pura'}];
 for(const selection of cases){
  const found=after.filterEvents(content,selection);
  for(const row of found){
   assert.equal(after.isSalsaClass(row),selection.view==='classes');
   if(selection.mode==='day')assert.equal(row.date,selection.date);
   if(selection.mode==='week'){
    const day=new Date(selection.date+'T12:00:00Z');day.setUTCDate(day.getUTCDate()-(day.getUTCDay()+6)%7);
    const end=new Date(day);end.setUTCDate(end.getUTCDate()+6);
    assert.ok(row.date>=day.toISOString().slice(0,10)&&row.date<=end.toISOString().slice(0,10));
   }
   if(selection.category)assert.equal(row.primaryCategory,selection.category);
   if(selection.school)assert.equal(row.school||row.venue,selection.school);
  }
 }
});
test('embedded data are byte-equivalent JSON, escaped safely, and provide an offline fallback',()=>{
 const script=document.getElementById('agenda-initial-data');
 assert.deepEqual(JSON.parse(script.textContent),content);
 assert.ok(!script.textContent.includes('<'));
 const note=document.querySelector('noscript').textContent;
 assert.ok(note.includes('Browse events and salsa classes below'));
});
test('sitemap lists both language canonicals, without filters or fragment URLs',()=>{
 const xml=fs.readFileSync(path.join(root,'sitemap.xml'),'utf8');
 const locations=[...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(x=>x[1]);
 assert.deepEqual(locations,[config.canonicalUrl,new URL('es/',config.canonicalUrl).href]);
 assert.ok(!locations.some(x=>new URL(x).hash||new URL(x).search));
 assert.ok(!fs.existsSync(path.join(root,'robots.txt')));
});
test('review stays noindex and production is indexable; schema describes the same agenda',()=>{
 const robots=document.querySelector('meta[name="robots"]');
 if(report.mode==='production-candidate')assert.equal(robots,null);
 else assert.equal(robots.getAttribute('content'),'noindex, nofollow');
 const schema=JSON.parse(document.getElementById('taste-cali-schema').textContent);
 assert.deepEqual(schema['@graph'].map(x=>x['@type']),['WebSite','CollectionPage']);
 assert.ok(!JSON.stringify(schema).includes('"@type":"Event"'));
 assert.equal(schema['@graph'][1].url,config.canonicalUrl);
});
