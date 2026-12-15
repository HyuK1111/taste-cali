const fs = require('node:fs');
const path = require('node:path');
const {translate} = require('../agenda-language.js');
const {shortSharePath} = require('../agenda-seo.js');
const {createShareImageRenderer} = require('./share-image.cjs');
const {createHash} = require('node:crypto');

const idPattern = 'tc-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}(?:-2026-12-\\d{2})?';
const pagePattern = new RegExp('^share/(?:en|es)/' + idPattern + '/index\\.html$');
const shortPattern = /^p\/(?:en|es)\/[0-9a-f]{12}(?:-\d{6})?\/(?:index\.html|social\.png)$/;
const isSharePage = file => pagePattern.test(file) || shortPattern.test(file);
const escape = value => String(value).replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
}[c]));

function publishedCheckout(event, summary, api, now) {
  // A published reservation link may be a phone, enquiry or form. Only promote
  // known ticket-office pages from the public source for confirmed paid plans.
  const price = /^COP\s+([\d.,]+)/i.exec(summary);
  if (event.status !== 'confirmed' || !price || Number(price[1].replace(/[,.]/g,'')) <= 0) return null;
  const end = api.eventEndsAt(event);
  if (!end || now >= end) return null;
  const link = api.httpsUrl(event.bookingUrl);
  if (!link) return null;
  const {hostname, pathname, searchParams} = new URL(link);
  const checkout = {
    'masboleteria.com': /^\/event\/[^/]+\/register\/?$/,
    'fanki.co': /^\/col\/checkout\/publication\//,
    'boletaenlinea.co': /^\/los-eventos\/[^/]+\/?$/,
    'www.taquillalive.com': /^\/book-performance\//,
    'www.qrboletos.com': /^\/event\/[^/]+\.aspx$/i,
    'www.mundoboletos.com': /^\/event\/show\/[^/]+\/?$/,
    'shop.taqui.store': /^\/location\/\d+\/?$/i,
  };
  if (hostname === 'special.checkout.tuboleta.com') {
    return /^\/selection\/event\/(?:seat|date)\/?$/.test(pathname) && /^\d+$/.test(searchParams.get('productId') ?? '') ? link : null;
  }
  return Object.hasOwn(checkout,hostname) && checkout[hostname].test(pathname) ? link : null;
}

