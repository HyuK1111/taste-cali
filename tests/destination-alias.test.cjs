const {test} = require('node:test');
const assert = require('node:assert/strict');
const {uberLink} = require('../agenda.js');
const {events} = require('../agenda-data.json');

test('a verified venue alias cannot carry an arrival to another address', async () => {
  const {findDestination} = await import('../scripts/preparation/destination-matcher.mjs');
  const studio = events.find(e => e.venue === 'Johnny Studio');
  const workshop = events.find(e => e.venue === 'La Linterna');
  for (const [reference, alias] of [[studio, 'San Antonio'], [workshop, 'La Kaseta · La Linterna']]) {
    const event = {...reference, venue: alias};
    const destination = {venue:reference.venue, address:reference.address, aliases:[alias]};
    assert.equal(findDestination(event, [destination]), destination);
    assert.ok(uberLink(reference));
    assert.equal(uberLink(event), uberLink(reference));
    const other = {...event, address:'Calle 99 #99-99, Cali'};
    assert.equal(findDestination(other, [destination]), null);
    assert.equal(uberLink(other), null);
  }
});
