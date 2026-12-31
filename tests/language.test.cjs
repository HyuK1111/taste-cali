const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {parseHTML}=require('linkedom');
const api=require('../agenda.js');
const {translate}=require('../agenda-language.js');
const content=require('../agenda-data.json');
const report=require('../seo-build-report.json');
const root=path.resolve(__dirname,'..');
const document=parseHTML(fs.readFileSync(path.join(root,'index.html'),'utf8')).document;
const rows=api.visibleEvents(content,new Date(report.builtAt));

test('English remains default; flag-only language controls identify Colombia and the United Kingdom',()=>{
 assert.equal(document.documentElement.lang,'en');
 const en=document.querySelector('[data-language-choice="en"]');
 const es=document.querySelector('[data-language-choice="es"]');
 assert.equal(en.getAttribute('aria-pressed'),'true');
 assert.equal(es.getAttribute('aria-pressed'),'false');
 assert.equal(en.textContent.trim(),'');assert.equal(es.textContent.trim(),'');
 assert.ok(en.querySelector('#agenda-uk-diagonals'));
 assert.ok(en.querySelector('rect[fill="#012169"]'));
 for(const fill of ['#FCD116','#003893','#CE1126'])assert.ok(es.querySelector('path[fill="'+fill+'"]'));
 assert.equal(['Cali plans,','as organised','as it gets.'].map(s=>translate(s,'es')).join(' '),
  'Planes en Cali, organizados, pero con sabor latino.');
});

test('Calendar preserves each occurrence date, Cali timezone and venue in both languages',()=>{
 // The live calendar may have no upcoming classes after the school break.
 const sample=api.visibleEvents(content,new Date('2026-12-14T08:00:00-05:00'));
 assert.ok(sample.some(api.isSalsaClass));assert.ok(sample.some(e=>!api.isSalsaClass(e)));
 for(const row of new Set([...sample,...rows])){
  if(row.provisionalNotice || (row.kind==='class' && !row.startTime && row.date>='2027-01-01')){
   for(const language of ['en','es'])assert.equal(api.calendarLink(row,{language}),null);
   continue;
  }
  const en=new URL(api.calendarLink(row,{language:'en'}));
  const es=new URL(api.calendarLink(row,{language:'es'}));
  for(const key of ['dates','stz','etz','location'])assert.equal(es.searchParams.get(key),en.searchParams.get(key),row.id+' '+key);
  assert.equal(es.searchParams.get('stz'),'America/Bogota');
  assert.equal(es.searchParams.has('recur'),false);
  assert.ok(es.searchParams.get('text'));assert.ok(es.searchParams.get('details'));
 }
});

test('translating cards retains stable IDs and exact Maps/Uber destinations for events and classes',()=>{
 global.document=document;
 try{
  for(const row of rows){
   const en=api.eventCard(row,{language:'en'}),es=api.eventCard(row,{language:'es'});
   assert.equal(es.id,en.id,row.id);
   assert.equal(es.querySelector('time').getAttribute('datetime'),row.date);
   for(const service of ['maps','uber']){
    const selector='[data-service="'+service+'"]';
    assert.equal(es.querySelector(selector)?.getAttribute('href'),en.querySelector(selector)?.getAttribute('href'),row.id+' '+service);
   }
   assert.ok(es.querySelector('.event-title').textContent.trim());
  }
 }finally{delete global.document;}
});

test('returning visitors receive the current language and layout assets',()=>{
 for(const [selector,attribute,file]of [
  ['script[src*="agenda-language.js"]','src','agenda-language.js'],
  ['link[href*="brand-v03.css"]','href','brand-v03.css']
 ]){
  const actual=document.querySelector(selector).getAttribute(attribute);
  const hash=crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex').slice(0,12);
  assert.equal(actual,'./'+file+'?v='+hash);
 }
 const scripts=[...document.querySelectorAll('script[src]')].map(e=>e.getAttribute('src'));
 assert.ok(scripts.findIndex(s=>s.includes('agenda-language.js'))<scripts.findIndex(s=>s.includes('agenda.js')));
});
