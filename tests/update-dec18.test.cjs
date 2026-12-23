const {test}=require('node:test');const assert=require('node:assert/strict');const api=require('../agenda.js'),data=require('../agenda-data.json'),language=require('../agenda-language.js');
const get=id=>data.events.find(e=>e.id===id);
test('December 18 additions use their own dates and verified arrival destinations',()=>{
for(const [id,start,end,venue]of [['tc-76ccc5af-4e40-4b83-acc6-3841a2da4d13','20261218T210000Z','20261219T040000Z','Calle 9  Carrera 66'],['tc-47956c5d-1088-4305-8a46-2704adf83056','20261219T010000Z','20261219T090000Z','Cl. 20 #3-14']]){
const e=get(id),c=new URL(api.calendarLink(e));assert.equal(c.searchParams.get('dates'),start+'/'+end);assert.equal(c.searchParams.get('stz'),'America/Bogota');assert.equal(c.searchParams.has('recur'),false);assert.ok(api.directionsLink(e));const d=JSON.parse(new URL(api.uberLink(e)).searchParams.get('drop[0]'));assert.equal(d.addressLine1,venue);assert.ok(d.id);assert.equal(d.provider,'google_places');}
});
test('changed start and overnight end are carried into Calendar',()=>{
assert.match(api.calendarLink(get('tc-3e0b8964-4720-419c-ae07-d8afd605c443')),/20261220T220000Z/);assert.match(api.calendarLink(get('tc-0c5b29fb-3b9c-4dbc-adbd-b59670a31603')),/20261219T100000Z/);
});
test('sold-out entry stays visible and is not shown as price pending',()=>{const e=get('tc-c48597b9-9cb2-43d7-9f1c-6766c973a21a');assert.equal(api.pricePresentation(e).summary,'Sold out');assert.equal(language.translate('Sold out','es'),'Agotado');});
test('approved Manicero date-specific sessions survive the sheet refresh',()=>{const rows=api.visibleEvents(data,new Date('2026-12-18T11:00:00-05:00'));for(const [id,date,time]of [['tc-e76350a4-4531-4b9a-8bee-533a8608f98d','2026-12-21','18:30'],['tc-e3e9cee6-1cff-44cd-afc9-61df3d85f3ab','2026-12-22','18:30'],['tc-be8564db-b4a4-4239-95fd-2047041cf9c2','2026-12-23','18:30'],['tc-135b713e-585f-4a7e-9ed2-d19de0c2481b','2026-12-23','20:00']]){const e=rows.find(e=>e.id===id&&e.date===date);assert.ok(e);assert.equal(e.startTime,time);assert.ok(api.calendarLink(e));}});
