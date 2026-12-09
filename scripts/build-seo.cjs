/* Build the existing agenda only. No routes, DNS, editorial data or scheduling are created. */
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {parseHTML}=require('linkedom');
const root=path.resolve(__dirname,'..');
const config=require('../seo.config.json');
const api=require('../agenda.js'); // Import before exposing a DOM, so browser boot never runs here.
const dataBytes=fs.readFileSync(path.join(root,'agenda-data.json'));
const content=JSON.parse(dataBytes);
const builtAt=new Date();
const production=process.argv.includes('--production');
if(content.year!==2026||!Array.isArray(content.events))throw Error('Invalid agenda input');
const canonical=new URL(config.canonicalUrl);
if(canonical.protocol!=='https:'||canonical.search||canonical.hash||!canonical.pathname.endsWith('/'))throw Error('Invalid canonical URL');
const {document}=parseHTML(fs.readFileSync(path.join(root,'index.html'),'utf8'));
global.document=document;
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const embedded=value=>JSON.stringify(value).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
function tag(name,attrs={},text){
 const e=document.createElement(name);
 for(const[k,v]of Object.entries(attrs))e.setAttribute(k,String(v));
 if(text!==undefined)e.textContent=text;
 return e;
}
function meta(key,value,property=false){
 const attr=property?'property':'name';
 document.head.querySelectorAll(`meta[${attr}="${key}"]`).forEach(e=>e.remove());
 document.head.append(tag('meta',{[attr]:key,content:value}));
}
document.documentElement.lang='en';
document.title=config.title;
meta('description',config.description);
document.head.querySelectorAll('meta[name="robots"]').forEach(e=>e.remove());
if(!production)meta('robots','noindex, nofollow');
document.head.querySelectorAll('link[rel="canonical"]').forEach(e=>e.remove());
document.head.append(tag('link',{rel:'canonical',href:canonical.href}));
for(const [name,value]of Object.entries({
 'og:type':'website','og:site_name':'Taste Cali','og:title':config.title,
 'og:description':config.description,'og:url':canonical.href,
 'og:image':new URL(config.shareImage,canonical).href,
 'og:image:width':'1200','og:image:height':'630','og:image:alt':config.shareImageAlt
}))meta(name,value,true);
for(const [name,value]of Object.entries({
 'twitter:card':'summary_large_image','twitter:title':config.title,
 'twitter:description':config.description,'twitter:image':new URL(config.shareImage,canonical).href,
 'twitter:image:alt':config.shareImageAlt
}))meta(name,value);
const schema={
 '@context':'https://schema.org','@graph':[
  {'@type':'WebSite','@id':canonical.href+'#website',name:'Taste Cali',url:canonical.href,inLanguage:'en'},
  {'@type':'CollectionPage','@id':canonical.href+'#agenda',url:canonical.href,name:config.title,
   description:config.description,inLanguage:'en',isPartOf:{'@id':canonical.href+'#website'}}
 ]
};
for(const id of ['taste-cali-schema','agenda-initial-data'])document.getElementById(id)?.remove();
document.head.append(tag('script',{type:'application/ld+json',id:'taste-cali-schema'},embedded(schema)));
document.head.append(tag('script',{type:'application/json',id:'agenda-initial-data'},embedded(content)));

// Use the very same eligibility, occurrence, chronology and action functions as the app.
const activities=api.visibleEvents(content,builtAt);
const list=document.getElementById('agenda-events');list.replaceChildren();
for(const [id,label,classes]of [['before','December',false],['classes','Salsa classes',true]]){
 const rows=activities.filter(e=>api.isSalsaClass(e)===classes);
 if(!rows.length)continue;
 const section=tag('section',{class:'period','aria-labelledby':'period-'+id});
 section.append(tag('h3',{class:'period-title',id:'period-'+id},label));
 const cards=tag('ul',{class:'period-list'});
 for(const event of rows)cards.append(api.eventCard(event,{view:classes?'classes':'events',mode:'all'}));
 section.append(cards);list.append(section);
}
const noscript=document.querySelector('noscript');
noscript.innerHTML='<style>.agenda-filters,.copy-event-link,.agenda-updated{display:none!important}</style><p class="noscript">Browse events and salsa classes below. Enable JavaScript to filter the agenda and see updates while you browse.</p>';
const script=document.querySelector('script[src*="agenda.js"]');
script.src='./agenda.js?v=seo-'+hash(fs.readFileSync(path.join(root,'agenda.js'))).slice(0,12);
// Version language and layout assets too, so returning visitors receive the approved UI.
for(const [selector,attr,file] of [
 ['script[src*="agenda-language.js"]','src','agenda-language.js'],
 ['link[href*="brand-v03.css"]','href','brand-v03.css']
]){
 const asset=document.querySelector(selector);
 if(asset)asset.setAttribute(attr,'./'+file+'?v='+hash(fs.readFileSync(path.join(root,file))).slice(0,12));
}
fs.writeFileSync(path.join(root,'index.html'),('<!doctype html>\n'+document.documentElement.outerHTML+'\n').replace(/[ \t]+$/gm,''));
const xml=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
fs.writeFileSync(path.join(root,'sitemap.xml'),'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>'+xml(canonical.href)+'</loc><lastmod>'+builtAt.toISOString().slice(0,10)+'</lastmod></url></urlset>\n');
const report={
 mode:production?'production-candidate':'local-review-noindex',builtAt:builtAt.toISOString(),
 canonical:canonical.href,brandEntry:config.brandUrl,inputUpdatedAt:content.updatedAt,
 dataSha256:hash(dataBytes),sourceRows:content.events.length,
 cards:activities.length,events:activities.filter(e=>!api.isSalsaClass(e)).length,
 classes:activities.filter(api.isSalsaClass).length,
 withCalendar:activities.filter(e=>api.calendarLink(e)).length,
 withMaps:activities.filter(e=>api.directionsLink(e)||api.httpsUrl(e.mapsSearchUrl)).length,
 withUber:activities.filter(e=>api.uberLink(e)).length,
 pages:['index.html'],sitemapUrls:[canonical.href],
 eventRichResults:'Not claimed: this is a single agenda, not individual event pages.',
 domainDependency:'tastecali.com redirects to GitHub Pages. No DNS/hosting change performed.',
 robotsDependency:'No project robots.txt: Google reads robots.txt at the host root, outside this project path.',
 regeneration:'Run this build whenever approved agenda data or presentation changes, before preparing the publication PR.'
};
fs.writeFileSync(path.join(root,'seo-build-report.json'),JSON.stringify(report,null,2)+'\n');
delete global.document;
console.log(JSON.stringify(report,null,2));
