const {test}=require('node:test');
const assert=require('node:assert/strict');
const api=require('../agenda.js');
const data=require('../agenda-data.json');
const at=new Date('2026-12-09T17:00:00-05:00');
const rows=api.visibleEvents(data,at);

test('regular classes stop on their school closing date and never resume on December 31',()=>{
 const regular=rows.filter(e=>e.weekly&&!e.classDates?.length);
 assert.ok(regular.length>0);
 for(const e of regular)assert.ok(e.date<=e.regularEndDate,e.id+' '+e.date);
 assert.ok(!rows.some(e=>e.weekly&&e.date==='2026-12-31'));
 const school=(name)=>regular.filter(e=>e.school===name);
 for(const [name,end]of [['Salsa en Conexión','2026-12-18'],['Visaje Caleño','2026-12-22'],['El Manicero','2026-12-23']]){
  assert.ok(school(name).length,name);
  assert.ok(school(name).every(e=>e.date<=end),name);
 }
});

test('La escuela de Baile has only its four explicitly approved dates, including the Feria exceptions',()=>{
 const specific=rows.filter(e=>e.school?.toLowerCase()==='la escuela de baile'&&e.title.startsWith('Interpretación musical para el bailador'));
 assert.equal(specific.length,8);
 for(const e of specific){
  assert.ok(['2026-12-14','2026-12-21','2026-12-26','2026-12-29'].includes(e.date));
  const footwork=e.title.includes('individual footwork');
  const feria=['2026-12-26','2026-12-29'].includes(e.date);
  assert.equal(e.startTime,feria?(footwork?'14:30':'15:30'):(footwork?'19:30':'20:30'));
  assert.equal(e.endTime,feria?(footwork?'15:30':'16:30'):(footwork?'20:30':'21:30'));
  const url=new URL(api.calendarLink(e));
  const start=new Date(e.date+'T'+e.startTime+':00-05:00').toISOString().replace(/[-:]/g,'').replace('.000','');
  assert.equal(url.searchParams.get('dates').split('/')[0],start);
  assert.equal(url.searchParams.has('recur'),false);
 }
});

test('the five released TibiriTabara concerts and approved unclassified events remain visible',()=>{
 const released=['tc-0ab24f5e-615c-413e-a1b2-17b130cd432f','tc-66cedcab-fc85-43b6-a5bb-13650b68f5f5','tc-71cc08e3-b4ee-4a1e-88f9-569baf23b112','tc-5e6a49d8-89ba-4d41-b759-1cc10183200a','tc-612085d3-58d3-49f0-b7d3-dfd2cfea5992'];
 assert.ok(released.every(id=>rows.some(e=>e.id===id&&e.feriaProgramme==='Indep.'&&e.officialFeriaEvent===false)));
 const afterFruko=api.visibleEvents(data,new Date('2026-12-13T00:00:00-05:00'));
 assert.ok(!afterFruko.some(e=>/Fruko en La Linterna/i.test(e.title)));
 for(const e of data.events.filter(e=>e.primaryCategory===null&&e.date>='2026-12-09'))assert.ok(rows.some(r=>r.id===e.id),e.id);
 assert.ok(rows.some(e=>e.primaryCategory==='culture'));
});

test('every new verified venue uses its exact destination and has Maps and Calendar',()=>{
 const venues=['La Esquina Caliente Salsoteca','Museo de la Salsa','La Pérgola','Verde Arena','Parque de la Retreta','Teatro Calima','La Comadre Club','Hotel Intercontinental Cali'];
 for(const venue of venues){
  const found=rows.filter(e=>e.venue===venue);assert.ok(found.length,venue);
  const ids=new Set();
  for(const e of found){
   assert.ok(api.calendarLink(e));assert.ok(api.directionsLink(e),venue);
   const drop=JSON.parse(new URL(api.uberLink(e)).searchParams.get('drop[0]'));
   ids.add(drop.id);assert.ok(drop.id);assert.equal(drop.provider,'google_places');
  }
  assert.equal(ids.size,1,venue);
 }
 // A confirmed intersection supports Maps without assuming an Uber drop-off.
 for(const day of ['2026-12-27','2026-12-28']){
  const area=rows.find(e=>e.date===day&&e.venue==='Barrio Obrero'&&e.address.includes(' con Calle '));
  assert.ok(area,day);
  assert.ok(api.calendarLink(area));
  const destination=new URL(api.directionsLink(area)).searchParams.get('destination');
  assert.ok(destination.includes(area.address));
  assert.equal(api.uberLink(area),null);
 }
});

test('past weeks disappear at Monday midnight in Cali, while the current week remains available',()=>{
 assert.equal(api.caliToday(new Date('2026-12-14T04:59:59Z')),'2026-12-13');
 assert.equal(api.caliToday(new Date('2026-12-14T05:00:00Z')),'2026-12-14');
 const before=api.availableWeeks(2026,'2026-12-13'),after=api.availableWeeks(2026,'2026-12-14');
 assert.equal(before[0].start,'2026-12-07');assert.equal(after[0].start,'2026-12-14');
 assert.ok(after.every(w=>w.end>='2026-12-14'));
});
