const {test}=require('node:test');const assert=require('node:assert/strict');const api=require('../agenda.js'),data=require('../agenda-data.json'),{translate}=require('../agenda-language.js');const get=id=>data.events.find(e=>e.id===id);
test('new December 23 update uses dated Calendar sessions and reusable precise arrivals',()=>{
 for(const venue of ['Bailatino Menga','Cardinals','Andrés Carne de Res Cali','Bohío Restaurante','Casa Obeso Mejía','Johnny Studio','Outside El Mulato Cabaret','Barrio Obrero · Carrera 11B']){
  const rows=data.events.filter(e=>e.venue===venue);assert.ok(rows.length,venue);for(const row of rows){assert.ok(api.directionsLink(row),row.id);const drop=JSON.parse(new URL(api.uberLink(row)).searchParams.get('drop[0]'));assert.ok(drop.id);assert.equal(drop.provider,'google_places');assert.ok(api.calendarLink(row));}
 }
 const late=get('tc-47061921-792b-4ef0-b639-08d37b503a30');assert.equal(new URL(api.calendarLink(late)).searchParams.get('dates'),'20261226T023000Z/20261226T110000Z');
 const open=get('tc-f6c087bf-1332-4729-8d51-86ddec100546');assert.equal(new URL(api.calendarLink(open)).searchParams.get('dates'),'20261225T230000Z/20261226T050000Z');
});
test('livestream update removes physical destinations and keeps each day of a two-day pass',()=>{
 for(const [id,end]of [['tc-510d1ea1-298d-435b-84f6-f165a47e8964','20261227T213000Z'],['tc-8c133b26-f45a-4156-9e6f-bb14e042f3d1','20261228T210000Z']]){const row=get(id);assert.equal(row.venue,'Online (livestream)');assert.equal(api.directionsLink(row),null);assert.equal(api.uberLink(row),null);assert.equal(new URL(api.calendarLink(row)).searchParams.get('dates').split('/')[1],end);assert.match(translate(row.specialRemarks,'es'),/presenciales.*agotadas/);}
});
test('duplicate evidence may reuse one precise arrival but never an ambiguous different destination',async()=>{
 const {findDestination}=await import('../scripts/preparation/destination-matcher.mjs');const e={id:'tc-11111111-1111-4111-8111-111111111111',venue:'Hotel Example',address:'Avenida Colombia #2-72, Cali'};const first={key:'one',venue:e.venue,address:'Av. Colombia #2-72, Cali',mapsVerified:true,drop:{id:'place-one',provider:'google_places',latitude:3.45,longitude:-76.53}};
 assert.equal(findDestination(e,[first,{...first,key:'duplicate'}]),first);assert.equal(findDestination(e,[first,{...first,key:'different',drop:{...first.drop,id:'place-two'}}]),null);assert.equal(findDestination({...e,address:'Avenida Colombia #3-70, Cali'},[first]),null);
});
test('the refreshed price qualifiers survive in cards, Calendar and both languages',()=>{
 const from=get('tc-02593b3a-7b66-4cc5-8af2-a3274c0b14a2');assert.equal(api.pricePresentation(from).summary,'From COP 35,000');assert.equal(translate(api.pricePresentation(from).summary,'es'),'Desde COP 35.000');
 const published=get('tc-733814e8-b1a5-4ef4-b555-c1ef52a65935');assert.equal(api.pricePresentation(published).summary,'COP 180,000 · last published tier');assert.equal(translate(api.pricePresentation(published).summary,'es'),'COP 180.000 · última etapa publicada');
 assert.equal(api.pricePresentation(get('tc-15696afe-ab20-435c-99db-1307a0fd7ce8')).summary,'Only table bookings');
});
test('approved editorial translations tolerate a source capitalization change without changing English',()=>{
 const label='Salsódromo · Street parade';assert.equal(translate(label,'en'),label);assert.equal(translate(label,'es'),translate('Salsódromo · Street Parade','es'));assert.notEqual(translate(label,'es'),label);
});
