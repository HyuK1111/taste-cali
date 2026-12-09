/* Verification runs against any candidate, independent of a particular snapshot. */
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const {parseHTML}=require('linkedom');
const api=require('../../agenda.js');
const data=require('../../agenda-data.json');
const report=require('../../seo-build-report.json');
const assert=require('node:assert/strict');
const rows=api.visibleEvents(data,new Date(report.builtAt));
const en=parseHTML(fs.readFileSync('index.html','utf8')).document;
const es=parseHTML(fs.readFileSync('es/index.html','utf8')).document;
assert.equal(en.querySelectorAll('.event').length,rows.length);
assert.deepEqual([...en.querySelectorAll('.event')].map(e=>e.id),[...es.querySelectorAll('.event')].map(e=>e.id));
assert.ok(!en.querySelector('meta[name="robots"]'));
assert.equal(en.documentElement.lang,'en');assert.equal(es.documentElement.lang,'es');
assert.equal(en.querySelector('link[rel="alternate"][hreflang="es"]').href,es.querySelector('link[rel="canonical"]').href);
assert.equal(es.querySelector('link[rel="alternate"][hreflang="en"]').href,en.querySelector('link[rel="canonical"]').href);
assert.equal(new Set(rows.map(e=>e.weekly?e.id+'-'+e.date:e.id)).size,rows.length);
for(const event of rows){
 const id=event.weekly?event.id+'-'+event.date:event.id;
 for(const service of ['calendar','maps','uber']){
  const a=en.getElementById(id).querySelector('[data-service="'+service+'"]');
  const b=es.getElementById(id).querySelector('[data-service="'+service+'"]');
  assert.equal(Boolean(a),Boolean(b));
  if(a&&service==='calendar'){
   const first=new URL(a.href),second=new URL(b.href);
   for(const k of ['dates','stz','etz','location'])assert.equal(first.searchParams.get(k),second.searchParams.get(k));
  }else if(a)assert.equal(a.href,b.href);
 }
}
console.log('Candidate verified: '+rows.length+' dated cards; EN/ES identities, SEO and actions match.');
