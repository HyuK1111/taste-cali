const {test,beforeEach}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {parseHTML}=require('linkedom');
const api=require('../agenda.js');
const content=require('../agenda-data.json');
const event=(id,extra={})=>({id,title:'Example '+id,approvedForPublication:true,status:'confirmed',date:'2026-12-26',startTime:'18:00',endTime:'20:00',kind:'party',primaryCategory:'dancing',...extra});
const official=event('official',{feriaProgramme:'Official',officialFeriaEvent:true});
const ally=event('ally',{feriaProgramme:'Aliado',officialFeriaEvent:false});
const independent=event('independent',{feriaProgramme:' Indep. ',officialFeriaEvent:false});
const blank=event('blank',{feriaProgramme:'   ',officialFeriaEvent:true});
const workshop=event('workshop',{feriaProgramme:'Aliado',kind:'class',primaryCategory:'classes'});
const regular=event('regular',{weekly:true,weekday:'Thursday',date:'2026-12-31',regularEndDate:'2026-12-31',feriaProgramme:'Official'});
const fixture={year:2026,events:[official,ally,independent,blank,workshop,regular]};

// The Dec 26 sample must still be upcoming when testing the filters.
beforeEach(t=>t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-26T12:00:00-05:00')}));

test('Feria view uses the nonblank source marker and excludes weekly classes regardless of the logo',()=>{
 assert.deepEqual(api.filterEvents(fixture,{view:'feria'}).map(e=>e.id).sort(),['ally','independent','official','workshop']);
 assert.equal(api.isFeriaProgramme(independent),true);
 assert.equal(api.isFeriaProgramme(blank),false);
 assert.equal(api.isFeriaProgramme(regular),false);
});
test('Feria combines with concrete day, Monday-to-Sunday week and activity category',()=>{
 assert.equal(api.filterEvents(fixture,{view:'feria',mode:'day',date:'2026-12-26'}).length,4);
 assert.equal(api.filterEvents(fixture,{view:'feria',mode:'day',date:'2026-12-27'}).length,0);
 assert.equal(api.filterEvents(fixture,{view:'feria',mode:'week',date:'2026-12-21'}).length,4);
 assert.equal(api.filterEvents(fixture,{view:'feria',mode:'week',date:'2026-12-28'}).length,0);
 assert.deepEqual(api.filterEvents(fixture,{view:'feria',category:'classes'}).map(e=>e.id),['workshop']);
});
test('the regular classes and general agenda retain their own records',()=>{
 assert.deepEqual(api.filterEvents(fixture,{view:'classes'}).map(e=>e.id),['regular']);
 assert.ok(api.filterEvents(fixture,{view:'events'}).some(e=>e.id==='independent'));
});
test('the five source-corrected allies remain in Feria without the official logo',()=>{
 for(const id of ['tc-5b2f093c-266f-4e68-ae53-e8688c40a68b','tc-748de3f6-79ca-4229-b5e6-4d22e4b22007','tc-20e4a7ab-ccf5-42f4-a444-f59c9f034209','tc-47e0ef33-5433-4d74-b5a1-854328c8b9a9','tc-80a6ac6b-5f7c-41ce-9b83-d34f91a4a009']){
  const item=content.events.find(e=>e.id===id);assert.ok(item,id);assert.equal(item.officialFeriaEvent,false);assert.equal(item.feriaProgramme,'Aliado');assert.ok(api.isFeriaProgramme(item));
 }
 const parade=content.events.find(e=>e.id==='tc-be680662-c87d-461a-92c0-0dc692ba1d89');
 assert.ok(parade);assert.equal(parade.officialFeriaEvent,true);assert.ok(api.isFeriaProgramme(parade));
});
test('the Feria button exists in both initial language pages with the canonical logo and an accessible name',()=>{
 for(const file of ['index.html','es/index.html']){
  const document=parseHTML(fs.readFileSync(file,'utf8')).document;
  assert.deepEqual([...document.querySelectorAll('[data-agenda-view]')].map(e=>e.dataset.agendaView),['events','classes','feria']);
  const button=document.querySelector('[data-agenda-view="feria"]');
  assert.equal(button.getAttribute('aria-label'),'Feria de Cali');
  assert.equal(button.querySelector('img').getAttribute('src'),'./assets/feria-oficial-2026.svg');
  assert.equal(button.getAttribute('aria-pressed'),'false');
 }
});
