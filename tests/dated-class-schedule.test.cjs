const {test}=require('node:test');
const assert=require('node:assert/strict');
const api=require('../agenda.js');
test('dated school timetables override usual weekly hours without inventing extra occurrences',async()=>{
 const {projectSnapshot}=await import('../scripts/preparation/projector.mjs');
 const id='tc-13a6bd0c-1200-4000-8000-000000000001';
 const source={spreadsheetId:'1DIkgE3TcIn8df2TVYBbGU433p2RbXkAmmsB5b88kIdE',completeRead:true,readAt:'2026-12-13T15:00:00Z',records:[{sheet:'Salsa Classes Schedule',row:3,'Taste Cali ID':id,'Decisión de Yvonne':'Aprobada','Estado de la actividad':'Confirmada','Day':'Monday','Time · Cali':'19:30–20:30','School':'Example','Class / style':'Salsa','Special remarks':'December classes at SaBaki (Cali time):\n14 Dec: 19:30–20:30\n26 Dec: 14:30–15:30','Última verificación':'13/12/2026 00:00'}]};
 const {data}=projectSnapshot(source,{year:2026,events:[]},[]);
 assert.equal(data.events[0].checkedAt,'2026-12-13');
 const cards=api.visibleEvents(data,new Date('2026-12-13T00:00:00-05:00'));
 assert.deepEqual(cards.map(e=>[e.date,e.startTime,e.endTime]),[['2026-12-14','19:30','20:30'],['2026-12-26','14:30','15:30']]);
 assert.equal(new URL(api.calendarLink(cards[1])).searchParams.get('dates'),'20261226T193000Z/20261226T203000Z');
 assert.equal(new URL(api.calendarLink(cards[1])).searchParams.has('recur'),false);
});
