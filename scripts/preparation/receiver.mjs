import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import agenda from '../../agenda.js';
import {projectSnapshot} from './projector.mjs';
import {compareContent,contentHash} from './comparison.mjs';
const require=createRequire(import.meta.url);
const {JANUARY_CANDIDATE_IDS,SOURCE_ID,HEADERS,HOLD_IDS,TC_C31_RELEASED_IDS,EDITORIAL_SNAPSHOT_VERSION}=require('./contract.cjs');
export const sha256=value=>createHash('sha256').update(value).digest('hex');
export function validateSource(source,now=Date.now()){
 if(source?.spreadsheetId!==SOURCE_ID||source.completeRead!==true||!Array.isArray(source.records)||!Array.isArray(source.sheets)||source.sheets.length!==2||source.sheets.some((s,i)=>s!==Object.keys(HEADERS)[i]))throw Error('Lectura incompleta o fuente incorrecta.');
 const read=Date.parse(source.readAt);
 if(!Number.isFinite(read)||read>now+60000||now-read>30*60000)throw Error('La lectura ya no es reciente. Pulsa Preparar actualización otra vez.');
 if(source.records.length<1||source.records.length>1000)throw Error('Cantidad de registros fuera del contrato. Revisar antes de retirar actividades.');
 const ids=new Set();
 for(const row of source.records){
  const allow=HEADERS[row.sheet];
  if(!allow||Object.keys(row).some(k=>!['sheet','row',...allow].includes(k)))throw Error('El envío contiene una columna no permitida.');
  if(Object.entries(row).some(([k,v])=>k!=='row'&&typeof v!=='string'))throw Error('Tipo de dato incorrecto.');
  if(!Number.isInteger(row.row)||row.row<3||row.row>5000)throw Error('Fila de origen no válida.');
  const weekly=row.sheet==='Salsa Classes Schedule';
  const id=row['Taste Cali ID'];
  const state=row['Estado de la actividad'];
  const january=!weekly && state==='Por confirmar' && JANUARY_CANDIDATE_IDS.includes(id)
    && /^(?:0?[1-9]|[12]\d|3[01])[\/.]0?1[\/.]2027$/.test(row.Date.trim());
  if(row['Decisión de Yvonne']!=='Aprobada'||!(state==='Confirmada'||(weekly&&state==='Por confirmar')||january))throw Error('El envío incluye contenido sin aprobación editorial.');
  if(!/^tc-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)||ids.has(id))throw Error('ID inválido o duplicado.');ids.add(id);
  if(HOLD_IDS.includes(id))throw Error('El envío incluye una actividad retenida.');
 }
 return source;
}
export function decodeEnvelope(inputs,now=Date.now()){
 const blob=inputs?.snapshot_gzip;
 if(typeof blob!=='string'||blob.length>60000||!/^H4sI[A-Za-z0-9+/=\r\n]+$/.test(blob))throw Error('Paquete de preparación no válido.');
 const bytes=gunzipSync(Buffer.from(blob,'base64'),{maxOutputLength:1500000});
 if(!/^[0-9a-f]{64}$/.test(inputs.digest||'')||sha256(bytes)!==inputs.digest)throw Error('El contenido recibido no coincide con su huella.');
 if(!/^tc-[0-9a-f]{32}$/.test(inputs.request_id||'')||!/^[0-9a-f]{40}$/.test(inputs.baseline_sha||''))throw Error('Referencia de preparación no válida.');
 return validateSource(JSON.parse(bytes.toString('utf8')),now);
}
export function makeCandidate(source,baseline,destinations,now=Date.now()){
 validateSource(source,now);
 const technical=destinations.filter(d=>d.mapsAddress);
 const {data,audit}=projectSnapshot(source,baseline,destinations,technical);
 // The installed v1 button suppresses the five TC-C31 rows before sending.
 // Do not mistake its omission for a withdrawal from the public agenda.
 if((source.editorialSnapshotVersion??1)<2) {
  const included=new Set(data.events.map(event=>event.id));
  const legacyRows=baseline.events.filter(event=>TC_C31_RELEASED_IDS.includes(event.id)&&!included.has(event.id));
  data.events.push(...legacyRows);
  audit.preservedFromLegacySnapshot=legacyRows.map(({id,title})=>({id,title}));
 }
 // Expired December cards remain addressable after the editorial archive split.
 const received=new Set(source.records.map(r=>r['Taste Cali ID']));
 const included=new Set(data.events.map(e=>e.id));
 const cutoff=new Date('2027-01-01T00:00:00-05:00');
 const activeOnly=now>=cutoff.getTime() && data.events.some(e=>!e.weekly&&e.date?.startsWith('2027-'))
   && !data.events.some(e=>!e.weekly&&e.date?.startsWith('2026-'));
 for(const e of baseline.events){
  if(included.has(e.id)||received.has(e.id)||HOLD_IDS.includes(e.id))continue;
  if((source.editorialSnapshotVersion??1)<EDITORIAL_SNAPSHOT_VERSION && e.provisionalNotice && JANUARY_CANDIDATE_IDS.includes(e.id)){
   throw Error('Actualizar el botón para incluir las fichas de enero por confirmar antes de continuar.');
  }
  const end=agenda.eventEndsAt(e);
  if(activeOnly && e.approvedForPublication && !e.weekly && e.date?.startsWith('2026-') && end && end.getTime()<=now)data.events.push(e);
 }
 audit.removed=audit.removed.filter(e=>!data.events.some(row=>row.id===e.id));
 const diff=compareContent(baseline,data);
 return {data,audit,diff,unchanged:contentHash(data)===contentHash(baseline),fingerprint:contentHash(data)};
}
export function validateOccurrenceActions(api,content,now=new Date()){
 const ids=new Set(),totals={cards:0,calendar:0,maps:0,uber:0};
 for(const row of api.visibleEvents(content,now)){
  const id=row.weekly?row.id+'-'+row.date:row.id;
  if(ids.has(id))throw Error('Ocurrencia duplicada.');ids.add(id);totals.cards++;
  const link=api.calendarLink(row);
  const disabled=(row.status==='proposed' && row.provisionalNotice===true && JANUARY_CANDIDATE_IDS.includes(row.id) && row.date?.startsWith('2027-01-') && !row.weekly)
    || (row.kind==='class' && !row.weekly && row.date>='2027-01-01' && !row.startTime);
  if(!link&&!disabled)throw Error('Falta Add Calendar en una ficha vigente.');
  if(link&&disabled)throw Error('Calendar activo en una ficha sin horario aprobado.');
  if(link){
   const c=new URL(link);if(c.searchParams.get('stz')!=='America/Bogota'||c.searchParams.get('etz')!=='America/Bogota'||c.searchParams.has('recur'))throw Error('Fecha o zona de Calendar incorrecta.');
   const start=c.searchParams.get('dates')?.split('/')[0];
   if(start?.length===8){if(start!==row.date.replaceAll('-',''))throw Error('Calendar apunta a otro día.');}
   else{
    const parsed=start?.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/,'$1-$2-$3T$4:$5:$6Z');
    if(api.caliToday(new Date(parsed))!==row.date)throw Error('Calendar apunta a otra ocurrencia.');
   }
   totals.calendar++;
  }
  const maps=api.directionsLink(row);if(maps){const m=new URL(maps);if(m.hostname!=='www.google.com'||!m.pathname.startsWith('/maps/'))throw Error('Open Maps no es Google Maps.');totals.maps++;}
  const uber=api.uberLink(row);if(uber){const u=new URL(uber);const drop=JSON.parse(u.searchParams.get('drop[0]'));if(u.hostname!=='m.uber.com'||!drop.id||!Number.isFinite(drop.latitude)||!Number.isFinite(drop.longitude))throw Error('Destino Uber no válido.');totals.uber++;}
 }
 return totals;
}
