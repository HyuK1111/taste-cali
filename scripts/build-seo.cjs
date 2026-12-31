/* Two language versions of the same agenda, from one unchanged editorial extract. */
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {parseHTML}=require('linkedom');
const config=require('../seo.config.json');
const api=require('../agenda.js');
const {buildSharePages}=require('./build-share.cjs');
const {translate}=require('../agenda-language.js');
const root=path.resolve(__dirname,'..');
const dataBytes=fs.readFileSync(path.join(root,'agenda-data.json'));
const content=JSON.parse(dataBytes);
const builtAt=new Date();
const production=process.argv.includes('--production');
const canonical=new URL(config.canonicalUrl);
if(!api.supportedYear(content.year)||!Array.isArray(content.events))throw Error('Invalid agenda');
if(canonical.protocol!=='https:'||canonical.search||canonical.hash||!canonical.pathname.endsWith('/'))throw Error('Invalid canonical');
const template=fs.readFileSync(path.join(root,'index.html'),'utf8');
const activities=api.visibleEvents(content,builtAt);
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const embedded=value=>JSON.stringify(value).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
const languages=Object.fromEntries(Object.entries(config.languages).map(([locale,entry])=>{
 const url=new URL(entry.path,canonical).href;
 return [locale,{...entry,canonicalUrl:url,schema:{'@context':'https://schema.org','@graph':[
  {'@type':'WebSite','@id':canonical.href+'#website',name:'Taste Cali',url:canonical.href,inLanguage:['en','es']},
  {'@type':'CollectionPage','@id':url+'#agenda',url,name:entry.title,description:entry.description,inLanguage:locale,isPartOf:{'@id':canonical.href+'#website'}}
 ]}}];
}));
const pages=[];
for(const [locale,entry] of Object.entries(languages)){
 const {document}=parseHTML(template);
 global.document=document;
 const localize=value=>translate(value,locale);
 function tag(name,attrs={},text){
  const node=document.createElement(name);
  for(const [key,value]of Object.entries(attrs))node.setAttribute(key,String(value));
  if(text!==undefined)node.textContent=text;
  return node;
 }
 function meta(key,value,property=false){
  const attr=property?'property':'name';
  document.head.querySelectorAll(`meta[${attr}="${key}"]`).forEach(e=>e.remove());
  document.head.append(tag('meta',{[attr]:key,content:value}));
 }
 document.documentElement.lang=locale;
 document.title=entry.title;
 document.head.querySelectorAll('base').forEach(e=>e.remove());
 document.head.prepend(tag('base',{href:entry.path?'../':'./'}));
 for(const node of document.querySelectorAll('[data-language-text]')){
  const english=node.getAttribute('data-language-text')||node.textContent;
  node.setAttribute('data-language-text',english);node.textContent=localize(english);
 }
 for(const node of document.querySelectorAll('[data-language-label]')){
  const english=node.getAttribute('data-language-label')||node.getAttribute('aria-label');
  node.setAttribute('data-language-label',english);node.setAttribute('aria-label',localize(english));
 }
 // Real hrefs let crawlers and visitors without JavaScript reach both versions.
 for(const control of [...document.querySelectorAll('[data-language-choice]')]){
  const choice=control.dataset.languageChoice;
  const link=tag('a',{href:choice==='es'?'./es/':'./',role:'button','data-language-choice':choice,'aria-label':choice==='es'?'Español':'English','aria-pressed':String(choice===locale),lang:choice,hreflang:choice});
  link.innerHTML=control.innerHTML;control.replaceWith(link);
 }
 meta('description',entry.description);
 document.head.querySelectorAll('meta[name="robots"]').forEach(e=>e.remove());
 if(!production)meta('robots','noindex, nofollow');
 document.head.querySelectorAll('link[rel="canonical"],link[rel="alternate"][hreflang]').forEach(e=>e.remove());
 document.head.append(tag('link',{rel:'canonical',href:entry.canonicalUrl}));
 for(const [code,alternate]of Object.entries(languages))document.head.append(tag('link',{rel:'alternate',hreflang:code,href:alternate.canonicalUrl}));
 document.head.append(tag('link',{rel:'alternate',hreflang:'x-default',href:languages.en.canonicalUrl}));
 for(const [key,value]of Object.entries({
  'og:type':'website','og:site_name':'Taste Cali','og:title':entry.title,'og:description':entry.description,
  'og:url':entry.canonicalUrl,'og:locale':entry.ogLocale,'og:locale:alternate':languages[locale==='es'?'en':'es'].ogLocale,
  'og:image':new URL(config.shareImage,canonical).href,'og:image:width':'1200','og:image:height':'630','og:image:alt':entry.shareImageAlt
 }))meta(key,value,true);
 for(const [key,value]of Object.entries({
  'twitter:card':'summary_large_image','twitter:title':entry.title,'twitter:description':entry.description,
  'twitter:image':new URL(config.shareImage,canonical).href,'twitter:image:alt':entry.shareImageAlt
 }))meta(key,value);
 for(const id of ['taste-cali-schema','agenda-initial-data','agenda-seo-config'])document.getElementById(id)?.remove();
 document.head.append(tag('script',{type:'application/ld+json',id:'taste-cali-schema'},embedded(entry.schema)));
 document.head.append(tag('script',{type:'application/json',id:'agenda-initial-data'},embedded(content)));
 document.head.append(tag('script',{type:'application/json',id:'agenda-seo-config'},embedded({languages,brandUrl:config.brandUrl})));
 const list=document.getElementById('agenda-events');list.replaceChildren();
 for(const [id,label,classes]of [['before','Upcoming events',false],['classes','Salsa classes',true]]){
  const rows=activities.filter(e=>api.isSalsaClass(e)===classes&&e.dateStatus!=='to-be-confirmed');
  if(!rows.length)continue;
  const section=tag('section',{class:'period','aria-labelledby':'period-'+id});
  section.append(tag('h3',{class:'period-title',id:'period-'+id},localize(label)));
  const cards=tag('ul',{class:'period-list'});
  for(const event of rows)cards.append(api.eventCard(event,{language:locale,view:classes?'classes':'events',mode:'all'}));
  section.append(cards);list.append(section);
 }
 const empty=document.getElementById('agenda-empty');
 empty.toggleAttribute('hidden',activities.length>0);
 empty.querySelector('h3').textContent=localize('More plans coming soon');
 empty.querySelector('p').textContent=localize('Check back for new events and classes in Cali.');
 const noscript=document.querySelector('noscript');
 const fallback=locale==='es'?'Consulta los eventos y las clases de salsa abajo. Activa JavaScript para filtrar la agenda y ver actualizaciones mientras navegas.':'Browse events and salsa classes below. Enable JavaScript to filter the agenda and see updates while you browse.';
 noscript.innerHTML='<style>.agenda-filters,.copy-event-link,.agenda-updated{display:none!important}</style><p class="noscript">'+fallback+'</p>';
 document.querySelectorAll('script[src*="agenda-seo.js"]').forEach(e=>e.remove());
 const app=document.querySelector('script[src*="agenda.js"]');
 app.before(tag('script',{src:'./agenda-seo.js',defer:''}));
 for(const [selector,attr,file]of [
  ['script[src*="agenda.js"]','src','agenda.js'],['script[src*="agenda-language.js"]','src','agenda-language.js'],
  ['script[src*="agenda-seo.js"]','src','agenda-seo.js'],['link[href*="brand-v03.css"]','href','brand-v03.css']
 ])document.querySelector(selector).setAttribute(attr,'./'+file+'?v='+hash(fs.readFileSync(path.join(root,file))).slice(0,12));
 const output=entry.path+'index.html';
 fs.mkdirSync(path.dirname(path.join(root,output)),{recursive:true});
 fs.writeFileSync(path.join(root,output),('<!doctype html>\n'+document.documentElement.outerHTML+'\n').replace(/[ \t]+$/gm,''));
 pages.push(output);
 delete global.document;
}
const xml=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const urls=Object.values(languages).map(e=>e.canonicalUrl);
fs.writeFileSync(path.join(root,'sitemap.xml'),'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls.map(url=>'<url><loc>'+xml(url)+'</loc><lastmod>'+builtAt.toISOString().slice(0,10)+'</lastmod></url>').join('')+'</urlset>\n');
const sharePages=buildSharePages({root,content,api,config,canonical,now:builtAt});
const sharingGuide=path.join(root,'compartir','index.html');
const {document:guide}=parseHTML(fs.readFileSync(sharingGuide,'utf8'));
guide.getElementById('agenda-seo-config').textContent=embedded({brandUrl:config.brandUrl});
fs.writeFileSync(sharingGuide,'<!doctype html>\n'+guide.documentElement.outerHTML+'\n');
const report={sharePages,mode:production?'production-candidate':'local-review-noindex',builtAt:builtAt.toISOString(),canonical:canonical.href,brandEntry:config.brandUrl,inputUpdatedAt:content.updatedAt,dataSha256:hash(dataBytes),sourceRows:content.events.length,cards:activities.length,events:activities.filter(e=>!api.isSalsaClass(e)).length,classes:activities.filter(api.isSalsaClass).length,withCalendar:activities.filter(e=>api.calendarLink(e)).length,withMaps:activities.filter(e=>api.directionsLink(e)||api.httpsUrl(e.mapsSearchUrl)).length,withUber:activities.filter(e=>api.uberLink(e)).length,pages,sitemapUrls:urls,languages:['en','es'],eventRichResults:'Not claimed: these are language versions of one agenda, not individual event pages.',domainDependency:'Activate the branded canonical only once tastecali.com directly serves both language versions, short plan paths, and assets over HTTPS.',robotsDependency:'No project robots.txt: host-root configuration is outside this project.',regeneration:'Run this build whenever approved data or presentation changes; both language versions use the same input.'};
fs.writeFileSync(path.join(root,'seo-build-report.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({...report,sharePages:sharePages.length},null,2));
