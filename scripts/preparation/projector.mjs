import contract from './contract.cjs';
import agenda from '../../agenda.js';
const {HOLD_IDS}=contract;
import {findDestination} from './destination-matcher.mjs';
// Editorial exception for the dated January release; pending decisions are still excluded.
const JANUARY_CANDIDATES=new Set([
  "tc-56f3ad31-1e24-4f11-bdff-b9806fb99484",
  "tc-2b92f86f-9024-4f8c-8470-6a89bf857930",
  "tc-fc466bc7-4a01-426b-a4ff-9d18468dc54a",
  "tc-2f9bea86-f41a-44de-9544-16d9d85091af",
  "tc-6da5988a-10ee-427b-b6ce-91dc61e0e822",
  "tc-ff434fcf-db91-4454-bf28-fe97c7feb12d",
  "tc-a1848393-2977-493e-80f3-b279fde7bf0e",
  "tc-b16f1272-a73a-4c15-8ed1-1bf34b791cda",
  "tc-97d5fbdb-28cf-40fd-ac0e-789d6cf4d6db",
  "tc-d5ec7da6-b38b-4ff3-a77f-4b5e4816c5b9",
  "tc-cf936c84-8e2f-474b-9c52-97267993beba",
  "tc-573a0ccd-85bd-4e03-bc47-c303a19f72f6",
  "tc-f805f65a-7bf7-479b-bcc1-5b8521129b95",
  "tc-dc8f12cc-e3af-42f8-a998-cab9b601df97",
  "tc-9d1cf733-b697-4150-8f8d-eda22e535148",
  "tc-333f4633-4eae-4cf0-a583-0983f356c82e"
]);
export function projectSnapshot(source,base,destinations,technical=[]) {
 if(source?.spreadsheetId!=='1DIkgE3TcIn8df2TVYBbGU433p2RbXkAmmsB5b88kIdE'||source.completeRead!==true||!Array.isArray(source.records))throw Error('Lectura incompleta o fuente incorrecta');
 for(const r of source.records)if(r['Decisión de Yvonne']==='Aprobada'&&!['Confirmada','Por confirmar','Cancelada','Finalizada','Reprogramada'].includes(r['Estado de la actividad']))throw Error('Estado no válido en una actividad aprobada: '+r['Taste Cali ID']);
 const old=new Map(base.events.map(e=>[e.id,e]));
const hold=new Set(HOLD_IDS);
const text=(r,h)=>String(r[h]??'').trim();
function date(v){const m=String(v??'').trim().match(/^(\d{1,2})[/.](\d{1,2})[/.](2026|2027)(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/);return m?m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'):null;}
// Agenda_2026 can display a real December date with the year hidden.
const editionDate=value=>date(String(value??'').trim().replace(/^(\d{1,2})\.12\.$/, '$1.12.2026'));
// Weekday alone is never evidence that December's timetable resumes.
// For a confirmed school row, read one complete session per line in the
// existing public schedule remarks, e.g. 2027-01-04: 18:00–19:30.
function datedSessions(notes) {
 const dated=new Map();
 for(const line of notes.split(/\r?\n/)){
  if(!/^\s*2027-\d{2}-\d{2}\s*:/.test(line))continue;
  const m=line.trim().match(/^(2027-\d{2}-\d{2}):\s*((?:[01]\d|2[0-3]):[0-5]\d)\s*[–—-]\s*((?:[01]\d|2[0-3]):[0-5]\d)$/);
  if(!m||!agenda.validDate(m[1])||m[2]===m[3]||dated.has(m[1]))throw Error('Revisar la sesión de 2027. Usa fecha única y horas válidas: AAAA-MM-DD: HH:mm–HH:mm.');
  dated.set(m[1],{startTime:m[2],endTime:m[3]});
 }
 return dated;
}
const time=v=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v)?v:null;
function price(v,weekly){const s=String(v||'').trim();if(/^free$/i.test(s))return 'Free';return /^\d{1,3}(?:[.,]\d{3})*$/.test(s)?'COP '+Number(s.replace(/[.,]/g,'')).toLocaleString('en-US')+(weekly?' / single class':''):s||(weekly?'Single-class price to be confirmed':'Price to be confirmed');}
const categoryKeys=new Map([['Classes & workshops','classes'],['Dancing & parties','dancing'],['Salsa dancing','dancing'],['Music & shows','music'],['Live music & shows','music'],['Beyond salsa','beyond'],['Salsa Culture','culture']]);
const events=[],ids=new Set(),audit={readAt:source.readAt,added:[],changed:[],removed:[],retained:[],excluded:[],unclassified:[],pendingLocations:[],scheduleConflicts:[]};
for(const row of source.records){
 const weekly=row.sheet==='Salsa Classes Schedule',id=text(row,'Taste Cali ID'),decision=text(row,'Decisión de Yvonne'),status=text(row,'Estado de la actividad');
 const candidate=!weekly && status==='Por confirmar' && JANUARY_CANDIDATES.has(id)
  && editionDate(row.Date)?.startsWith('2027-01-');
 if(decision!=='Aprobada')continue;
 if(status!=='Confirmada' && !(weekly && status==='Por confirmar') && !candidate)continue;
 if(!/^tc-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id))throw Error('Falta un ID válido en '+row.sheet+', fila '+row.row+'.');
 if(ids.has(id))throw Error('El ID '+id+' se repite. Revisa '+row.sheet+', fila '+row.row+'.');
 ids.add(id);
 if(hold.has(id)){audit.retained.push({id,title:row['Event Title'],date:date(row.Date),reason:'TC-C31 explicit editorial hold'});continue;}
 const previous=old.get(id);
 if(!weekly&&!previous&&!text(row,'Date')){
  audit.excluded.push({id,title:text(row,'Event Title'),reason:'date-missing'});
  continue;
 }
 const category=weekly?'Classes & workshops':text(row,'Type of Event');
 const e={id,status:status==='Confirmada'?'confirmed':'proposed',approvedForPublication:true,title:text(row,weekly?'Class / style':'Event Title'),venue:text(row,weekly?'School':'Venue'),address:text(row,'Address'),officialUrl:text(row,'Official Link')||null,date:weekly?null:editionDate(row.Date),kind:weekly||categoryKeys.get(category)==='classes'?'class':categoryKeys.get(category)==='dancing'?'party':categoryKeys.get(category)==='music'?'music':'other',category,summary:text(row,weekly?'Level':'Description'),startTime:weekly?null:time(text(row,'Start time · Cali')),endTime:weekly?null:time(text(row,'End time · Cali')),timeLabel:weekly?text(row,'Time · Cali'):text(row,'Schedule notes · Cali'),price:price(row[weekly?'Drop-in price (COP)':'Price from (COP)'],weekly),priceDetails:text(row,weekly?'Other price details':'Price / entry details'),specialRemarks:text(row,'Special remarks'),checkedAt:date(row['Última verificación']),primaryCategory:categoryKeys.get(category)||null,officialFeriaEvent:!weekly&&text(row,'Official Feria event').toUpperCase()==='TRUE',pickOfTheDay:!weekly&&text(row,'Pick of the day').toUpperCase()==='TRUE'};
 if(weekly){
  Object.assign(e,{weekly:true,weekday:text(row,'Day'),school:text(row,'School'),level:text(row,'Level'),schoolSourceUrl:e.officialUrl||'',bookingUrl:''});
  const times=e.timeLabel.match(/(\d{2}:\d{2})\s*[–—-]\s*(\d{2}:\d{2})/);
  e.startTime=times?.[1]||time(e.timeLabel.match(/^\d{2}:\d{2}/)?.[0]);e.endTime=times?.[2]||null;
  const closure=e.specialRemarks.match(/(?:through|ending)\s+(\d{1,2})\s+Dec/i);
  e.regularEndDate='2026-12-'+(closure?.[1]||'19').padStart(2,'0');
  if(/December dates:/i.test(e.specialRemarks)){
   const parts=e.specialRemarks.match(/December dates:\s*([\d ,&]+)(?:\s*\(([^)]+)\))?/i);
   e.classDates=(parts?.[1].match(/\d+/g)||[]).map(day=>'2026-12-'+day.padStart(2,'0'));
   if(parts?.[2]&&parts[2].replace(/\s/g,'').replace('-','–')!==e.timeLabel.replace(/\s/g,'')){
    audit.scheduleConflicts.push({id,sourceTime:e.timeLabel,remarks:parts[2],dates:e.classDates});
    e.startTime=null;e.endTime=null;e.timeLabel='Time to be confirmed';
   }
   e.regularEndDate=e.classDates.at(-1);
  }
  // Explicit dated timetables take precedence over the usual weekly hours.
  const sessions=[...e.specialRemarks.matchAll(/^\s*(\d{1,2})\s+Dec:\s*((?:[01]\d|2[0-3]):[0-5]\d)\s*[–—-]\s*((?:[01]\d|2[0-3]):[0-5]\d)\s*$/gmi)];
  if(sessions.length){
   e.classSchedule=Object.fromEntries(sessions.map(([,day,startTime,endTime])=>['2026-12-'+day.padStart(2,'0'),{startTime,endTime}]));
   e.classDates=Object.keys(e.classSchedule).sort();e.regularEndDate=e.classDates.at(-1);
  }
  if(e.status==='confirmed'){
   const dates=datedSessions(e.specialRemarks);
   if(dates.size){
    e.classSchedule={...e.classSchedule,...Object.fromEntries(dates)};
    // Retain the confirmed December dates, never invent a January weekday.
    const december=e.classDates??agenda.visibleEvents({year:2026,events:[e]},new Date('2026-12-01T00:00:00-05:00')).map(x=>x.date);
    e.classDates=[...new Set([...december,...dates.keys()])].sort();
    e.regularEndDate=e.classDates.at(-1);
   }
  }
 }else{
  if(candidate)e.provisionalNotice=true;
  const keepsApprovedPendingDate=previous?.dateStatus==='to-be-confirmed'&&!text(row,'Date')&&Boolean(text(row,'Feria Events'));
  if(keepsApprovedPendingDate)e.dateStatus='to-be-confirmed';
  else if(!agenda.inSeason(e.date))throw Error('La actividad requiere una fecha válida de la edición: '+id);
  Object.assign(e,{eventSourceUrl:e.officialUrl||'',bookingUrl:text(row,'Ticket / booking link'),feriaProgramme:text(row,'Feria Events')});
  if(!category)audit.unclassified.push({id,title:e.title,date:e.date});
  const cutoff=e.priceDetails.match(/\bfree\s+(?:entry\s+)?(?:before|until|after|\d{1,2}:\d{2})[^.;\n]*/i);
  if(cutoff&&e.price!=='Free')e.price+=' · '+cutoff[0];
  if(e.price==='Free' && e.priceDetails.startsWith('Free with a reserved QR code for entry before 21:00.')){
   e.price='Free with a reserved QR code before 21:00';
  }
 }
 e.endDate=e.startTime&&e.endTime&&e.endTime<e.startTime&&e.date?new Date(Date.parse(e.date+'T12:00Z')+86400000).toISOString().slice(0,10):e.date;
 // Technical location evidence is reusable only for the same physical address.
 if(previous&&text(previous,'venue')===e.venue&&text(previous,'address')===e.address){
  for(const k of ['uberDestinationKey','uberLocationVerified','locationVerified','locationCheckedAt','mapsAddress','placeId','mapsSearchUrl'])if(previous[k]!==undefined)e[k]=previous[k];
 }
 const knownTechnical=technical.find(t=>t.venue===e.venue);
 if(!e.address&&knownTechnical?.mapsAddress)e.address=knownTechnical.mapsAddress;
 const destination=findDestination(e,destinations);
 if(destination){Object.assign(e,{uberLocationVerified:true,uberDestinationKey:destination.key,locationVerified:destination.mapsVerified!==false,locationCheckedAt:destination.checkedAt,...(/^ChIJ/.test(destination.drop.id)?{placeId:destination.drop.id}:{})});}
 else if(!e.locationVerified){
  e.locationVerified=false;e.uberLocationVerified=false;
  if(!/confirm|other locations|various|^comunas/i.test(e.venue+' '+e.address))audit.pendingLocations.push({id,title:e.title,venue:e.venue,address:e.address,sourceMap:text(row,'Google Maps link')});
 }
 events.push(e);
 if(!previous)audit.added.push({id,title:e.title,date:e.date,weekly});
 else{const fields=[...new Set([...Object.keys(previous),...Object.keys(e)])].filter(k=>JSON.stringify(previous[k])!==JSON.stringify(e[k]));if(fields.length)audit.changed.push({id,title:e.title,date:e.date,fields});}
}
audit.removed=base.events.filter(e=>!events.some(n=>n.id===e.id)).map(e=>({id:e.id,title:e.title}));

 return {data:{...base,updatedAt:source.readAt,events},audit};
}