function buildSharePages({root, content, api, config, canonical, now}) {
  const files = [];
  const renderImage = createShareImageRenderer(root);
  // Preserve links shared from the first day of this release as events expire.
  const launch = new Date('2026-12-15T00:00:00-05:00');
  const rows = api.visibleEvents(content, now < launch ? now : launch);
  const keys = new Set();
  for (const locale of ['en','es']) {
    const local = (en, es) => locale === 'es' ? es : en;
    for (const event of rows) {
      const id = event.weekly && api.validDate(event.date) ? event.id+'-'+event.date : event.id;
      const file = 'share/'+locale+'/'+id+'/index.html';
      if (!isSharePage(file) || keys.has(file)) throw Error('Invalid or repeated shared activity ID: '+id);
      keys.add(file);
      const short = shortSharePath(id,locale);
      if (!short || keys.has(short+'index.html')) throw Error('Repeated short link for '+id);
      const shortPage=short+'index.html', imageFile=short+'social.png';
      keys.add(shortPage);
      keys.add(imageFile);
      const openURL = new URL(short,canonical).href;
      const name = translate(event.title,locale);
      const venue = translate(event.venue || 'Venue to be confirmed',locale);
      const date = api.validDate(event.date) ? new Date(event.date+'T12:00:00-05:00') : null;
      const format = opts => date ? new Intl.DateTimeFormat(local('en-GB','es-CO'),{...opts,timeZone:'America/Bogota'}).format(date) : '';
      const day = date ? event.date.slice(-2) : local('TBC','P. C.');
      const timeLabel = [event.startTime,event.endTime].filter(Boolean).join('–') || local('Time to be confirmed','Horario por confirmar');
      const price = api.pricePresentation(event).summary;
      const notice = event.status==='cancelled' ? local('Cancelled','Cancelado') : event.status==='rescheduled' ? local('Rescheduled','Reprogramado') : '';
      const facts = [date ? format({day:'numeric',month:'long'}) : local('Date to be confirmed','Fecha por confirmar'), timeLabel, venue, notice].filter(Boolean).join(' · ');
      const category = event.officialFeriaEvent===true ? 'Feria de Cali' : translate({
        classes:'Classes & workshops',dancing:'Dancing & parties',music:'Music & shows',beyond:'Beyond salsa',culture:'Salsa Culture',
      }[event.primaryCategory] || event.category || 'Taste Cali',locale);
      const colors = {classes:'#CEFF00',dancing:'#C058FF',music:'#00CCFF',beyond:'#FF2E88',culture:'#FF4500'};
      const accent = colors[event.primaryCategory] || '#FF2E88';
      const buy = publishedCheckout(event, price, api, now);
      const copy = [facts,local('Cali time','Hora de Cali'),translate(price,locale)].filter(Boolean).join(' · ');
      const assetPrefix = '../../../';
      const agendaPath = assetPrefix + config.languages[locale].path + '#' + id;
      const image = renderImage({
        accent, category, weekday:format({weekday:'short'}), day,
        month:format({month:'short'}), name, venue, time:timeLabel,
      });
      const imageURL = new URL(imageFile,canonical);
      imageURL.searchParams.set('v',createHash('sha256').update(image).digest('hex').slice(0,10));
      const html = `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,follow">
<title>${escape(name)} | Taste Cali</title>
<meta property="og:type" content="website">
<meta property="og:site_name" content="Taste Cali">
<meta property="og:title" content="${escape(name)}">
<meta property="og:description" content="${escape(facts)}">
<meta property="og:url" content="${escape(openURL)}">
<meta property="og:locale" content="${config.languages[locale].ogLocale}">
<meta property="og:image" content="${escape(imageURL.href)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${escape(name)}">
<link rel="icon" href="${assetPrefix}assets/logo-fucsia.svg">
<link rel="stylesheet" href="${assetPrefix}share-plan.css">
</head>
<body><main>
<article class="invitation" style="--category:${accent}">
<div class="poster">
<div class="date"><span>${escape(format({weekday:'short'}))}</span><strong>${escape(day)}</strong><span>${escape(format({month:'short'}))}</span></div>
<div class="poster-copy">
<div class="poster-header"><span class="category">${escape(category)}</span><a class="logo-link" href="${escape(config.brandUrl)}" aria-label="${local('Open tastecali.com','Abrir tastecali.com')}"><img src="${assetPrefix}assets/logo-warm.svg" width="39" height="29" alt="Taste Cali"><span aria-hidden="true">↗</span></a></div>
<h1>${escape(name)}</h1><p>${escape([event.startTime,venue].filter(Boolean).join(' · '))}</p>
</div></div>
<div class="invitation-details"><p>${escape(copy)}</p>
${buy ? '<a class="ticket-link" href="'+escape(buy)+'">'+local('Buy tickets','Comprar entradas')+' ↗</a>' : ''}
<a class="agenda-link" href="${escape(agendaPath)}">${local('View plan in the agenda','Ver el plan en la agenda')}</a>
</div></article>
</main></body></html>
`;
      for (const [filename,data] of [[file,html],[shortPage,html],[imageFile,image]]) {
        const output=path.join(root,filename);
        fs.mkdirSync(path.dirname(output),{recursive:true});
        fs.writeFileSync(output,data);
        files.push(filename);
      }
    }
    for (const prefix of ['share','p']) {
      const directory=path.join(root,prefix,locale);
      if (!fs.existsSync(directory)) continue;
      for (const entry of fs.readdirSync(directory,{withFileTypes:true})) {
        if (!entry.isDirectory()) continue;
        const folder=path.join(directory,entry.name);
        for (const leaf of ['index.html','social.png']) {
          const file=prefix+'/'+locale+'/'+entry.name+'/'+leaf;
          const output=path.join(root,file);
          if (!isSharePage(file) || keys.has(file) || !fs.existsSync(output)) continue;
          fs.unlinkSync(output);
        }
        if (fs.readdirSync(folder).length===0) fs.rmdirSync(folder);
      }
    }
  }
  return files;
}

module.exports={buildSharePages,isSharePage};
