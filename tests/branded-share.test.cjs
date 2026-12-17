const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {parseHTML} = require('linkedom');
const config = require('../seo.config.json');
const report = require('../seo-build-report.json');
const root = path.resolve(__dirname,'..');
const read = name => fs.readFileSync(path.join(root,name),'utf8');
const home = 'https://tastecali.com/';

for (const lang of ['en','es']) {
  test('Shared plans use the brand, language and exact occurrence: '+lang, () => {
    const prefix = lang === 'es' ? 'es/' : '';
    const {document} = parseHTML(read(prefix+'index.html'));
    const context = {document, URL, location:new URL('https://hyuk1111.github.io/taste-cali/'+prefix)};
    vm.runInNewContext(read('agenda-seo.js'), context);
    const api = context.TasteCaliSEO;
    const pages = report.sharePages.filter(file => file.startsWith('share/'+lang+'/'));
    assert.ok(pages.length);
    for (const file of pages) {
      const id = file.split('/')[2];
      const slug = id.slice(3,16).replace('-','') + (id.length > 39 ? '-'+id.slice(-8).replaceAll('-','') : '');
      const route = 'p/'+lang+'/'+slug+'/';
      const short = read(route+'index.html');
      assert.equal(read(file),short);
      const doc = parseHTML(short).document;
      const url = home+route;
      const message = api.shareMessage(doc.querySelector('meta[property="og:title"]').content,id,lang);
      assert.equal(message.url,url);
      assert.equal(message.text.split('\n').length,2);
      assert.equal(message.text.split('\n')[1],(lang==='es'?'Mira el plan en Taste Cali: ':'Here’s the plan on Taste Cali: ')+url);
      assert.equal(message.text.match(/https?:\/\//g)?.length,1);
      assert.equal(doc.documentElement.lang,lang);
      assert.equal(doc.querySelector('link[rel=canonical]').getAttribute('href'),url);
      assert.equal(doc.querySelector('meta[property="og:url"]').content,url);
      const image = new URL(doc.querySelector('meta[property="og:image"]').content);
      const cover = config.officialPlanCovers?.[id.slice(0,39)];
      if (cover) assert.equal(image.href,cover);
      else assert.equal(image.origin+image.pathname,url+'social.png');
      assert.equal(new URL(doc.querySelector('.agenda-link').getAttribute('href'),url).href,home+prefix+'#'+id);
    }
  });
}
