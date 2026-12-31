const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {parseHTML}=require('linkedom');
const api=require('../agenda.js');
const {translate}=require('../agenda-language.js');
const {languageURL,shareURL}=require('../agenda-seo.js');
const config=require('../seo.config.json');
const data=require('../agenda-data.json');
const report=require('../seo-build-report.json');
const root=path.resolve(__dirname,'..');
const docs=Object.fromEntries(['en','es'].map(lang=>[lang,parseHTML(fs.readFileSync(path.join(root,lang==='es'?'es/index.html':'index.html'),'utf8')).document]));
const canonical=lang=>new URL(config.languages[lang].path,config.canonicalUrl).href;

test('both URLs deliver their own title, description, canonical and translated content before JavaScript',()=>{
 for(const [lang,doc]of Object.entries(docs)){
  const entry=config.languages[lang];
  assert.equal(doc.documentElement.lang,lang);
  assert.equal(doc.title,entry.title);
  assert.equal(doc.querySelectorAll('link[rel="canonical"]').length,1);
  assert.equal(doc.querySelector('link[rel="canonical"]').getAttribute('href'),canonical(lang));
  assert.equal(doc.querySelector('meta[name="description"]').getAttribute('content'),entry.description);
  assert.equal(doc.querySelector('meta[property="og:url"]').getAttribute('content'),canonical(lang));
  assert.equal(doc.querySelector('meta[property="og:locale"]').getAttribute('content'),entry.ogLocale);
  assert.equal(doc.querySelector('meta[name="twitter:title"]').getAttribute('content'),entry.title);
  assert.ok(doc.querySelector('h1').textContent.includes(lang==='es'?'organizados, pero':'as organised'));
  assert.ok(doc.querySelector('.intro').textContent.startsWith(lang==='es'?'Una agenda':'A curated'));
  const schema=JSON.parse(doc.querySelector('#taste-cali-schema').textContent);
  assert.deepEqual(schema['@graph'][0].inLanguage,['en','es']);
  assert.equal(schema['@graph'][1].inLanguage,lang);
  assert.equal(schema['@graph'][1].url,canonical(lang));
 }
});

test('language alternates are reciprocal and flags have working crawlable links',()=>{
 for(const doc of Object.values(docs)){
  const links=[...doc.querySelectorAll('link[rel="alternate"][hreflang]')];
  assert.equal(links.length,3);
  for(const code of ['en','es','x-default'])assert.equal(links.find(e=>e.getAttribute('hreflang')===code).getAttribute('href'),canonical(code==='es'?'es':'en'));
  for(const lang of ['en','es']){
   const flag=doc.querySelector('[data-language-choice="'+lang+'"]');
   assert.equal(flag.tagName,'A');
   assert.equal(flag.getAttribute('href'),lang==='es'?'./es/':'./');
  }
 }
});

test('Spanish and English initial HTML contain the same source records and exact occurrence IDs',()=>{
 const en=docs.en,es=docs.es;
 assert.deepEqual(JSON.parse(es.getElementById('agenda-initial-data').textContent),data);
 assert.deepEqual([...es.querySelectorAll('.event')].map(e=>e.id),[...en.querySelectorAll('.event')].map(e=>e.id));
 assert.equal(es.querySelectorAll('.event').length,report.cards);
 for(const card of en.querySelectorAll('.event')) {
  const english=card.querySelector('.event-kind').textContent;
  assert.equal(es.getElementById(card.id).querySelector('.event-kind').textContent,translate(english,'es'));
 }
 if(report.cards){
  assert.equal(es.querySelector('.event-control-label').textContent,'Detalles');
  assert.equal(es.querySelector('[data-service="calendar"] .service-text').textContent,'Añadir al calendario');
 }else{
  assert.equal(es.getElementById('agenda-empty').hidden,false);
  assert.equal(es.querySelector('#agenda-empty h3').textContent,'Pronto habrá más planes');
  assert.equal(docs.en.querySelector('#agenda-empty h3').textContent,'More plans coming soon');
 }
});

test('every static Spanish Calendar date and route destination matches its English occurrence',()=>{
 for(const card of docs.en.querySelectorAll('.event')){
  const es=docs.es.getElementById(card.id);
  for(const service of ['maps','uber'])assert.equal(es.querySelector('[data-service="'+service+'"]')?.getAttribute('href'),card.querySelector('[data-service="'+service+'"]')?.getAttribute('href'),card.id+' '+service);
  const plan=data.events.find(e=>e.id===card.id);
  if(plan?.provisionalNotice || (plan?.kind==='class' && !plan.startTime && plan.date>='2027-01-01')){
   assert.equal(card.querySelector('[data-service="calendar"]'),null);
   assert.equal(es.querySelector('[data-service="calendar"]'),null);
   if(plan.provisionalNotice){
    assert.equal(es.querySelector('.event-status').textContent,'Por confirmar');
    assert.equal(card.querySelector('.event-status').textContent,'Not confirmed yet');
   }
   continue;
  }
  const enCalendar=new URL(card.querySelector('[data-service="calendar"]').getAttribute('href'));
  const esCalendar=new URL(es.querySelector('[data-service="calendar"]').getAttribute('href'));
  for(const key of ['dates','stz','etz','location'])assert.equal(esCalendar.searchParams.get(key),enCalendar.searchParams.get(key),card.id+' '+key);
 }
});

test('base and language URLs support hosting under /taste-cali/ and local review without duplicating /es/',()=>{
 assert.equal(docs.en.querySelector('base').getAttribute('href'),'./');
 assert.equal(docs.es.querySelector('base').getAttribute('href'),'../');
 for(const base of [config.canonicalUrl,'http://127.0.0.1:62348/']){
  assert.equal(languageURL('es',base),base+'es/');
  assert.equal(languageURL('en',base),base);
  for(const [lang,doc]of Object.entries(docs)){
   const page=new URL(lang==='es'?'es/':'./',base);
   const assetBase=new URL(doc.querySelector('base').getAttribute('href'),page);
   for(const script of doc.querySelectorAll('script[src]')){
    const url=new URL(script.getAttribute('src'),assetBase);
    assert.ok(!url.pathname.includes('/es/'));
    assert.ok(fs.existsSync(path.join(root,url.pathname.split('/').at(-1))));
   }
  }
 }
});

test('shared Spanish events retain the language URL and the exact occurrence hash',()=>{
 const settings=JSON.parse(docs.es.getElementById('agenda-seo-config').textContent);
 const id='tc-da2086f6-ae1b-41cd-b986-20ca4a5b8dfa-2026-12-14';
 assert.equal(shareURL(id,'es',settings),canonical('es')+'#'+id);
 assert.equal(shareURL(id,'en',settings),config.brandUrl+'#'+id);
});
