/** @OnlyCurrentDoc */
// Taste Cali: editor menu + public snapshot. Existing Code.gs stays untouched.
var TC_SOURCE_ID = '1DIkgE3TcIn8df2TVYBbGU433p2RbXkAmmsB5b88kIdE';
var TC_REPOSITORY = 'HyuK1111/taste-cali';
var TC_WORKFLOW = 'taste-cali-prepare.yml';
var TC_HOLDS = [];
var TC_JANUARY_CANDIDATES = [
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
];
var TC_HEADERS = {
 'Agenda_2026':['Date','Weekd','Event Title','Venue','Type of Event','Estado de la actividad','Description','Pick of the day','Official Feria event','Feria Events','Address','Google Maps link','Start time · Cali','End time · Cali','Schedule notes · Cali','Price from (COP)','Price / entry details','Special remarks','Official Link','Ticket / booking link','Última verificación','Decisión de Yvonne','Taste Cali ID'],
 'Salsa Classes Schedule':['Day','Time · Cali','School','Class / style','Level','Address','Drop-in price (COP)','Official Link','Other price details','Special remarks','Decisión de Yvonne','Estado de la actividad','Última verificación','Taste Cali ID']
};

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Taste Cali').addItem('Preparar actualización…','openTasteCaliPanel').addToUi();
}
function openTasteCaliPanel() {
  SpreadsheetApp.getUi().showSidebar(HtmlService.createHtmlOutputFromFile('TasteCaliPanel').setTitle('Taste Cali · Actualización'));
}
function tcSha_(value) {
 return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,value,Utilities.Charset.UTF_8).map(function(b){return ('0'+(b&255).toString(16)).slice(-2);}).join('');
}
function tcGithub_(route,method,payload) {
 var token=PropertiesService.getScriptProperties().getProperty('TC_GITHUB_DISPATCH_TOKEN');
 if(!token)throw new Error('La conexión con GitHub aún no está configurada. La agenda no se ha modificado.');
 var options={method:method||'get',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},muteHttpExceptions:true,followRedirects:false};
 if(payload){options.contentType='application/json';options.payload=JSON.stringify(payload);}
 var response=UrlFetchApp.fetch('https://api.github.com/repos/'+TC_REPOSITORY+route,options);
 var status=response.getResponseCode();
 if(status===401)throw new Error('GitHub rechazó la conexión. Avisa a 99 para revisar la vigencia de la credencial. La agenda no se ha publicado.');
 if(status<200||status>=300)throw new Error(status===404?'La pieza de preparación todavía no está disponible en GitHub. Falta completar el merge de instalación.':'GitHub no pudo completar la operación (HTTP '+status+'). La agenda no se ha publicado.');
 return status===204?null:JSON.parse(response.getContentText());
}
function tcPublicSnapshot_(source) {
 var ids={};
 source.records=source.records.filter(function(r){
  if(r['Decisión de Yvonne']!=='Aprobada')return false;
  var state=r['Estado de la actividad'];
  if(['Confirmada','Por confirmar','Cancelada','Reprogramada','Finalizada'].indexOf(state)===-1)throw new Error('Estado inválido en '+r.sheet+', fila '+r.row+'.');
  var weekly=r.sheet==='Salsa Classes Schedule';
  var id=r['Taste Cali ID'];
  var january=!weekly && state==='Por confirmar' && TC_JANUARY_CANDIDATES.indexOf(id)!==-1
    && /^(?:0?[1-9]|[12]\d|3[01])[\/.]0?1[\/.]2027$/.test(String(r.Date).trim());
  if(state!=='Confirmada' && !(weekly && state==='Por confirmar') && !january)return false;
  if(!/^tc-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)||ids[id])throw new Error('Falta un ID único en '+r.sheet+', fila '+r.row+'.');
  ids[id]=true;
  return TC_HOLDS.indexOf(id)===-1;
 });
 if(source.records.length===0)throw new Error('La lectura no contiene actividades elegibles. Revisar antes de retirar fichas.');
 source.sheets=Object.keys(TC_HEADERS);
 source.editorialSnapshotVersion=3;
 return source;
}
function prepareTasteCaliUpdate() {
 var lock=LockService.getScriptLock();
 if(!lock.tryLock(3000))return {status:'pending',message:'Ya se está preparando otra solicitud. Vuelve a comprobar en un momento.'};
 try{
  var source=tcPublicSnapshot_(stableTasteCaliCapture_());
  // The source stays private until approval/status filtering has completed.
  // The token is never sent to the browser or stored in the spreadsheet grid.
  tcGithub_('/actions/workflows/'+TC_WORKFLOW);
  // Reuse the authorized connection to avoid shared anonymous API rate limits.
  var baseline=tcGithub_('/branches/main').commit.sha;
  var canonical=source.records.map(function(r){var copy=Object.assign({},r);delete copy.row;return copy;}).sort(function(a,b){return a['Taste Cali ID'].localeCompare(b['Taste Cali ID']);});
  var requestId='tc-'+tcSha_(baseline+JSON.stringify(canonical)).slice(0,32);
  var prior=tcStatus_(requestId);
  if(prior&&prior.status!=='blocked')return Object.assign({},prior,{reused:true});
  var text=JSON.stringify(source);
  var compressed=Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(text,'application/json')).getBytes());
  if(compressed.length>60000)throw new Error('El paquete excede el tamaño permitido. No se ha enviado.');
  // Prueba privada mientras se integra el receptor de enero.
  if(baseline.slice(0,8)==='d784bd6e'){
   var provisional=source.records.filter(function(r){return r.sheet==='Agenda_2026'&&r['Estado de la actividad']==='Por confirmar';}).length;
   var summary='GitHub conectado. '+source.records.length+' registros elegibles, incluidos '+provisional+' planes por confirmar. Paquete verificado ('+compressed.length+' caracteres). Falta integrar la reparación de enero en GitHub para preparar el borrador.';
   console.log(summary);
   return {status:'blocked',message:summary,remoteSubmitted:false,published:false};
  }
  tcGithub_('/actions/workflows/'+TC_WORKFLOW+'/dispatches','post',{ref:'main',inputs:{request_id:requestId,baseline_sha:baseline,digest:tcSha_(text),snapshot_gzip:compressed}});
  PropertiesService.getScriptProperties().setProperty('TC_LAST_REQUEST_ID',requestId);
  return {status:'pending',requestId:requestId,message:'Solicitud enviada. Se están comprobando los datos y preparando el borrador.',remoteSubmitted:true,published:false};
 }catch(e){return {status:'blocked',message:e.message,remoteSubmitted:false,published:false};}
 finally{lock.releaseLock();}
}
function checkTasteCaliUpdate(requestId) {
 if(!/^tc-[0-9a-f]{32}$/.test(requestId||''))return {status:'blocked',message:'Referencia de preparación inválida.'};
 try{return tcStatus_(requestId)||{status:'pending',requestId:requestId,message:'La solicitud está en cola.',published:false};}
 catch(e){return {status:'blocked',message:e.message,published:false};}
}
function tcStatus_(requestId) {
 var list=tcGithub_('/actions/workflows/'+TC_WORKFLOW+'/runs?event=workflow_dispatch&per_page=50');
 var run=list.workflow_runs.find(function(r){return r.display_title==='Taste Cali prepare · '+requestId;});
 if(!run)return null;
 if(run.status!=='completed')return {status:'pending',requestId:requestId,runUrl:run.html_url,message:'Preparación en curso. La agenda pública no cambia.',published:false};
 var artifacts=tcGithub_('/actions/runs/'+run.id+'/artifacts');
 var artifact=artifacts.artifacts.find(function(a){return a.name==='preparation-result'&&!a.expired;});
 if(!artifact)return {status:'blocked',requestId:requestId,runUrl:run.html_url,message:'La ejecución terminó sin resultado comprobable. Revisar antes de reenviar.',published:false};
 var token=PropertiesService.getScriptProperties().getProperty('TC_GITHUB_DISPATCH_TOKEN');
 var redirect=UrlFetchApp.fetch('https://api.github.com/repos/'+TC_REPOSITORY+'/actions/artifacts/'+artifact.id+'/zip',{headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json'},followRedirects:false,muteHttpExceptions:true});
 if(redirect.getResponseCode()!==302)throw new Error('No se pudo comprobar el resultado de GitHub.');
 var location=redirect.getAllHeaders().Location||redirect.getAllHeaders().location;
 // Never forward the GitHub bearer credential to an artifact storage host.
 if(!/^https:\/\/[a-z0-9.-]+\.(?:blob\.core\.windows\.net|actions\.githubusercontent\.com)\//i.test(location||''))throw new Error('Servidor de resultados no reconocido.');
 var zipped=UrlFetchApp.fetch(location,{followRedirects:false,muteHttpExceptions:true});
 if(zipped.getResponseCode()!==200||zipped.getContent().length>2000000)throw new Error('Resultado incompleto o demasiado grande.');
 var entries=Utilities.unzip(zipped.getBlob().setContentType('application/zip'));
 var resultFile=entries.find(function(b){return b.getName()==='preparation-result.json';});
 if(!resultFile||resultFile.getBytes().length>100000)throw new Error('Falta el resultado verificable.');
 var result=JSON.parse(resultFile.getDataAsString('UTF-8'));
 if(['prepared','unchanged','blocked'].indexOf(result.status)===-1)throw new Error('Estado de preparación incorrecto.');
 if(result.prUrl&&!/^https:\/\/github\.com\/HyuK1111\/taste-cali\/pull\/\d+$/.test(result.prUrl))throw new Error('Enlace de PR inesperado.');
 result.runUrl=run.html_url;result.requestId=requestId;return result;
}
function tasteCaliInstallationCheck() {
 var source=tcPublicSnapshot_(stableTasteCaliCapture_());
 return {spreadsheetId:source.spreadsheetId,records:source.records.length,readAt:source.readAt,columnsOnly:true,publicChanged:false,requestSent:false};
}
function captureTasteCaliSource_() {
 var book=SpreadsheetApp.getActiveSpreadsheet();
 if(!book || book.getId()!==TC_SOURCE_ID)throw new Error('Planilla de origen incorrecta.');
 var records=[];
 Object.keys(TC_HEADERS).forEach(function(name){
  var sheet=book.getSheetByName(name);
  if(!sheet)throw new Error('Falta la pestaña '+name);
  var last=sheet.getLastRow(),width=sheet.getLastColumn();
  if(last<2||last>5000||width>100)throw new Error('Estructura de planilla fuera del contrato de lectura.');
  var heads=sheet.getRange(2,1,1,width).getDisplayValues()[0];
  var selected=TC_HEADERS[name];
  selected.forEach(function(h){
   if(heads.filter(function(v){return v===h;}).length!==1)throw new Error('Revisar encabezado: '+h);
  });
  var rows=[];
  // Only whitelisted public/control columns are requested. No full data grid,
  // notes, participant records, personal contacts, or source internals.
  selected.forEach(function(h){
   if(last===2)return;
   var column=sheet.getRange(3,heads.indexOf(h)+1,last-2,1).getDisplayValues();
   column.forEach(function(cell,i){
    if(!rows[i])rows[i]={sheet:name,row:i+3};
    rows[i][h]=cell[0];
   });
  });
  var check=sheet.getRange(2,1,1,width).getDisplayValues()[0];
  if(JSON.stringify(check)!==JSON.stringify(heads))throw new Error('Los encabezados cambiaron durante la lectura. Reintentar.');
  rows.forEach(function(row){
   if(['Aprobada','Pendiente','Descartada'].indexOf(row['Decisión de Yvonne'])!==-1)records.push(row);
  });
 });
 return {spreadsheetId:TC_SOURCE_ID,readAt:new Date().toISOString(),completeRead:true,records:records};
}
function stableTasteCaliCapture_() {
 // Two equal reads prevent packaging an ordinary edit made between columns.
 // Source changes after this snapshot belong to the next button press.
 var one=captureTasteCaliSource_(),two=captureTasteCaliSource_();
 if(JSON.stringify(one.records)!==JSON.stringify(two.records))throw new Error('La planilla sigue cambiando. Termina de editar y vuelve a preparar.');
 return two;
}
