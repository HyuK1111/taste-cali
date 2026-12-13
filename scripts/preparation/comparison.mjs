import {createHash} from 'node:crypto';
import {projectSnapshot} from './projector.mjs';

const PUBLIC_FIELDS=['id','status','approvedForPublication','title','venue','address','officialUrl','date','kind','category','summary','startTime','endTime','endDate','timeLabel','price','priceDetails','specialRemarks','checkedAt','primaryCategory','officialFeriaEvent','pickOfTheDay','weekly','weekday','school','level','schoolSourceUrl','bookingUrl','eventSourceUrl','feriaProgramme','regularEndDate','classDates','classSchedule'];
const normalized=value=>typeof value==='string'?value.trim():value;
function publicRow(event){return Object.fromEntries(PUBLIC_FIELDS.filter(k=>event[k]!==undefined).sort().map(k=>[k,normalized(event[k])]));}
export function contentHash(content){
 const canonical=content.events.map(publicRow).sort((a,b)=>a.id.localeCompare(b.id));
 return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}
export function compareContent(before,after){
 const previous=new Map(before.events.map(e=>[e.id,publicRow(e)]));
 const next=new Map(after.events.map(e=>[e.id,publicRow(e)]));
 const added=[],changed=[],removed=[];
 for(const [id,e]of next){
  const p=previous.get(id);
  if(!p)added.push({id,title:e.title,date:e.date});
  else{
   const fields=PUBLIC_FIELDS.filter(k=>JSON.stringify(p[k]??null)!==JSON.stringify(e[k]??null));
   if(fields.length)changed.push({id,title:e.title,date:e.date,fields});
  }
 }
 for(const [id,e]of previous)if(!next.has(id))removed.push({id,title:e.title,date:e.date});
 return {added,changed,removed};
}

// The only writer here is the local development adapter. No remote transport,
// Git credentials, merge, mail, timer or deployment is part of this module.
export function createPreparer({project=projectSnapshot,validateActions=()=>{},persist=()=>{}}={}){
 const candidates=new Map();
 return {
  prepare({source,baseline,destinations,technical}){
   try{
    const {data,audit}=project(source,baseline,destinations,technical);
    validateActions(data);
    const fingerprint=contentHash(data);
    if(fingerprint===contentHash(baseline))return {status:'unchanged',counts:{added:0,changed:0,removed:0},message:'La planilla coincide con la versión de referencia.'};
    const known=candidates.get(fingerprint);
    if(known)return {...known,reused:true};
    const diff=compareContent(baseline,data);
    const warnings=[
     ...audit.scheduleConflicts.map(e=>({id:e.id,title:data.events.find(r=>r.id===e.id)?.title,message:'Dos horarios distintos: Calendar usará un recordatorio de día completo.'})),
     ...audit.unclassified.map(e=>({...e,message:'Categoría por confirmar. La actividad permanece visible.'})),
     ...audit.pendingLocations.filter(e=>e.date!==null).map(e=>({...e,message:'Falta un punto de llegada concreto: se conserva Calendar; no se inventa Maps ni Uber.'})),
    ];
    const candidate={id:'TC-'+fingerprint.slice(0,8).toUpperCase(),status:'prepared-local',fingerprint,
     counts:{added:diff.added.length,changed:diff.changed.length,removed:diff.removed.length},
     changes:diff,warnings,sourceReadAt:source.readAt,reused:false,remoteSubmitted:false,prUrl:null};
    persist({candidate,data,audit});
    candidates.set(fingerprint,candidate);
    return candidate;
   }catch(error){return {status:'blocked',message:String(error.message),remoteSubmitted:false,prUrl:null};}
  },
  count(){return candidates.size;},
 };
}
