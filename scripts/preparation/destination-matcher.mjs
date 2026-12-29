// Shared by the browser and source projector. A new approved row at a known
// physical address can use its arrival without waiting for another ID allowlist.
export function findDestination(event, records) {
  const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
  const venue=value=>normalize(value).replace(/[^a-z0-9]/g,'');
  const address=value=>{
    const raw=normalize(value).replace(/\b(?:cra|cr|kr)\.?\s*/g,'carrera ').replace(/\bcl\.?\s*/g,'calle ').replace(/\bdg\.?\s*/g,'diagonal ').replace(/\b(?:avda|av)\b\.?\s*/g,'avenida ');
    const street=raw.match(/\b(?:calle|carrera|diagonal|avenida)\s+[^,·]*#[^,·]+/);
    return (street?street[0]:raw).replace(/[–—−]/g,'-').replace(/\s+/g,'').replace(/\./g,'');
  };
  if(!/^tc-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(event.id||''))return null;
  // A programme or neighbourhood alias is valid only at the full verified address.
  const candidates=records.filter(r=>
    (venue(r.venue)===venue(event.venue)&&(address(r.address)===address(event.address)||r.verifiedAddresses?.includes(event.address)))||
    (r.aliases?.includes(event.venue)&&r.address===event.address));
  const exact=candidates.find(r=>r.ids?.includes(event.id));
  if(exact)return exact;
  const keyed=candidates.find(r=>r.key===event.uberDestinationKey);
  if(keyed)return keyed;
  if(candidates.length===1)return candidates[0];
  // Duplicate evidence for one arrival is safe to reuse; distinct arrivals are not.
  const arrival=r=>r.drop&&JSON.stringify([r.drop.id,r.drop.provider,r.drop.latitude,r.drop.longitude,r.mapsVerified!==false]);
  if(candidates.length>1&&arrival(candidates[0])&&candidates.every(r=>arrival(r)===arrival(candidates[0])))return candidates[0];
  // The park and its Viejoteca share an address. Do not silently interchange them.
  if(/viejoteca/i.test(event.title+' '+event.venue))return candidates.find(r=>r.key==='Viejoteca')||null;
  if(/acuaparque/i.test(event.venue))return candidates.find(r=>r.key==='Acuaparque')||null;
  return null;
}
