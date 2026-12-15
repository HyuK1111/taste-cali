import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {decodeEnvelope,makeCandidate,validateOccurrenceActions} from './receiver.mjs';
const require=createRequire(import.meta.url),root=process.cwd();
const resultPath=path.join(root,'preparation-result.json');
const repository='HyuK1111/taste-cali';
const permittedFiles=['agenda-data.json','index.html','es/index.html','sitemap.xml'];
const {isSharePage}=require('./../build-share.cjs');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const run=(...args)=>execFileSync(process.execPath,args,{stdio:'inherit'});
const save=r=>fs.writeFileSync(resultPath,JSON.stringify(r,null,2)+'\n');
async function github(route,options={}){
 const token=process.env.GITHUB_TOKEN;if(!token)throw Error('No hay conexión de GitHub para preparar el borrador.');
 const response=await fetch('https://api.github.com/repos/'+repository+route,{...options,headers:{'Accept':'application/vnd.github+json','Authorization':'Bearer '+token,'X-GitHub-Api-Version':'2022-11-28','Content-Type':'application/json',...(options.headers||{})}});
 if(!response.ok)throw Error('GitHub no pudo completar la preparación (HTTP '+response.status+'). Revisar permisos de creación de PR.');
 return response.status===204?null:response.json();
}
function count(diff){return {added:diff.added.length,changed:diff.changed.length,removed:diff.removed.length};}
function clean(s){return String(s??'').replace(/[|\r\n`]/g,' ').slice(0,220);}
try{
 if(process.env.GITHUB_REPOSITORY!==repository||process.env.GITHUB_EVENT_NAME!=='workflow_dispatch'||process.env.GITHUB_REF!=='refs/heads/main')throw Error('La preparación sólo se ejecuta desde main y por solicitud explícita del botón.');
 const event=JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'));
 const source=decodeEnvelope(event.inputs);
 const baselineSha=git('rev-parse','HEAD');
 if(baselineSha!==event.inputs.baseline_sha)throw Error('La agenda cambió desde el clic. Pulsa Preparar actualización de nuevo.');
 const baseline=JSON.parse(fs.readFileSync('agenda-data.json'));
 const destinations=JSON.parse(fs.readFileSync('agenda.js','utf8').match(/const UBER_DESTINATIONS=(\[[\s\S]*?\]);/)[1]);
 const candidate=makeCandidate(source,baseline,destinations);
 if(candidate.unchanged){save({status:'unchanged',requestId:event.inputs.request_id,counts:count(candidate.diff),message:'La agenda ya coincide con la planilla.',remoteSubmitted:true,prUrl:null});process.exit(0);}
 const branch='codex/agenda-preparation-'+candidate.fingerprint.slice(0,20);
 if(!/^codex\/agenda-preparation-[0-9a-f]{20}$/.test(branch))throw Error('Nombre de rama inválido.');
 const dryRun=process.argv.includes('--verify-only');
 const pulls=dryRun?[]:await github('/pulls?state=all&head=HyuK1111:'+encodeURIComponent(branch)+'&base=main&per_page=10');
 const existing=pulls.find(p=>p.head.ref===branch);
 if(existing){save({status:'prepared',reused:true,requestId:event.inputs.request_id,counts:count(candidate.diff),prUrl:existing.html_url,remoteSubmitted:true,message:'Esta preparación ya tiene un PR. No se ha modificado su contenido.'});process.exit(0);}
 const remote=dryRun?'':git('ls-remote','--heads','origin','refs/heads/'+branch);
 fs.writeFileSync('agenda-data.json',JSON.stringify(candidate.data)+'\n');
 const api=require(path.join(root,'agenda.js'));
 const actions=validateOccurrenceActions(api,candidate.data);
 const previousShareFiles=git('ls-files','--','share/','p/').split('\n').filter(isSharePage);
 run('scripts/build-seo.cjs','--production');
 const {sharePages}=JSON.parse(fs.readFileSync('seo-build-report.json','utf8'));
 if(!Array.isArray(sharePages)||sharePages.some(file=>!isSharePage(file)))throw Error('Enlaces para compartir fuera del alcance de la agenda.');
 const stagedFiles=[...new Set([...permittedFiles,...previousShareFiles,...sharePages])];
 run('scripts/preparation/verify.cjs');
 if(dryRun){save({status:'verified-local',counts:count(candidate.diff),actions,requestId:event.inputs.request_id,published:false,prUrl:null});process.exit(0);}
 const latest=await github('/branches/main');if(latest.commit.sha!==baselineSha)throw Error('Main cambió durante las comprobaciones. Volver a preparar.');
 if(remote){
  git('fetch','origin','refs/heads/'+branch+':refs/remotes/origin/'+branch);
  const files=git('diff','--name-only','HEAD','origin/'+branch).split('\n').filter(Boolean);
  if(files.some(f=>!stagedFiles.includes(f))||stagedFiles.some(f=>fs.existsSync(f) ? git('rev-parse','origin/'+branch+':'+f)!==git('hash-object',f) : git('ls-tree','origin/'+branch,'--',f)!==''))throw Error('La rama existente no coincide con la preparación comprobada. No se sobrescribe.');
 }else{
 git('switch','-c',branch);
 git('config','user.name','github-actions[bot]');git('config','user.email','41898282+github-actions[bot]@users.noreply.github.com');
 git('add','--',...stagedFiles);git('diff','--cached','--check');
 const staged=git('diff','--cached','--name-only').split('\n').filter(Boolean);
 if(staged.some(f=>!stagedFiles.includes(f)))throw Error('La preparación intentó incluir archivos fuera de la agenda.');
 git('commit','-m','Prepare approved Taste Cali editorial update');
 if(git('branch','--show-current')!==branch)throw Error('Rama de destino incorrecta.');
 // Explicit destination is always a new codex branch; never main or a force push.
 execFileSync('git',['push','origin','HEAD:refs/heads/'+branch],{stdio:'inherit'});
 }
 const body=['Preparación solicitada desde el botón de Yvonne.','',
  candidate.diff.added.length+' incorporaciones; '+candidate.diff.changed.length+' fichas fuente con cambios; '+candidate.diff.removed.length+' retiros.',
  'Calendar '+actions.calendar+'; Maps '+actions.maps+'; Uber '+actions.uber+'. Mismos datos y fechas en EN/ES.',
  '', '## Revisión necesaria',
  'Este PR es un borrador. José revisa la versión y realiza el merge manual. El botón no publica, no aprueba ni fusiona.',
  'Las ubicaciones nuevas no verificadas conservan Calendar y requieren comprobación técnica para Maps/Uber. Las traducciones nuevas conservan el original hasta revisión editorial.',
  'Paquete de vista previa local en los artefactos de la ejecución: preparado con noindex. No es un enlace público de agenda ni un alojamiento privado permanente.',
  ...candidate.audit.excluded.map(e=>'- Pendiente de fecha: '+clean(e.title)+' · '+e.id),
  ...(candidate.audit.preservedFromLegacySnapshot?.length?['La versión anterior del botón omite los cinco conciertos de TC-C31. Se conserva su última ficha pública hasta actualizar el botón.']:[]),
  '', '## Altas',...candidate.diff.added.map(e=>'- '+clean(e.date)+' · '+clean(e.title)+' · '+e.id),
  '', '## Cambios',...candidate.diff.changed.map(e=>'- '+clean(e.title)+' · '+e.id+' · '+e.fields.join(', ')),
  '', '## Retiros',...candidate.diff.removed.map(e=>'- '+clean(e.title)+' · '+e.id),
 ].join('\n');
 const pr=await github('/pulls',{method:'POST',body:JSON.stringify({title:'Actualizar contenido aprobado desde la planilla de Yvonne',head:branch,base:'main',draft:true,body})});
 run('scripts/build-seo.cjs');
 // The local preview package contains only approved traveller-facing files.
 const review=path.join(root,'preparation-review');fs.mkdirSync(review,{recursive:true});
 for(const file of ['index.html','es/index.html','agenda-data.json','agenda.js','agenda-language.js','agenda-seo.js','brand-v03.css','styles.css','share-plan.css']){
  fs.mkdirSync(path.dirname(path.join(review,file)),{recursive:true});fs.copyFileSync(file,path.join(review,file));
 }
 fs.cpSync('assets',path.join(review,'assets'),{recursive:true});
 fs.cpSync('share',path.join(review,'share'),{recursive:true});
 fs.cpSync('p',path.join(review,'p'),{recursive:true});
 save({status:'prepared',requestId:event.inputs.request_id,counts:count(candidate.diff),actions,prUrl:pr.html_url,remoteSubmitted:true,reviewRequired:true,published:false,
  warnings:{scheduleConflicts:candidate.audit.scheduleConflicts.length,unclassified:candidate.audit.unclassified.length,locations:candidate.audit.pendingLocations.length},message:'Borrador preparado. José debe revisar y hacer el merge.'});
}catch(e){save({status:'blocked',message:e.message,published:false,prUrl:null});console.error(e.message);process.exitCode=1;}
