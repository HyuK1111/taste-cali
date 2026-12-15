const fs = require('node:fs');
const path = require('node:path');
const {Resvg} = require('@resvg/resvg-js');

const escape = value => String(value).replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
const estimate = value => [...value].reduce((sum,c)=>sum+(/[MW@%]/u.test(c)?0.88:/[I1!i.,:’' |]/u.test(c)?0.3:0.57),0);

function splitTitle(title, size, width) {
  const lines=[];
  let line='';
  for (const word of title.split(/\s+/u)) {
    if (line && estimate(line+' '+word)*size>width) {
      lines.push(line);
      line='';
    }
    if (estimate(word)*size>width) {
      for (const char of word) {
        if(estimate(line+char)*size>width) { lines.push(line); line=''; }
        line+=char;
      }
    } else {
      line+=(line?' ':'')+word;
    }
  }
  if(line) lines.push(line);
  return lines;
}

function ellipsis(value,width) {
  if (estimate(value)<=width) return value;
  let text='';
  for (const c of value) {
    if (estimate(text+c+'…')>width) break;
    text+=c;
  }
  return text.trimEnd()+'…';
}

function createShareImageRenderer(root) {
  const logo=fs.readFileSync(path.join(root,'assets','logo-warm.svg'),'utf8');
  const logoBox=logo.match(/viewBox="([^"]+)"/)[1];
  const logoPaths=logo.slice(logo.indexOf('>')+1,logo.lastIndexOf('</svg>'));
  const options={font:{fontFiles:[path.join(root,'assets','Anton-Regular.ttf')],loadSystemFonts:false,defaultFontFamily:'Anton'}};
  return function render({accent,category,weekday,day,month,name,venue,time}) {
    let size=92;
    let lines=splitTitle(name.toLocaleUpperCase(),size,815);
    while(lines.length>3&&size>52) {
      size-=4;
      lines=splitTitle(name.toLocaleUpperCase(),size,815);
    }
    if(lines.length>4) lines=[...lines.slice(0,3),ellipsis(lines.slice(3).join(' '),815/size)];
    const firstY=250-Math.max(0,lines.length-2)*14;
    const title=lines.map((line,i)=>'<text x="346" y="'+Math.round(firstY+i*size*1.12)+'" font-size="'+size+'" fill="#FFF8F0">'+escape(line)+'</text>').join('');
    const subtitle=ellipsis([time,venue].filter(Boolean).join(' · '),815/33);
    const markup=`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="#171218"/>
<rect y="13" width="290" height="617" fill="${accent}"/>
<rect width="1200" height="13" fill="#FF2E88"/>
<g font-family="Anton" fill="#171218" text-anchor="middle">
<text x="145" y="178" font-size="48">${escape(weekday.toUpperCase())}</text>
<text x="145" y="360" font-size="${day.length>2?84:155}">${escape(day)}</text>
<text x="145" y="455" font-size="54">${escape(month.toUpperCase())}</text>
</g>
<g font-family="Anton">
<text x="346" y="126" letter-spacing="2" font-size="35" fill="${accent}">${escape(category.toUpperCase())}</text>
${title}
<text x="346" y="547" font-size="33" fill="#FFF8F0">${escape(subtitle)}</text>
</g>
<svg x="1018" y="64" width="119" height="88" viewBox="${logoBox}">${logoPaths}</svg>
</svg>`;
    return new Resvg(markup,options).render().asPng();
  };
}
module.exports={createShareImageRenderer};
