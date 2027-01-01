(function () {
  "use strict";
  const TIME_ZONE = "America/Bogota";
  const languageApi = typeof module === "object" && module.exports && typeof require === "function"
    ? require("./agenda-language.js") : globalThis.TasteCaliLanguage;
  let language = "en";
  const translate = (value, locale = language) => languageApi?.translate(value, locale) ?? value;
  // School closure confirmed by José for these two dates only.
  const SCHOOL_CLOSED_DATES = new Set(["2026-12-07", "2026-12-08"]);
  function closedClassDate(event,date=event?.date) {
    return (event?.weekly===true||event?.kind==="class")&&SCHOOL_CLOSED_DATES.has(date);
  }
  const KINDS = new Map([["class","Class"],["social","Social dance"],["party","Salsa party"],["music","Live music"],["feria","Feria de Cali"],["other","In Cali"]]);
  const STATUSES = new Map([["proposed","To be confirmed"],["confirmed","Confirmed"],["rescheduled","Rescheduled"],["cancelled","Cancelled"],["completed","Ended"]]);
  const CATEGORIES = [['classes','Classes & workshops'],['dancing','Dancing & parties'],['music','Music & shows'],['beyond','Beyond salsa'],['culture','Salsa Culture']];
  const CATEGORY_LABELS=new Map(CATEGORIES);
  const CLASS_LEVELS=['Absolute beginner','Basic','Intermediate','Advanced'];
  const CLASS_FILTERS={school:['School','All schools'],level:['Level','All levels'],style:['Salsa style','All salsa styles']};
  const filters={view:'events',mode:'all',date:'',category:'all',school:'all',level:'all',style:'all'};
  const dayFormatters = {
    en: new Intl.DateTimeFormat("en",{weekday:"short",timeZone:TIME_ZONE}),
    es: new Intl.DateTimeFormat("es-CO",{weekday:"short",timeZone:TIME_ZONE}),
  };
  const dateFormatter = new Intl.DateTimeFormat("en",{day:"numeric",month:"short",year:"numeric",timeZone:TIME_ZONE});
  function validDate(value) {
    if (typeof value!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value+"T12:00:00Z");
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0,10)===value;
  }
  function caliInstant(date,time) {
    return validDate(date) && typeof time==="string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)
      ? new Date(date+"T"+time+":00-05:00") : null;
  }
  function httpsUrl(value) {
    if (typeof value!=="string" || !value) return null;
    try {
      const u=new URL(value);
      return u.protocol==="https:" && !u.username && !u.password ? u.href : null;
    } catch { return null; }
  }
  // Agenda_2026 is still the editorial source across the year boundary.
  const supportedYear = year => year===2026 || year===2027;
  const inSeason = date => validDate(date) && date>='2026-11-30' && date<='2027-12-31';
  const shortMonths = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  function isCandidate(e) {
    return e.status==='proposed' && e.provisionalNotice===true && !e.weekly && e.date?.startsWith('2027-01-');
  }
  function isApproved(event,year) {
    if (event?.approvedForPublication!==true || typeof event.title!=="string" || !event.title.trim() || !STATUSES.has(event.status)) return false;
    if (!supportedYear(year)) return false;
    if (event.weekly===true) return typeof event.weekday==="string" && event.weekday.length>0 &&
      (!event.date || classDateAllowed(event,event.date));
    if (validDate(event.date)) return inSeason(event.date) &&
      (event.date<'2027-01-01' || event.status==='confirmed' || isCandidate(event));
    return event.status==="rescheduled" || event.status==="cancelled";
  }
  function eventEndsAt(event) {
    if(event.weekly&&!validDate(event.date)) {
      const last=expandWeeklyClass(event).at(-1);
      return last?eventEndsAt(last):null;
    }
    if(!validDate(event.date)) return null;
    const endDate=validDate(event.endDate)&&event.endDate>=event.date?event.endDate:event.date;
    if(event.allDay!==true&&event.startTime&&event.endTime) {
      const end=caliInstant(endDate,event.endTime);
      const start=caliInstant(event.date,event.startTime);
      if(end&&start&&end>start)return end;
    }
    return new Date(caliInstant(endDate,"00:00").getTime()+86_400_000);
  }
  function pendingFeriaDate(event) {
    return event?.dateStatus==='to-be-confirmed' && !event.date && event.approvedForPublication===true &&
      typeof event.title==='string' && event.title.trim()!=='' && event.status==='confirmed' && isFeriaProgramme(event);
  }
  function visibleEvents(content,now=new Date()) {
    if (!supportedYear(content?.year) || !Array.isArray(content.events)) return [];
    return content.events.flatMap(expandWeeklyClass).filter(e=>!closedClassDate(e) && isApproved(e,content.year) && classDateAllowed(e,e.date) && e.status!=="completed" && (!eventEndsAt(e)||eventEndsAt(e)>now))
      .sort((a,b)=>(a.date||"9999").localeCompare(b.date||"9999") ||
        (a.startTime||"99:99").localeCompare(b.startTime||"99:99") || a.title.localeCompare(b.title));
  }
  function classDateAllowed(event,date) {
    if(!event?.weekly)return true;
    if(!inSeason(date)||date<'2026-12-01')return false;
    // Only dated, explicitly confirmed sessions can cross the school break.
    if(date>='2027-01-01')return event.status==='confirmed' && event.approvedForPublication===true &&
      Array.isArray(event.classDates) && event.classDates.includes(date);
    if(Array.isArray(event.classDates)&&event.classDates.length)return event.classDates.includes(date);
    const end=validDate(event.regularEndDate)&&event.regularEndDate.startsWith('2026-12-')?event.regularEndDate:'2026-12-19';
    return date<=end && (date<'2026-12-24'||date>'2026-12-30');
  }
  function expandWeeklyClass(event) {
    if(!event?.weekly||validDate(event.date))return [event];
    if(!isApproved(event,2026))return [];
    const occurrences=[];
    const dates=Array.isArray(event.classDates)&&event.classDates.length
      ? [...new Set(event.classDates.filter(inSeason))].sort()
      : Array.from({length:31},(_,i)=>'2026-12-'+String(i+1).padStart(2,'0'));
    for(const date of dates) {
      const occurrence=calendarOccurrence(event,{mode:'day',date});
      if(occurrence)occurrences.push(occurrence);
    }
    return occurrences;
  }
  function caliToday(instant=new Date()) {
    const parts=new Intl.DateTimeFormat('en',{timeZone:TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(instant);
    const get=k=>parts.find(p=>p.type===k).value;
    return get('year')+'-'+get('month')+'-'+get('day');
  }
  function weekRange(date) {
    if(!validDate(date))return null;
    const start=new Date(date+'T12:00:00Z');start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+6)%7);
    const end=new Date(start);end.setUTCDate(end.getUTCDate()+6);
    return {start:start.toISOString().slice(0,10),end:end.toISOString().slice(0,10)};
  }
  function availableWeeks(year,today=caliToday(),events=[]) {
    if(!supportedYear(year)||!validDate(today))return [];
    const first=year===2026?'2026-12-01':'2027-01-01';
    const last=events.reduce((end,e)=>{
      if(!e.approvedForPublication||(e.status!=='confirmed'&&!isCandidate(e)))return end;
      const dates=e.weekly?(Array.isArray(e.classDates)?e.classDates:[]):[e.date,e.endDate];
      return dates.reduce((v,d)=>inSeason(d)&&d>v?d:v,end);
    },year===2026?'2026-12-31':'2027-01-31');
    const weeks=[];
    for(let monday=weekRange(today>first?today:first).start;monday<=last;) {
      const range=weekRange(monday);
      if(range.end>=today)weeks.push(range);
      monday=new Date(Date.parse(range.end+'T00:00:00Z')+86_400_000).toISOString().slice(0,10);
    }
    return weeks;
  }
  function isSalsaClass(event) {
    // Dated school sessions are single listings, not weekly rules.
    return event.weekly===true || (event.kind==="class" && event.date>='2027-01-01' &&
      !isFeriaProgramme(event));
  }
  function classSchools(event) {
    const school=(event.school||(isSalsaClass(event)?event.venue:'')||'').trim();
    return school?[school]:[];
  }
  function classLevels(event) {
    const level=(event.level||(event.weekly?event.summary:event.title)||'').toLowerCase().split(';',1)[0];
    const all=/\ball levels\b|\b(?:basic|beginner)\s*[–—-]\s*advanced\b/.test(level);
    const absolute=/\b(?:absolute beginners?|from scratch|no (?:prior |previous )?experience required)\b/.test(level);
    const basic=/\bbasic\b/.test(level)||(!absolute&&/\b(?:beginner|initiation)\b/.test(level));
    return CLASS_LEVELS.filter((_,i)=>[absolute,all||basic,all||/\bintermediate\b/.test(level),all||/\badvanced\b/.test(level)][i]);
  }
  function classStyles(event) {
    const style=(event.salsaStyle||event.title||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
    if (/\bcalena\b/.test(style)) return ['Salsa caleña'];
    if (/\ben linea\b/.test(style)) return ['Salsa en línea'];
    if (/\bcubana\b/.test(style)) return ['Salsa cubana'];
    return /\bsalsa\b/.test(style)?['Salsa (style not specified)']:[];
  }
  const classValues={school:classSchools,level:classLevels,style:classStyles};
  function isFeriaProgramme(event) {
    return event?.weekly!==true && String(event?.feriaProgramme ?? '').trim()!=='';
  }
  function filterEvents(content,selection={},now=new Date()) {
    const classesView=selection.view==='classes';
    const range=selection.mode==='week'?weekRange(selection.date):null;
    const category=selection.category||'all';
    const events=visibleEvents(content,now);
    const overlaps=(e,start,end)=>validDate(e.date) && e.date<=end &&
      (e.date>=start || (e.endDate>=start && eventEndsAt(e)>caliInstant(start,'00:00')));
    if(caliToday(now)<='2026-12-30'&&selection.view==='feria'&&selection.mode!=='day'&&selection.mode!=='week'&&supportedYear(content?.year)&&Array.isArray(content.events)) {
      events.push(...content.events.filter(pendingFeriaDate));
    }
    return events.filter(event=>{
      if(isSalsaClass(event)!==classesView)return false;
      if(pendingFeriaDate(event)&&(selection.view!=='feria'||selection.mode==='day'||selection.mode==='week'))return false;
      if(selection.view==='feria'&&!isFeriaProgramme(event))return false;
      if(selection.mode==='day'&&(!validDate(selection.date)||!overlaps(event,selection.date,selection.date)))return false;
      if(selection.mode==='week'&&(!range||!overlaps(event,range.start,range.end)))return false;
      if(classesView) {
        return Object.entries(classValues).every(([key,values])=>!selection[key]||selection[key]==='all'||values(event).includes(selection[key]));
      }
      return category==='all'||event.primaryCategory===category;
    });
  }
  function directionsLink(event) {
    if(!isApproved(event,2026) || event.locationVerified!==true || !validDate(event.locationCheckedAt) || !event.venue || !event.address || ['cancelled','completed','rescheduled'].includes(event.status))return null;
    if(/confirm|\btbc\b|\btbd\b|por definir|other locations|various/i.test(event.venue+' '+event.address))return null;
    const url=new URL('https://www.google.com/maps/dir/');
    url.search=new URLSearchParams({api:'1',destination:event.venue+', '+event.address+(/(?:Cali|Yumbo)\b/i.test(event.address)?', Colombia':', Cali, Colombia')}).toString();
    const verifiedDestination=findDestination(event,UBER_DESTINATIONS);
    // These venues share a postal destination with a larger complex. Their
    // verified place IDs keep Maps on the baseball venue or the Viejoteca.
    const needsExactPlace=['Diamante de Béisbol','Viejoteca'].includes(verifiedDestination?.key);
    const placeId=event.placeId||(needsExactPlace?verifiedDestination.drop.id:null);
    if(placeId && /^ChI[A-Za-z0-9_-]+$/.test(placeId))url.searchParams.set('destination_place_id',placeId);
    return url.href.length<=2048?url.href:null;
  }
  // Current source aliases matched to the destination evidence in TC-C26, 2026-12-02.
  // Exact ID, venue and address are required; unresolved Uber arrivals are excluded.
  const UBER_DESTINATIONS=[
  {
    "key": "La Topa Tolondra",
    "venue": "La Topa Tolondra",
    "address": "Calle 5 #13-27, San Juan Bosco, Cali",
    "latitude": 3.4442853,
    "longitude": -76.5365133,
    "checkedAt": "2026-12-02",
    "source": "https://www.waze.com/live-map/directions?to=place.ChIJDywxkqmmMI4RZK_O6wuppT8",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4442752999999997,
      "longitude": -76.5365369,
      "addressLine1": "Cl 5 entre Kr 14 y 13",
      "addressLine2": "COMUNA 3, Cali, Valle del Cauca",
      "id": "ChIJHRmqumKmMI4RUO9pX0qGwKw",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-3e82179c-aa90-4c11-8460-b3624b0fdfc4",
      "tc-4e77d63d-8b82-4081-a93c-5240d1e1a7e1",
      "tc-d6a127d2-74db-4286-98b2-e28449a2c63d",
      "tc-37ca4d99-77b3-4a5d-a83d-a7d93b3c2914",
      "tc-3e0b8964-4720-419c-ae07-d8afd605c443"
    ]
  },
  {
    "key": "El Mulato Cabaret",
    "venue": "El Mulato Cabaret",
    "address": "Carrera 32 #7-43, El Cedro, Cali",
    "latitude": 3.428413,
    "longitude": -76.538077,
    "checkedAt": "2026-12-02",
    "source": "https://www.waze.com/live-map/directions?to=place.ChIJP4LM75mmMI4RaE2epq1840Q",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4284036,
      "longitude": -76.53808719999999,
      "addressLine1": "Cra 32 #7-45",
      "addressLine2": "La Alameda, Cali, Valle del Cauca",
      "id": "ChIJ5QIj8JmmMI4Rr6ZT6nnYus0",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-e6591fd0-8b8b-45f8-9c0c-12db17f46007"
    ],
    "aliases": [
      "Teatro El Mulato Cabaret"
    ]
  },
  {
    "key": "Flores y Lechugas",
    "venue": "Flores y Lechugas",
    "address": "Calle 18 #1N-39, El Piloto, Cali",
    "latitude": 3.4574478,
    "longitude": -76.5287591,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=3402249887850344446",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4574477999999997,
      "longitude": -76.5287591,
      "addressLine1": "Bar Flores y Lechugas",
      "addressLine2": "Cl. 18 Nte. #1N-39, El Piloto, Cali, Valle del Cauca",
      "id": "ChIJQzxSAM6nMI4R_q9uQj84Ny8",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-bcf46bc0-58c7-43c3-9953-fd32c27947cf"
    ]
  },
  {
    "key": "Rincón de Heberth",
    "venue": "El Rincón de Heberth",
    "address": "Carrera 24 #5-32, El Cedro, Cali",
    "latitude": 3.4372058,
    "longitude": -76.5383016,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=5525581981235468284",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4372057999999996,
      "longitude": -76.5383016,
      "addressLine1": "El Rincón De Heberth",
      "addressLine2": "Cra. 24 #5-32, 3 de Julio, Cali, Valle del Cauca",
      "id": "ChIJ0yDmk4WmMI4R_NfWQInPrkw",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-1c0879d7-b77c-4b36-b72b-66a0f393b216",
      "tc-10bb79f8-6383-45eb-8890-bc460668165a",
      "tc-6fada94f-be8f-4e71-84a4-ef467f52904e"
    ]
  },
  {
    "key": "MalaMaña",
    "venue": "MalaMaña",
    "address": "Carrera 4 #9-59, San Pedro, Cali",
    "latitude": 3.4515585,
    "longitude": -76.5340322,
    "checkedAt": "2026-12-02",
    "source": "https://www.waze.com/live-map/directions?to=place.ChIJm605r2WmMI4R2M6Z8TtnuEs",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4515585,
      "longitude": -76.5340322,
      "addressLine1": "MalaMaña Salsa Bar",
      "addressLine2": "Cra. 4 #9-59, San Pedro, Cali, Valle del Cauca",
      "id": "ChIJm605r2WmMI4R2M6Z8TtnuEs",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-478cbce3-9df8-4a7a-85e4-2f27a51666e4",
      "tc-68adabe7-b1be-4aca-92c0-19de2fb3b2f5",
      "tc-0c5b29fb-3b9c-4dbc-adbd-b59670a31603"
    ],
    "aliases": [
      "MalaMaña Salsa Bar"
    ]
  },
  {
    "key": "Espacio 10-60",
    "venue": "Espacio 10-60",
    "address": "Carrera 10 #10-60, Centro Histórico, Cali",
    "latitude": 3.4469734,
    "longitude": -76.5319747,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=15092739339190580094",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4469733999999996,
      "longitude": -76.53197469999999,
      "addressLine1": "Espacio 10-60",
      "addressLine2": "Cra. 10 #10-60, COMUNA 3, Cali, Valle del Cauca",
      "id": "ChIJl08I3GOmMI4RfrME2HYudNE",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-617b8386-67fb-4c1b-9e21-3942deed49bf"
    ]
  },
  {
    "key": "Donde Fabio",
    "venue": "Donde Fabio",
    "address": "Calle 20 #3-14, San Nicolás, Cali",
    "latitude": 3.4559936,
    "longitude": -76.5259617,
    "checkedAt": "2026-12-02",
    "source": "https://www.waze.com/live-map/directions?to=place.ChIJSxKP02mmMI4RVXtLx6LEUj4",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4560131999999997,
      "longitude": -76.5259683,
      "addressLine1": "Cl. 20 #3-14",
      "addressLine2": "San Nicolas, Cali, Valle del Cauca",
      "id": "ChIJW8dh1GmmMI4RHUomNRrjL5c",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-3fd78c23-0cf6-4f08-905f-df4d723cd502",
      "tc-a8bf2045-1917-4b6d-b963-c147d316c9a5",
      "tc-37580eb9-0f55-48a4-ac3b-9cf16e4f8d6c"
    ]
  },
  {
    "key": "La Caldera del Diablo",
    "venue": "La Caldera del Diablo",
    "address": "Calle 5 #14-35, San Juan Bosco, Cali",
    "latitude": 3.4432592,
    "longitude": -76.5364879,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=17607595557745525566",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4432099999999997,
      "longitude": -76.53646599999999,
      "addressLine1": "Cl. 5 # 14-35",
      "addressLine2": "COMUNA 3, Cali, Valle del Cauca",
      "id": "ChIJxaLDGoimMI4R8EbIQKGCTS4",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-c05cd4aa-ae11-4701-a948-dac9d492d091",
      "tc-b5acf6e5-5054-4f64-94a4-ba61195bfa31",
      "tc-bdf4bb21-5498-4c4c-b4ed-e1271fe8addd"
    ]
  },
  {
    "key": "El Mulato Cabaret",
    "venue": "El Mulato Cabaret",
    "address": "Cra. 32 #7-43, El Cedro, Cali",
    "latitude": 3.428413,
    "longitude": -76.538077,
    "checkedAt": "2026-12-02",
    "source": "https://www.waze.com/live-map/directions?to=place.ChIJP4LM75mmMI4RaE2epq1840Q",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4284036,
      "longitude": -76.53808719999999,
      "addressLine1": "Cra 32 #7-45",
      "addressLine2": "La Alameda, Cali, Valle del Cauca",
      "id": "ChIJ5QIj8JmmMI4Rr6ZT6nnYus0",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-1b89d9ce-a4d8-4291-88d2-8b374bf5256f",
      "tc-03a55e0b-e8e7-4a23-98f6-64d11834138a",
      "tc-ecfabb88-7a53-42ca-b73a-e413ce708600"
    ]
  },
  {
    "key": "Viejoteca",
    "venue": "Acuaparque de la Caña",
    "address": "Carrera 8 #39-01, El Troncal, Cali",
    "latitude": 3.4554204,
    "longitude": -76.5079572,
    "checkedAt": "2026-12-02",
    "source": "https://www.waze.com/live-map/directions?to=place.ChIJDdRrVNCnMI4RAKKdm1Hfu6E",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4554204,
      "longitude": -76.50795719999999,
      "addressLine1": "Viejoteca Del Acuaparque De La Caña",
      "addressLine2": "Cra. 8 #39-01, Cali, Valle del Cauca",
      "id": "ChIJDdRrVNCnMI4RAKKdm1Hfu6E",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-e525a1e4-63ef-4f8d-b995-2ec145259793",
      "tc-92d912a9-79bd-4686-b18c-47e481190007",
      "tc-1d4ce32d-92c2-44d0-9539-cba2c2d88cc8",
      "tc-dc5c3aa7-9198-4b18-9282-55ce37b9a06e",
      "tc-c97ece7f-181b-47e1-9d80-74b026612f98"
    ]
  },
  {
    "key": "Bulevar del Río",
    "venue": "Bulevar del Río and other locations",
    "address": "Bulevar del Río, Cali · exact event location to confirm",
    "latitude": 3.4526660999999996,
    "longitude": -76.5347844,
    "checkedAt": "2026-12-02",
    "source": "https://www.cali.gov.co/boletines/publicaciones/193104/cali-la-ciudad-de-los-grandes-eventos-se-prepara-para-vivir-un-segundo-semestre-historico/",
    "mapsVerified": false,
    "drop": {
      "latitude": 3.4526660999999996,
      "longitude": -76.5347844,
      "addressLine1": "Bulevar del Río Cali",
      "addressLine2": "Av. Colombia #9-10, San Pedro, Cali, Valle del Cauca",
      "id": "ChIJw0uqVQCnMI4Rb_UE-5ykBEw",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-fd8d5401-6f87-4710-8558-63392d095e79"
    ]
  },
  {
    "key": "Casa Sotavento",
    "venue": "Casa Sotavento",
    "address": "Carrera 22 #4-39, barrio Libertadores, Cali",
    "latitude": 3.4405704,
    "longitude": -76.5378029,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=1774614197308712375",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4405704,
      "longitude": -76.5378029,
      "addressLine1": "Cra. 22 # 4 - 39",
      "addressLine2": "COMUNA 3, Cali, Valle del Cauca",
      "id": "ChIJc8KmJYamMI4R8EXBfeC6gQg",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-aab414c3-5431-4846-84de-ae61c53fa942"
    ]
  },
  {
    "key": "Plazoleta Jairo Varela",
    "verifiedAddresses": [
      "Avenida 2 Norte #10 Norte-1 to 10 Norte-75, Granada, Cali"
    ],
    "venue": "Plazoleta Jairo Varela",
    "address": "Avenida 2 Norte #10N-1, Centenario, Cali · entre calles 10N y 12N, frente al CAM",
    "latitude": 3.4550312,
    "longitude": -76.534835,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=2085352087163870092",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4550311999999996,
      "longitude": -76.534835,
      "addressLine1": "Plazoleta Jairo Varela o de La Caleñidad",
      "addressLine2": "Av. 2 Nte. #10 Norte-1 a 10 Norte-75, Granada, Cali, Valle del Cauca",
      "id": "ChIJ9aEVoW-mMI4RjJsFs6yo8Bw",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-3a582373-9af3-4244-b7c8-609c4a5e88fd"
    ]
  },
  {
    "key": "El Mulato Cabaret",
    "venue": "Terraza de El Mulato Cabaret",
    "address": "Cra. 32 #7-43, El Cedro, Cali",
    "latitude": 3.428413,
    "longitude": -76.538077,
    "checkedAt": "2026-12-02",
    "source": "https://www.waze.com/live-map/directions?to=place.ChIJP4LM75mmMI4RaE2epq1840Q",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4284036,
      "longitude": -76.53808719999999,
      "addressLine1": "Cra 32 #7-45",
      "addressLine2": "La Alameda, Cali, Valle del Cauca",
      "id": "ChIJ5QIj8JmmMI4Rr6ZT6nnYus0",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-ad0c6cc2-8841-43c4-91e7-fac9a0261e42",
      "tc-b9400913-3936-4464-a58d-98d3999f3673"
    ]
  },
  {
    "key": "Acuaparque",
    "venue": "Acuaparque de la Caña",
    "address": "Carrera 8 #39-01, El Troncal, Cali",
    "latitude": 3.4557494,
    "longitude": -76.5066906,
    "checkedAt": "2026-12-02",
    "source": "https://www.waze.com/live-map/directions?to=place.ChIJ1wnv7k2mMI4RRh1qcUJ2_8w",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4557494,
      "longitude": -76.5066906,
      "addressLine1": "Acuaparque de la Caña",
      "addressLine2": "Cra. 8 #39-01, Cali, Valle del Cauca",
      "id": "ChIJ1wnv7k2mMI4RRh1qcUJ2_8w",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-0e9db75b-a0a9-4588-a378-b0dcb13ad1d9",
      "tc-f5d1fc1b-e4a5-4deb-b28c-f875eba50757",
      "tc-dd11f7ee-db71-4bd3-88c4-eb83edf5e574"
    ]
  },
  {
    "key": "El Mulato Cabaret",
    "venue": "El Mulato Cabaret",
    "address": "Carrera 32 #7-43, barrio El Cedro, Cali",
    "latitude": 3.428413,
    "longitude": -76.538077,
    "checkedAt": "2026-12-02",
    "source": "https://www.waze.com/live-map/directions?to=place.ChIJP4LM75mmMI4RaE2epq1840Q",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4284036,
      "longitude": -76.53808719999999,
      "addressLine1": "Cra 32 #7-45",
      "addressLine2": "La Alameda, Cali, Valle del Cauca",
      "id": "ChIJ5QIj8JmmMI4Rr6ZT6nnYus0",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-ae049b28-f51a-47ea-9303-5d345be23b96",
      "tc-b6a0b1d9-7536-4839-8831-dc999b93861c"
    ]
  },
  {
    "key": "Zaperoco",
    "venue": "Zaperoco Bar",
    "address": "Avenida 5 Norte #16-46, Granada, Cali",
    "latitude": 3.4590575,
    "longitude": -76.531327,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=8582859352578275156",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4590574999999997,
      "longitude": -76.53132699999999,
      "addressLine1": "Zaperoco Bar",
      "addressLine2": "Av. 5 Nte. #16-46, San Vicente, Cali, Valle del Cauca",
      "id": "ChIJRdq9B2ymMI4RVDeRcxtxHHc",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-d58675bb-e0bf-41f2-b611-b44c9e5499e5"
    ]
  },
  {
    "key": "Vibrando",
    "venue": "Sede Vibrando",
    "address": "Diagonal 23 #12-25, Colseguros, Cali",
    "latitude": 3.4311067,
    "longitude": -76.5292791,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=4096754127955418679",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4312049,
      "longitude": -76.5294909,
      "addressLine1": "Cl. 12 #2490",
      "addressLine2": "Junin, Cali, Valle del Cauca",
      "id": "ChIJ2dEXs5OmMI4RMsfBVcyPNHw",
      "provider": "google_places",
      "source": "MANUAL"
    },
    "ids": [
      "tc-bf1af755-1049-49ef-bc1c-c4e4425fb61f",
      "tc-333eb9ba-09e3-4f71-997e-d309b4b5ec84",
      "tc-78856f22-c066-453e-9ecd-e2e3e396c3ad",
      "tc-32ab4c6c-81e2-4b50-b746-52c7f1310d8a",
      "tc-bcd86a89-b962-42e8-a20b-8d4bc9682cb8"
    ]
  },
  {
    "key": "Salsa en Conexión",
    "venue": "Salsa en Conexión",
    "address": "Cra. 30 #9D-77, Champagnat, Cali",
    "latitude": 3.4291096,
    "longitude": -76.533116,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=5277285254541740080",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4291096,
      "longitude": -76.53311599999999,
      "addressLine1": "Salsa en Conexion Dance Studio",
      "addressLine2": "Cra. 30 #9D-77, La Alameda, Cali, Valle del Cauca",
      "id": "ChIJ0fbnVpWnMI4RMAhej_quPEk",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-f366b365-d611-4975-9ef1-f87c5a57ec26",
      "tc-636b24c9-f898-4058-b51d-ed48eaa6224f",
      "tc-ead9c6a3-1d62-4dea-a15d-9fb40d0c7a4e",
      "tc-2296e1a1-6fee-4f1c-ab2c-10f4b10c44b8",
      "tc-7cd2b393-ec95-4ef9-9bd0-130643fa2c59",
      "tc-97855e59-8f01-420f-b738-de3ccaa07d7e",
      "tc-0186936a-c5bf-446d-b711-4c15f1959946",
      "tc-60a8c52c-86aa-4f13-ae45-85118cc02ef2",
      "tc-1efc8c6f-b8fe-41c4-bb46-288703faa4f5",
      "tc-6f861bdd-0521-44b7-b9d7-48a7417b5aca",
      "tc-f583ef10-a1fe-47dc-b9c2-d91a1729b7b6",
      "tc-d2119d4e-b638-4b3a-b743-e724841df872",
      "tc-8ba03c7d-44ad-4e09-9f8d-74d60bfb9916",
      "tc-aba233dd-b7e8-4f84-a9cc-078866465b01",
      "tc-376d6b5c-c403-4611-8f22-7c9e2e31de7c",
      "tc-93c72dff-82b0-46c5-8a41-a53116274f0e",
      "tc-d9749c38-7c5a-47db-994e-b31235a2b09d",
      "tc-15ac3103-88ce-415d-b328-da22b4a11a2f",
      "tc-7fa0b472-e1fa-4d41-ac26-97849d0a97f8",
      "tc-d84e77bf-7498-46a9-be5f-1af04d2ecdb3"
    ]
  },
  {
    "key": "Salsódromo · llegada Calle 5 y Carrera 24",
    "venue": "Calle 5 · parade route",
    "address": "Calle 5, between Carrera 23 and Carrera 30, Cali",
    "latitude": 3.4377469,
    "longitude": -76.5387808,
    "checkedAt": "2026-12-02",
    "source": "https://www.feriadecali.com.co/programacion/?dia=25",
    "mapsVerified": false,
    "drop": {
      "latitude": 3.4377469,
      "longitude": -76.5387808,
      "addressLine1": "Calle 5  Carrera 24",
      "addressLine2": "Cl. 5  Cra. 24, Cali, Valle del Cauca",
      "id": "EjBDbC4gNSAmIENyYS4gMjQsIENhbGksIFZhbGxlIGRlbCBDYXVjYSwgQ29sb21iaWEiZiJkChQKEglvM7HBhaYwjhGqjXMsAZohSRIUChIJbzOxwYWmMI4Rqo1zLAGaIUkaFAoSCftwGbxhoTCOEXhDhqJIFQPeGhQKEgkppYS6j6YwjhEhcqcwrMQuNiIKDf2ODAIV4Bth0g",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-be680662-c87d-461a-92c0-0dc692ba1d89"
    ],
    "arrivalNote": "Previously verified Calle 5 / Carrera 24 street reference, within the route. Not a confirmed parade entrance or guaranteed vehicle access."
  },
  {
    "key": "Estadio Pascual Guerrero",
    "venue": "Estadio Pascual Guerrero",
    "address": "Carrera 36 #5B-32, San Fernando, Cali",
    "latitude": 3.4298633,
    "longitude": -76.5410336,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=5387794363412419007",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4298633,
      "longitude": -76.54103359999999,
      "addressLine1": "Estadio Olímpico Pascual Guerrero",
      "addressLine2": "San Fernando, Cali, Valle del Cauca",
      "id": "ChIJCboMxJumMI4Rv5EMgm1KxUo",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-02593b3a-7b66-4cc5-8af2-a3274c0b14a2",
      "tc-47e0ef33-5433-4d74-b5a1-854328c8b9a9"
    ]
  },
  {
    "key": "Centro de Eventos 128",
    "venue": "Centro de Eventos 128",
    "address": "Calle 18 #128-135, Pance (Cañasgordas sector), Cali",
    "latitude": 3.3299564,
    "longitude": -76.5322996,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=4168995925220246137",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.3300825,
      "longitude": -76.53229010000001,
      "addressLine1": "Cl. 18 #135",
      "addressLine2": "Barrio Pance, Cali, Valle del Cauca",
      "id": "ChIJyxMW8OOhMI4RsesUq2mgeh4",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-d895acc3-9d6c-4422-828b-d4f64bc05311",
      "tc-ec8ad170-9db9-4940-ba31-695e27fd7263",
      "tc-dad2a472-1ae0-4834-a3ac-821e123d2f39",
      "tc-cd74cc49-7153-498a-a06b-72d70476442f",
      "tc-e6234adc-8812-4714-84e2-db6a4f2a7d2e"
    ],
    "verifiedAddresses": [
      "Calle 18 #128-135, sector Cañasgordas, Cali"
    ]
  },
  {
    "key": "Monumento a la Solidaridad",
    "venue": "Monumento a la Solidaridad",
    "address": "Avenida 3 Norte con Calle 34, Prados del Norte",
    "latitude": 3.4713461,
    "longitude": -76.5214246,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=4635645439602195324",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4715632999999997,
      "longitude": -76.5210796,
      "addressLine1": "Av. 3 Nte. #22n50",
      "addressLine2": "Prados Norte, Cali, Valle del Cauca",
      "id": "ChIJZ48VlDymMI4R4p7bD1QwuVI",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-a375999a-a608-43eb-b18e-cf10c85b092e"
    ]
  },
  {
    "key": "Unidad Deportiva Jaime Aparicio",
    "venue": "Unidad Deportiva Jaime Aparicio",
    "address": "Calle 9 con Carrera 39, Sector Unidad Deportiva Jaime Aparicio, Cali",
    "latitude": 3.4230224,
    "longitude": -76.5371144,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=1645932448498388371",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4225993999999997,
      "longitude": -76.5380952,
      "addressLine1": "Unidad Deportiva Jaime Aparicio",
      "addressLine2": "Cra. 39 #91, Eucaristico, Cali, Valle del Cauca",
      "id": "ChIJIb9y1LymMI4RNEB5uuOtVhU",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-863890d5-122e-4dee-95b6-6b73822b4b86",
      "tc-b98de7c1-d86b-444b-9e7a-6d58df95fd9e",
      "tc-97a3f84e-fca9-42e3-b137-f39acd912c16",
      "tc-10f593df-861b-4808-89db-373846e0dc15",
      "tc-f78e8b3e-01a2-4b17-9cfe-c38b32f1baf2"
    ]
  },
  {
    "key": "Viejoteca",
    "venue": "Viejoteca del Acuaparque de la Caña",
    "address": "Carrera 8 #39-01, El Troncal, Cali",
    "latitude": 3.4554204,
    "longitude": -76.5079572,
    "checkedAt": "2026-12-02",
    "source": "https://www.waze.com/live-map/directions?to=place.ChIJDdRrVNCnMI4RAKKdm1Hfu6E",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4554204,
      "longitude": -76.50795719999999,
      "addressLine1": "Viejoteca Del Acuaparque De La Caña",
      "addressLine2": "Cra. 8 #39-01, Cali, Valle del Cauca",
      "id": "ChIJDdRrVNCnMI4RAKKdm1Hfu6E",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-0ada328d-b5fb-4289-884e-ac8bc053adb2"
    ]
  },
  {
    "key": "Diamante de Béisbol",
    "venue": "Diamante de Béisbol",
    "address": "Calle 9 con Carrera 39, Sector Unidad Deportiva Jaime Aparicio, Cali",
    "latitude": 3.4216563,
    "longitude": -76.5365747,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=15199350255752824682",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4216563,
      "longitude": -76.53657470000002,
      "addressLine1": "Diamante de Béisbol - Sede de los Living Conciertos",
      "addressLine2": "Diamante de Béisbol, Eucaristico, Cali, Valle del Cauca",
      "id": "ChIJmXuwzg-nMI4RasfjKofw7tI",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-5b2f093c-266f-4e68-ae53-e8688c40a68b",
      "tc-20e4a7ab-ccf5-42f4-a444-f59c9f034209",
      "tc-80a6ac6b-5f7c-41ce-9b83-d34f91a4a009"
    ]
  },
  {
    "key": "Carpa Delirio",
    "venue": "Carpa Delirio",
    "address": "Carrera 26 #12-328, Arroyohondo, Yumbo",
    "latitude": 3.5286168,
    "longitude": -76.5001606,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=17439369022204062213",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.5286168,
      "longitude": -76.5001606,
      "addressLine1": "Carpa Delirio",
      "addressLine2": "Cra. 26 # 12 - 328 Centro de, Eventos Valle del Pacífico, Arroyo Hondo, Cali, Yumbo, Valle del Cauca",
      "id": "ChIJnxw5CZqoMI4RBapsW7oVBfI",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-f33763c7-95da-43c1-8732-7dbf4fcb5a52",
      "tc-aba00d55-2dff-40f7-878e-3f324556c5d6",
      "tc-d1ce1644-84eb-4ec9-93d6-e9bfa96db766",
      "tc-f5f9c9da-c135-4c7e-895b-95dca389764c",
      "tc-cb48c821-f34d-4696-8c69-48a224c0d85e"
    ]
  },
  {
    "key": "La Licorera",
    "venue": "La Licorera",
    "address": "Carrera 1 #26-85, Santander, Comuna 4, Cali",
    "latitude": 3.4620987,
    "longitude": -76.5191226,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=7271738313380523179",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4620987,
      "longitude": -76.5191226,
      "addressLine1": "La Licorera, Centro de Danza y Coreografía",
      "addressLine2": "Cra. 1 #26–85, Ignacio Rengifo Fatima, Cali, Valle del Cauca",
      "id": "ChIJSe6iwPynMI4Rq-yk_Hdn6mQ",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-e8b47f75-f58f-44a3-9b4d-600f65e00d05"
    ]
  },
  {
    "key": "Liceo Departamental",
    "venue": "Liceo Departamental",
    "address": "Carrera 37A #8-38, Eucarístico, Cali",
    "latitude": 3.42301285,
    "longitude": -76.53890482,
    "checkedAt": "2026-12-02",
    "source": "https://www.waze.com/live-map/directions?to=place.w.185794594.1857683798.3055155",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4231237,
      "longitude": -76.539053,
      "addressLine1": "Cra. 38 #8-11",
      "addressLine2": "Eucaristico, Cali, Valle del Cauca",
      "id": "ChIJkcMFlKKmMI4RKbtMZO2vMqo",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-510d1ea1-298d-435b-84f6-f165a47e8964",
      "tc-8c133b26-f45a-4156-9e6f-bb14e042f3d1"
    ]
  },
  {
    "key": "Estadio Pascual Guerrero",
    "venue": "Estadio Olímpico Pascual Guerrero",
    "address": "Carrera 36 #5B-32, San Fernando, Cali",
    "latitude": 3.4298633,
    "longitude": -76.5410336,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=5387794363412419007",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4298633,
      "longitude": -76.54103359999999,
      "addressLine1": "Estadio Olímpico Pascual Guerrero",
      "addressLine2": "San Fernando, Cali, Valle del Cauca",
      "id": "ChIJCboMxJumMI4Rv5EMgm1KxUo",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-748de3f6-79ca-4229-b5e6-4d22e4b22007"
    ]
  },
  {
    "key": "Cali Viejo · llegada Carrera 8 y Calle 34",
    "venue": "Cra. 8 from Calle 34 to Calle 25 with Cra. 11B",
    "address": "Cra. 8 from Calle 34 to Calle 25 with Cra. 11B · access to confirm",
    "latitude": 3.4541008,
    "longitude": -76.5119234,
    "checkedAt": "2026-12-02",
    "source": "https://www.feriadecali.com.co/programacion/?dia=28",
    "mapsVerified": false,
    "drop": {
      "latitude": 3.4541008,
      "longitude": -76.5119234,
      "addressLine1": "Carrera 8  Calle 34",
      "addressLine2": "Cra. 8  Cl. 34, Comuna 8, Cali, Valle del Cauca",
      "id": "EjpDcmEuIDggJiBDbC4gMzQsIENvbXVuYSA4LCBDYWxpLCBWYWxsZSBkZWwgQ2F1Y2EsIENvbG9tYmlhImYiZAoUChIJR0GqyE-mMI4RThd0HNPqKLcSFAoSCUdBqshPpjCOEU4XdBzT6ii3GhQKEgmTf2JVTaYwjhFZP3nFcTrX2BoUChIJdSz4zFamMI4RG0Im-rnn_WwiCg3QDQ8CFf40ZdI",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-11d78590-5ee7-4613-8c44-518a8f132e5e"
    ]
  },
  {
    "key": "El Manicero",
    "venue": "El Manicero",
    "address": "Calle 5 #39-71, Tequendama, Cali",
    "latitude": 3.4237267,
    "longitude": -76.5466751,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=11166809003405125559",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4237267,
      "longitude": -76.5466751,
      "addressLine1": "Cl. 5 #39 - 71",
      "addressLine2": "Cali, Valle del Cauca",
      "id": "ChIJz0d_JaCmMI4RLKHlKpKtNXI",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-da2086f6-ae1b-41cd-b986-20ca4a5b8dfa",
      "tc-e3bd5cd3-871e-4851-93c4-88718312cd53",
      "tc-d3c66c34-2008-49d3-8a37-0e3a5d8c7112",
      "tc-ceedf390-7ef9-4415-be51-fa51f242898a",
      "tc-1aa67f3a-9efa-450a-87bb-cf3e47ca0a05",
      "tc-f11777a6-870a-4d35-be3b-fcab4176c90f",
      "tc-a6ae0a1d-58f5-4c79-aa87-95fedcce5d98",
      "tc-9cecf2b3-f6fc-4917-b42a-e50e0070afb5",
      "tc-c64f1fad-71af-451e-84a1-128d74c4750a",
      "tc-92fb4050-ad7d-44de-8eab-11218f122102",
      "tc-da62a8c1-d0a4-4e28-b1a2-a64704253c9c",
      "tc-a7e1fa14-4251-40e7-b9c4-d3b3d1dd15fe",
      "tc-ecf33394-0d49-43d5-b1e6-0ede81acf3ce"
    ]
  },
  {
    "key": "Salsa Pura",
    "venue": "Salsa Pura",
    "address": "Calle 4 #6-61, San Antonio, Cali",
    "latitude": 3.4473622,
    "longitude": -76.5377899,
    "checkedAt": "2026-12-02",
    "source": "https://www.waze.com/live-map/directions?to=place.ChIJt1xPyHymMI4R0zD59Ag0--g",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4473621999999997,
      "longitude": -76.53778989999999,
      "addressLine1": "SalsaPura - Dance without borders",
      "addressLine2": "Cl. 4 #6-61, COMUNA 3, Cali, Valle del Cauca",
      "id": "ChIJT0YmyHymMI4RH-XKufAAGOg",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-14301664-c0a2-417f-b13b-64a3c0eb3937",
      "tc-248d1b8e-a5b3-4f7f-b30e-5f4927b10865",
      "tc-936e5e31-879e-4e1d-ac8f-a9bc6062be9a"
    ]
  },
  {
    "key": "Visaje Caleño",
    "venue": "Visaje Caleño",
    "address": "Calle 5 #30-27, 3 de Julio, Cali",
    "latitude": 3.4329694,
    "longitude": -76.5422167,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=3342791157466243650",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4329693999999997,
      "longitude": -76.5422167,
      "addressLine1": "Cl. 5 # 30 - 27",
      "addressLine2": "3 de Julio, Cali, Valle del Cauca",
      "id": "ChIJYSRrQ5umMI4RQqIXy9j6Yy4",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-839f945d-1a6d-4e58-bac1-f82689b17b2a",
      "tc-1960dbad-1d5a-47e0-9d44-8614c5b5760e",
      "tc-5bbc7be8-eaaf-42b7-8507-09ac9c98cbbe",
      "tc-a5eafc60-b7cd-4101-97d1-c38830ce5432",
      "tc-a90c6587-44b7-468b-b511-4bee90fda40c",
      "tc-56b64858-f2dd-4aa2-9765-f0ecd42ed043"
    ]
  },
  {
    "key": "Vibrando",
    "venue": "Vibrando / Stilo y Sabor",
    "address": "Diagonal 23 #12-25, Colseguros, Cali",
    "latitude": 3.4311067,
    "longitude": -76.5292791,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=4096754127955418679",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4312049,
      "longitude": -76.5294909,
      "addressLine1": "Cl. 12 #2490",
      "addressLine2": "Junin, Cali, Valle del Cauca",
      "id": "ChIJ2dEXs5OmMI4RMsfBVcyPNHw",
      "provider": "google_places",
      "source": "MANUAL"
    },
    "ids": [
      "tc-e1a50e21-0d83-4e4a-ae90-7208c796220a",
      "tc-3f7cc497-4266-40a1-b6d6-cedd0edc1f97",
      "tc-e1a7bcd7-236e-4bad-b8d3-a0a9f2689b6f",
      "tc-5c284b3f-0abb-4b1d-b6ef-88c56922e791",
      "tc-954edd66-eb2f-49ea-a21f-aa684e88ff54",
      "tc-fb268bd3-bdea-499f-8bf1-ef74f13b1e46",
      "tc-cfab1edc-a9bf-4668-94cf-a7b958cfb06f",
      "tc-59eb92dc-7c22-45d2-a4e1-f434470d18b3",
      "tc-67058ae9-5c2a-4400-bf87-6f32bac442bd"
    ]
  },
  {
    "key": "SaBaKi",
    "venue": "La escuela de Baile",
    "address": "SaBaki Calle 5 #12-40, San Cayetano, Cali",
    "latitude": 3.4451545,
    "longitude": -76.5367411,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=2367905163866534310",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4451544999999997,
      "longitude": -76.5367411,
      "addressLine1": "Cl. 5 #12-40",
      "addressLine2": "COMUNA 3, Cali, Valle del Cauca",
      "id": "ChIJI5scyWKmMI4Rj6S4ucrXPCc",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-3e8988e7-931c-46e1-81b6-aa9818415a1a",
      "tc-1e363bb3-cc70-444d-ada3-e56283da07f8"
    ]
  },
  {
    "key": "SaBaKi",
    "venue": "Salsa Pura",
    "address": "SaBaKi, Calle 5 #12-40, San Cayetano, Cali",
    "latitude": 3.4451545,
    "longitude": -76.5367411,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=2367905163866534310",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4451544999999997,
      "longitude": -76.5367411,
      "addressLine1": "Cl. 5 #12-40",
      "addressLine2": "COMUNA 3, Cali, Valle del Cauca",
      "id": "ChIJI5scyWKmMI4Rj6S4ucrXPCc",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-c96f57d2-d7af-40b2-a55a-c64c35e7b017",
      "tc-ca04831c-1c30-4e74-919e-3483ffa3f9c4"
    ]
  },
  {
    "key": "Curador Club Social",
    "venue": "Curador Club Social",
    "address": "Calle 12 #1-18, San Pedro, Cali",
    "latitude": 3.4533283999999997,
    "longitude": -76.53250659999999,
    "checkedAt": "2026-12-03",
    "mapsVerified": true,
    "source": "https://www.google.com/maps?cid=9951048017891736930",
    "drop": {
      "addressLine1": "Curador Club Social",
      "addressLine2": "Cl. 12 #1-18, San Pedro, Cali, Valle del Cauca",
      "id": "ChIJoRxKTwCnMI4RYr1KCXM5GYo",
      "source": "SEARCH",
      "latitude": 3.4533283999999997,
      "longitude": -76.53250659999999,
      "provider": "google_places"
    },
    "ids": [
      "tc-af5663ac-cb73-477c-a738-2f5caf188fa2"
    ]
  },
  {
    "key": "Tierradentro Café & Co. · Las Lomas",
    "venue": "Tierradentro Café & Co. · Las Lomas",
    "address": "Kilómetro 3.5 vía Cristo Rey, sector Las Lomas, Cali",
    "latitude": 3.4299982,
    "longitude": -76.56264929999999,
    "checkedAt": "2026-12-03",
    "mapsVerified": true,
    "source": "https://www.google.com/maps?cid=6479806448006463078",
    "drop": {
      "addressLine1": "Tierradentro Café  Co Las Lomas",
      "addressLine2": "kilometro 3.5, Via a Cristo Rey, Los Cristales Tejares, Cali, Valle del Cauca",
      "id": "ChIJmf84bTukMI4RZv61CqLl7Fk",
      "source": "SEARCH",
      "latitude": 3.4299982,
      "longitude": -76.56264929999999,
      "provider": "google_places"
    },
    "ids": [
      "tc-77d31b79-96b4-45b3-8b64-cab1662b3de2"
    ]
  },
  {
    "key": "Teatro Jorge Isaacs",
    "venue": "Teatro Jorge Isaacs",
    "address": "Carrera 3 #12-28, San Pedro, Cali",
    "latitude": 3.453214,
    "longitude": -76.53233279999999,
    "checkedAt": "2026-12-03",
    "mapsVerified": true,
    "source": "https://www.google.com/maps?cid=12580725883217703750",
    "drop": {
      "addressLine1": "Teatro Jorge Isaacs",
      "addressLine2": "Cra. 3 #12-28, San Pedro, Cali, Valle del Cauca",
      "id": "ChIJNV7X9mWmMI4RRvPABYm3l64",
      "source": "SEARCH",
      "latitude": 3.453214,
      "longitude": -76.53233279999999,
      "provider": "google_places"
    },
    "ids": [
      "tc-0cde6d9f-a647-444a-b87d-61bf419e0e2a"
    ]
  },
  {
    "key": "Arena USC",
    "venue": "Arena USC",
    "address": "Calle 5 #62-100, Campus Pampalinda",
    "latitude": 3.401646,
    "longitude": -76.5470474,
    "checkedAt": "2026-12-03",
    "mapsVerified": true,
    "source": "https://www.google.com/maps/search/?api=1&query=Arena%20USC%20Carlos%20Andr%C3%A9s%20P%C3%A9rez%20Galindo%2C%20Calle%205%20%2362-100%2C%20Campus%20Pampalinda%2C%20Cali%2C%20Colombia",
    "drop": {
      "addressLine1": "Arena USC",
      "addressLine2": "Cl. 5 #62-100, Cuarto de Legua, Cali, Valle del Cauca",
      "id": "ChIJJVGfNGGhMI4RwYo5QZvrtBQ",
      "source": "SEARCH",
      "latitude": 3.401646,
      "longitude": -76.5470474,
      "provider": "google_places"
    },
    "ids": [
      "tc-d99297b6-d561-46b1-a422-78451e3caeaa"
    ]
  },
  {
    "key": "Arena USC",
    "venue": "Arena USC",
    "address": "Calle 5 #62-100, Campus Pampalinda",
    "latitude": 3.401646,
    "longitude": -76.5470474,
    "checkedAt": "2026-12-03",
    "mapsVerified": true,
    "source": "https://www.google.com/maps/search/?api=1&query=Arena%20USC%20Carlos%20Andr%C3%A9s%20P%C3%A9rez%20Galindo%2C%20Calle%205%20%2362-100%2C%20Campus%20Pampalinda%2C%20Cali%2C%20Colombia",
    "drop": {
      "addressLine1": "Arena USC",
      "addressLine2": "Cl. 5 #62-100, Cuarto de Legua, Cali, Valle del Cauca",
      "id": "ChIJJVGfNGGhMI4RwYo5QZvrtBQ",
      "source": "SEARCH",
      "latitude": 3.401646,
      "longitude": -76.5470474,
      "provider": "google_places"
    },
    "ids": [
      "tc-339ae90c-fa2f-49b0-ad14-e7e0def78814"
    ]
  },
  {
    "key": "Arena USC",
    "venue": "Arena USC",
    "address": "Calle 5 #62-100, Campus Pampalinda",
    "latitude": 3.401646,
    "longitude": -76.5470474,
    "checkedAt": "2026-12-03",
    "mapsVerified": true,
    "source": "https://www.google.com/maps/search/?api=1&query=Arena%20USC%20Carlos%20Andr%C3%A9s%20P%C3%A9rez%20Galindo%2C%20Calle%205%20%2362-100%2C%20Campus%20Pampalinda%2C%20Cali%2C%20Colombia",
    "drop": {
      "addressLine1": "Arena USC",
      "addressLine2": "Cl. 5 #62-100, Cuarto de Legua, Cali, Valle del Cauca",
      "id": "ChIJJVGfNGGhMI4RwYo5QZvrtBQ",
      "source": "SEARCH",
      "latitude": 3.401646,
      "longitude": -76.5470474,
      "provider": "google_places"
    },
    "ids": [
      "tc-28d816a4-22f0-4457-ba74-ae0400e1a367"
    ]
  },
  {
    "key": "Arena USC",
    "venue": "Arena USC",
    "address": "Calle 5 #62-100, Campus Pampalinda",
    "latitude": 3.401646,
    "longitude": -76.5470474,
    "checkedAt": "2026-12-03",
    "mapsVerified": true,
    "source": "https://www.google.com/maps/search/?api=1&query=Arena%20USC%20Carlos%20Andr%C3%A9s%20P%C3%A9rez%20Galindo%2C%20Calle%205%20%2362-100%2C%20Campus%20Pampalinda%2C%20Cali%2C%20Colombia",
    "drop": {
      "addressLine1": "Arena USC",
      "addressLine2": "Cl. 5 #62-100, Cuarto de Legua, Cali, Valle del Cauca",
      "id": "ChIJJVGfNGGhMI4RwYo5QZvrtBQ",
      "source": "SEARCH",
      "latitude": 3.401646,
      "longitude": -76.5470474,
      "provider": "google_places"
    },
    "ids": [
      "tc-f75c50ce-fada-4417-8c97-a10cd7a6cf99"
    ]
  },
  {
    "key": "Chorrito Antillano",
    "venue": "Chorrito Antillano",
    "address": "Calle 23 #9-1, Barrio Obrero, Cali",
    "latitude": 3.4506774,
    "longitude": -76.5202661,
    "checkedAt": "2026-12-04",
    "mapsVerified": true,
    "source": "https://www.google.com/maps?cid=10666666783081091740",
    "drop": {
      "addressLine1": "El chorrito Antillano",
      "addressLine2": "Cra. 9 #2302, Cali, Valle del Cauca",
      "id": "ChIJqa6Z9xanMI4RnNIBv-ycB5Q",
      "source": "SEARCH",
      "latitude": 3.4506774,
      "longitude": -76.5202661,
      "provider": "google_places"
    },
    "ids": [
      "tc-e808026e-976c-4df0-afde-3f8a26192911"
    ]
  },
  {
    "key": "Estadio Pedro Grajales · Canchas Panamericanas",
    "venue": "Estadio Pedro Grajales · Canchas Panamericanas",
    "address": "Calle 9 #37A-01, Eucarístico, Cali",
    "latitude": 3.4249003,
    "longitude": -76.5363484,
    "checkedAt": "2026-12-04",
    "mapsVerified": true,
    "source": "https://www.google.com/maps?cid=10639977096626779632",
    "drop": {
      "addressLine1": "Estadio de Atletismo Pedro Grajales",
      "addressLine2": "Eucaristico, Cali, Valle del Cauca",
      "id": "ChIJt8Rz9JemMI4R8DW73svKqJM",
      "source": "SEARCH",
      "latitude": 3.4249003,
      "longitude": -76.5363484,
      "provider": "google_places"
    },
    "ids": [
      "tc-99b189a3-a95c-4537-879c-9354cb1c5b83"
    ]
  },
  {
    "key": "Cimarrón Salsa Bar",
    "venue": "Cimarrón Salsa Bar",
    "address": "Calle 4 #1-113, El Peñón, Cali",
    "latitude": 3.4495199,
    "longitude": -76.5383052,
    "checkedAt": "2026-12-04",
    "mapsVerified": true,
    "source": "https://www.google.com/maps?cid=11017749629769870469",
    "drop": {
      "addressLine1": "Cimarrón Salsa Bar",
      "addressLine2": "Cl. 4 #1-113, Normandia Sebastian de Belalcazar, Cali, Valle del Cauca",
      "id": "ChIJyTmKQ3umMI4Rheyf6uno5pg",
      "source": "SEARCH",
      "latitude": 3.4495199,
      "longitude": -76.5383052,
      "provider": "google_places"
    },
    "ids": [
      "tc-3cdeb7ae-f589-4434-9390-dae15ebf60d3"
    ]
  },
  {
    "key": "Barrio Obrero · Calle22A11D06",
    "venue": "Barrio Obrero",
    "address": "Calle 22A #11D-06, Barrio Obrero, Cali",
    "latitude": 3.4470639999999997,
    "longitude": -76.520635,
    "checkedAt": "2026-12-05",
    "mapsVerified": true,
    "source": "Uber address search exact selection, 5 December 2026",
    "drop": {
      "addressLine1": "Cl. 22a #11d-06",
      "addressLine2": "Cali, Valle del Cauca",
      "id": "ChIJyTh4yF6mMI4R3QOmX3ZpW-g",
      "source": "SEARCH",
      "latitude": 3.4470639999999997,
      "longitude": -76.520635,
      "provider": "google_places"
    },
    "ids": [
      "tc-908ec977-e4c1-4606-85ca-d4d755dbc2eb"
    ]
  },
  {
    "venue": "La Esquina Caliente Salsoteca",
    "source": "https://maps.app.goo.gl/LwdeJ4gD1RMvDGmn8",
    "drop": {
      "addressLine1": "La Esquina Caliente Salsoteca",
      "addressLine2": "Cra. 10 #21-09, Cali, Valle del Cauca",
      "id": "ChIJ52UWk2WnMI4R6OTHOmhyADY",
      "source": "SEARCH",
      "latitude": 3.4494887999999997,
      "longitude": -76.5226182,
      "provider": "google_places"
    },
    "key": "DEC09-1",
    "address": "Carrera 10 #21-09, Barrio Obrero, Cali",
    "checkedAt": "2026-12-09",
    "mapsVerified": true
  },
  {
    "venue": "Museo de la Salsa",
    "source": "https://www.google.com/maps/search/?api=1&query=Museo%20de%20la%20Salsa%20Cali",
    "drop": {
      "addressLine1": "Museo De La Salsa - Barrio Obrero",
      "addressLine2": "Cra. 11b #24 - 44, Cali, Valle del Cauca",
      "id": "ChIJUVBc4FumMI4R25C88ZjLDtc",
      "source": "SEARCH",
      "latitude": 3.4484491000000004,
      "longitude": -76.5185782,
      "provider": "google_places"
    },
    "key": "DEC09-2",
    "address": "Carrera 11B #24-44, Barrio Obrero, Cali",
    "checkedAt": "2026-12-09",
    "mapsVerified": true
  },
  {
    "venue": "La Pérgola",
    "source": "https://www.google.com/maps/search/?api=1&query=La%20P%C3%A9rgola%20Clandestina%20Cali",
    "drop": {
      "addressLine1": "La Pérgola Clandestina",
      "addressLine2": "Cra. 1 #13 - 42, San Pedro, Cali, Valle del Cauca",
      "id": "ChIJVb_AL2SmMI4R4xACr99LGZE",
      "source": "SEARCH",
      "latitude": 3.4547174999999997,
      "longitude": -76.5313735,
      "provider": "google_places"
    },
    "key": "DEC09-3",
    "address": "Carrera 1 #13-42, San Pedro, Cali",
    "checkedAt": "2026-12-09",
    "mapsVerified": true
  },
  {
    "venue": "Verde Arena",
    "source": "https://maps.app.goo.gl/9P8rDtPjNd76jNyY7",
    "drop": {
      "addressLine1": "VERDE ARENA CENTRO DE CONVENCIONES",
      "addressLine2": "Cra. 125 #23A – 58, Barrio Pance, Cali, Valle del Cauca",
      "id": "ChIJk988iMKhMI4RZNInpWyy2dw",
      "source": "SEARCH",
      "latitude": 3.338666,
      "longitude": -76.5252814,
      "provider": "google_places"
    },
    "key": "DEC09-4",
    "address": "Cra. 125 #23A – 58, Barrio Pance, Cali, Valle del Cauca",
    "checkedAt": "2026-12-09",
    "mapsVerified": true
  },
  {
    "venue": "Parque de la Retreta",
    "source": "https://maps.app.goo.gl/XQAmYAwHPpzXbHAj6",
    "arrivalNote": "Arrival at Parque Paseo Bolivar, the park containing La Retreta; not an event entrance confirmation.",
    "drop": {
      "addressLine1": "Parque Paseo Bolivar",
      "addressLine2": "San Pedro, Cali, Valle del Cauca",
      "id": "EkBQYXJxdWUgUGFzZW8gQm9saXZhciwgU2FuIFBlZHJvLCBDYWxpLCBWYWxsZSBkZWwgQ2F1Y2EsIENvbG9tYmlhIi4qLAoUChIJE8WObG-mMI4ROhdX6te4Fz4SFAoSCZWuqYVlpjCOEdhLab8PuQiE",
      "source": "SEARCH",
      "latitude": 3.454546,
      "longitude": -76.533759,
      "provider": "google_places"
    },
    "key": "DEC09-5",
    "address": "Parque de la Retreta\nParque Paseo Bolivar, San Pedro, Cali, Valle del Cauca",
    "checkedAt": "2026-12-09",
    "mapsVerified": true
  },
  {
    "venue": "Teatro Calima",
    "source": "https://maps.app.goo.gl/ajrngW2Z2f2T5onk6",
    "drop": {
      "addressLine1": "Teatro Calima",
      "addressLine2": "Cl. 12 Nte. #4-20, Granada, Cali, Valle del Cauca",
      "id": "ChIJFx8C_W6mMI4RyXLsvYQk2L8",
      "source": "SEARCH",
      "latitude": 3.4562521,
      "longitude": -76.5336518,
      "provider": "google_places"
    },
    "key": "DEC09-6",
    "address": "Calle 12 Norte #4-20, Granada, Cali",
    "checkedAt": "2026-12-09",
    "mapsVerified": true
  },
  {
    "venue": "La Comadre Club",
    "source": "https://maps.app.goo.gl/8uSYAdzESgiJztLP9",
    "drop": {
      "addressLine1": "Viejoteca Comadre",
      "addressLine2": "Cl. 35 #8 - 25, Comuna 8, Cali, Valle del Cauca",
      "id": "ChIJLQjmF06mMI4Rg7lIEdUz5kI",
      "source": "SEARCH",
      "latitude": 3.4537861000000003,
      "longitude": -76.5101415,
      "provider": "google_places"
    },
    "key": "DEC09-7",
    "address": "Cl. 35 #8 - 25, Comuna 8, Cali, Valle del Cauca",
    "checkedAt": "2026-12-09",
    "mapsVerified": true
  },
  {
    "venue": "Hotel Intercontinental Cali",
    "mapsAddress": "Av. Colombia #2-72, Cali, Valle del Cauca",
    "source": "https://www.google.com/maps/search/?api=1&query=Hotel%20Intercontinental%20Cali",
    "drop": {
      "addressLine1": "Hotel Intercontinental Cali",
      "addressLine2": "Av. Colombia #2-72, Normandia Sebastian de Belalcazar, Cali, Valle del Cauca",
      "id": "ChIJZxAIMGWmMI4R2MhaO9g-jJQ",
      "source": "SEARCH",
      "latitude": 3.4500876,
      "longitude": -76.539202,
      "provider": "google_places"
    },
    "key": "DEC09-8",
    "address": "Av. Colombia #2-72, Cali, Valle del Cauca",
    "checkedAt": "2026-12-09",
    "mapsVerified": true
  },
  {
    "key": "Corito Salsero",
    "venue": "Corito Salsero",
    "address": "Calle 9 #4-39, piso 4, San Pedro, Cali",
    "source": "https://www.teleantioquia.co/colaboraciones/de-dia-se-disfruta-y-de-noche-se-baila-los-lugares-de-cali-que-deberia-incluir-en-su-proximo-viaje-con-la-ruta-del-guaro-por-colombia-631678",
    "checkedAt": "2026-12-11",
    "mapsVerified": true,
    "drop": {
      "addressLine1": "Corito Salsero",
      "addressLine2": "Cl. 9 #4-39 Piso 4, San Pedro, Cali, Valle del Cauca",
      "id": "ChIJ5XdriBinMI4RusogCCsbnjI",
      "source": "SEARCH",
      "latitude": 3.4508142,
      "longitude": -76.53425880000002,
      "provider": "google_places"
    },
    "ids": [
      "tc-8053ba23-738e-490a-af9a-29283b97c159",
      "tc-0c911d95-07a1-4292-a0dd-c2d0e3fd8a46",
      "tc-3c23f9af-1a7e-41f3-a622-b2407818ad94",
      "tc-2bf31f35-4f5d-44e8-bbe9-d34659fceee3",
      "tc-a260531c-9530-454d-bce3-043c6f21b626",
      "tc-cd2dc53d-ab00-4496-97d7-34de0bb455df"
    ]
  },
  {
    "key": "TibiriTabara · Menga",
    "venue": "TibiriTabara",
    "address": "Carrera 40 #11-81, Menga, Yumbo",
    "source": "https://www.instagram.com/tibiritabaraclub/",
    "checkedAt": "2026-12-11",
    "mapsVerified": true,
    "drop": {
      "addressLine1": "Tibiri Tabara Cali",
      "addressLine2": "Cra. 40 #11-81, Acopi, Yumbo, Valle del Cauca",
      "id": "ChIJO_0hp7epMI4RfDGnX8niwzA",
      "source": "SEARCH",
      "latitude": 3.4939386,
      "longitude": -76.5193634,
      "provider": "google_places"
    },
    "ids": [
      "tc-0ab24f5e-615c-413e-a1b2-17b130cd432f",
      "tc-66cedcab-fc85-43b6-a5bb-13650b68f5f5",
      "tc-71cc08e3-b4ee-4a1e-88f9-569baf23b112",
      "tc-5e6a49d8-89ba-4d41-b759-1cc10183200a",
      "tc-612085d3-58d3-49f0-b7d3-dfd2cfea5992"
    ]
  },
  {
    "key": "Punto Baré Salsa Club",
    "venue": "Punto Baré Salsa Club",
    "address": "Calle 5 #13-15, Cali",
    "source": "https://www.vivecali.com/lugar/punto-bare-salsa-club-cali/",
    "drop": {
      "addressLine1": "Punto Baré",
      "addressLine2": "Cl. 5 #13-15, COMUNA 3, Cali, Valle del Cauca",
      "id": "ChIJy1Y1sGKmMI4Ryyi5ARoHpTc",
      "source": "SEARCH",
      "latitude": 3.4443433,
      "longitude": -76.5364701,
      "provider": "google_places"
    },
    "checkedAt": "2026-12-11",
    "mapsVerified": true,
    "ids": [
      "tc-f82aa43a-88ed-403b-b8ac-7941705c6969"
    ]
  },
  {
    "key": "Lulito · 8N-55",
    "venue": "Lulito",
    "address": "Calle 15 Norte #8N-55, Granada, Cali",
    "source": "https://www.vivecali.com/event/fiesta-navidena-a-lo-caleno-en-lulito-granada/",
    "drop": {
      "addressLine1": "Cl. 15 Nte. #8 Norte-55",
      "addressLine2": "Santa Monica Residential, Cali, Valle del Cauca",
      "id": "ElJDbC4gMTUgTnRlLiAjOCBOb3J0ZS01NSwgU2FudGEgTW9uaWNhIFJlc2lkZW50aWFsLCBDYWxpLCBWYWxsZSBkZWwgQ2F1Y2EsIENvbG9tYmlhIjASLgoUChIJz1H8MWymMI4RKgRCcmDEf5QQNyoUChIJx0UPIWymMI4R_tIfAbVrpY8",
      "source": "SEARCH",
      "latitude": 3.4590036,
      "longitude": -76.53397830000002,
      "provider": "google_places"
    },
    "checkedAt": "2026-12-11",
    "mapsVerified": true,
    "ids": [
      "tc-155f8ec2-fb04-4548-9b41-6823a52d689c",
      "tc-f9e09a4d-8814-47ad-a635-5c49b3495210",
      "tc-db55b81f-b16f-4bbc-b859-7a6f682933b9"
    ]
  },
  {
    "key": "La Linterna Cali",
    "venue": "La Linterna",
    "aliases": [
      "La Kaseta · La Linterna"
    ],
    "address": "Carrera 5 #2-70, San Antonio, Cali",
    "source": "https://lalinternacali.com/contacto/",
    "drop": {
      "addressLine1": "La Linterna Cali",
      "addressLine2": "Carrera 5 #2-70 San Antonio - Cali Calle 12 # 2 - 71 La Candelaria - Bogotá, COMUNA 3, Cali, Valle del Cauca",
      "id": "ChIJn6HMkXymMI4R6PB_CgOZSpU",
      "source": "SEARCH",
      "latitude": 3.4478182000000004,
      "longitude": -76.5393624,
      "provider": "google_places"
    },
    "checkedAt": "2026-12-11",
    "mapsVerified": true,
    "ids": [
      "tc-a6781eeb-cda1-466f-bdc7-4f07b11d5b18"
    ]
  },
  {
    "key": "Viche Positivo La Alameda",
    "venue": "Viche Positivo · La Vichería",
    "address": "Carrera 25 #7-57, La Alameda, Cali",
    "source": "https://vichepositivo.com/gastrobar.html",
    "drop": {
      "addressLine1": "Viche Positivo",
      "addressLine2": "Cra. 25 #7-57, La Alameda, Cali, Valle del Cauca",
      "id": "ChIJBfL4cU6nMI4R4s3OKtxfMqA",
      "source": "SEARCH",
      "latitude": 3.4351875,
      "longitude": -76.5367564,
      "provider": "google_places"
    },
    "checkedAt": "2026-12-11",
    "mapsVerified": true,
    "ids": [
      "tc-ff8dc625-9626-4f56-9979-5b6850b2ee61"
    ]
  },
  {
    "key": "Vibrando · Terraza",
    "venue": "Terraza Pal’ Bailador (Sede Vibrando)",
    "address": "Diagonal 23 #12-25, Colseguros, Cali",
    "source": "https://stiloysabor.com/la-escuela/",
    "drop": {
      "latitude": 3.4312049,
      "longitude": -76.5294909,
      "addressLine1": "Cl. 12 #2490",
      "addressLine2": "Junin, Cali, Valle del Cauca",
      "id": "ChIJ2dEXs5OmMI4RMsfBVcyPNHw",
      "provider": "google_places",
      "source": "MANUAL"
    },
    "mapsPlaceId": "ChIJ2dEXs5OmMI4RMsfBVcyPNHw",
    "checkedAt": "2026-12-11",
    "mapsVerified": true,
    "ids": [
      "tc-bf1af755-1049-49ef-bc1c-c4e4425fb61f"
    ]
  },
  {
    "key": "Cali Vynil Records",
    "venue": "Cali Vynil Records · Terrace",
    "address": "Calle 22A #11B-21, Barrio Obrero, Cali (terrace)",
    "source": "https://www.instagram.com/p/Dg3bCyQBsVo/",
    "checkedAt": "2026-12-13",
    "mapsVerified": true,
    "drop": {
      "addressLine1": "Cali Vynil Records",
      "addressLine2": "Cl. 22a #11B - 21, Cali, Valle del Cauca",
      "id": "ChIJr8hVJSanMI4R8giRjoiHACs",
      "source": "SEARCH",
      "latitude": 3.4478743,
      "longitude": -76.5206582,
      "provider": "google_places"
    }
  },
  {
    "key": "Living Club Menga",
    "venue": "Living Club",
    "address": "Carrera 40 #11-81, Menga, Yumbo",
    "source": "https://www.vivecali.com/lugar/living-club-cali/",
    "checkedAt": "2026-12-13",
    "mapsVerified": true,
    "drop": {
      "addressLine1": "Living Night Club",
      "addressLine2": "Cra. 40 #11-81, Acopi, Yumbo, Valle del Cauca",
      "id": "ChIJYXUrtJCoMI4RDwD5zqUpzMY",
      "source": "SEARCH",
      "latitude": 3.4938749999999996,
      "longitude": -76.519577,
      "provider": "google_places"
    }
  },
  {
    "key": "Tienda Vieja Cali",
    "venue": "Tienda Vieja",
    "address": "Calle 10 #42-84, Cali",
    "source": "https://pulepapp.mincultura.gov.co/Informespublicos/EventoFichap/290178",
    "checkedAt": "2026-12-13",
    "mapsVerified": true,
    "drop": {
      "addressLine1": "Tienda Vieja",
      "addressLine2": "Cl. 10 #42-84, Los Cambulos, Cali, Valle del Cauca",
      "id": "ChIJPyxC1rqmMI4RuKvcOyOl0Ho",
      "source": "SEARCH",
      "latitude": 3.4169365999999997,
      "longitude": -76.5370425,
      "provider": "google_places"
    }
  },
  {
    "venue": "Hotel Intercontinental",
    "mapsAddress": "Av. Colombia #2-72, Cali, Valle del Cauca",
    "source": "https://www.google.com/maps/search/?api=1&query=Hotel%20Intercontinental%20Cali",
    "drop": {
      "addressLine1": "Hotel Intercontinental Cali",
      "addressLine2": "Av. Colombia #2-72, Normandia Sebastian de Belalcazar, Cali, Valle del Cauca",
      "id": "ChIJZxAIMGWmMI4R2MhaO9g-jJQ",
      "source": "SEARCH",
      "latitude": 3.4500876,
      "longitude": -76.539202,
      "provider": "google_places"
    },
    "key": "Hotel Intercontinental",
    "address": "Av. Colombia #2-72, Cali, Valle del Cauca",
    "checkedAt": "2026-12-09",
    "mapsVerified": true
  },
  {
    "key": "SaBaKi",
    "venue": "SaBaki · La Escuela de Baile",
    "address": "Calle 5 #12-40, San Cayetano, Cali",
    "latitude": 3.4451545,
    "longitude": -76.5367411,
    "checkedAt": "2026-12-02",
    "source": "https://www.google.com/maps?cid=2367905163866534310",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4451544999999997,
      "longitude": -76.5367411,
      "addressLine1": "Cl. 5 #12-40",
      "addressLine2": "COMUNA 3, Cali, Valle del Cauca",
      "id": "ChIJI5scyWKmMI4Rj6S4ucrXPCc",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "ids": [
      "tc-3e8988e7-931c-46e1-81b6-aa9818415a1a",
      "tc-1e363bb3-cc70-444d-ada3-e56283da07f8"
    ]
  },
  {
    "key": "La Novena · Calle 9 con Carrera 66",
    "venue": "La Novena",
    "address": "Calle 9 between Carrera 62 Bis and Carrera 66, Cali",
    "latitude": 3.3982422,
    "longitude": -76.544634,
    "checkedAt": "2026-12-18",
    "source": "https://90minutos.co/cali/nueva-edicion-de-borondo-donde-y-cuando-sera-14-12-2026/amp/",
    "mapsVerified": true,
    "drop": {
      "addressLine1": "Calle 9  Carrera 66",
      "addressLine2": "Cl. 9  Cra. 66, Gran Limonar, Cali, Valle del Cauca",
      "id": "Ej5DbC4gOSAmIENyYS4gNjYsIEdyYW4gTGltb25hciwgQ2FsaSwgVmFsbGUgZGVsIENhdWNhLCBDb2xvbWJpYSJmImQKFAoSCYXF2OpWoTCOEdtdf6SEGoYwEhQKEgmFxdjqVqEwjhHbXX-khBqGMBoUChIJDUgiZqOmMI4R26E24BDUOk8aFAoSCZEsHgZRoTCOEdJr6US-aRoeIgoN1ocGAhU8N2DS",
      "source": "SEARCH",
      "latitude": 3.3982422,
      "longitude": -76.544634,
      "provider": "google_places"
    },
    "arrivalNote": "Public street junction at one end of the published route. Not a confirmed event entrance."
  },
  {
    "venue": "Bailatino Menga",
    "drop": {
      "addressLine1": "Bailatino Menga | Discoteca Cali",
      "addressLine2": "Cra. 32 #10-59, Arroyo Hondo, Yumbo, Valle del Cauca",
      "id": "ChIJz148Q9WpMI4RlM0datFY2xY",
      "source": "SEARCH",
      "latitude": 3.5105865,
      "longitude": -76.51835799999999,
      "provider": "google_places"
    },
    "key": "Bailatino Menga · Dec23",
    "address": "Carrera 32 #10-59, Menga, Yumbo",
    "checkedAt": "2026-12-23",
    "source": "https://m.uber.com/go/pickup?drop%5B0%5D=%7B%22addressLine1%22%3A%22Bailatino+Menga+%7C+Discoteca+Cali%22%2C%22addressLine2%22%3A%22Cra.+32+%2310-59%2C+Arroyo+Hondo%2C+Yumbo%2C+Valle+del+Cauca%22%2C%22id%22%3A%22ChIJz148Q9WpMI4RlM0datFY2xY%22%2C%22source%22%3A%22SEARCH%22%2C%22latitude%22%3A3.5105865%2C%22longitude%22%3A-76.51835799999999%2C%22provider%22%3A%22google_places%22%7D",
    "mapsVerified": true
  },
  {
    "venue": "Casa Obeso Mejía",
    "drop": {
      "addressLine1": "Casa Obeso Mejía",
      "addressLine2": "Av. 4 Oe. #4-59, Normandia Sebastian de Belalcazar, Cali, Valle del Cauca",
      "id": "ChIJpZ2Pr3mmMI4Ri1moM1wlbmI",
      "source": "SEARCH",
      "latitude": 3.4514948,
      "longitude": -76.5453476,
      "provider": "google_places"
    },
    "key": "Casa Obeso Mejía · Dec23",
    "address": "Avenida 4 Oeste #4-59, Normandía, Cali",
    "checkedAt": "2026-12-23",
    "source": "https://m.uber.com/go/pickup?drop%5B0%5D=%7B%22addressLine1%22%3A%22Casa+Obeso+Mej%C3%ADa%22%2C%22addressLine2%22%3A%22Av.+4+Oe.+%234-59%2C+Normandia+Sebastian+de+Belalcazar%2C+Cali%2C+Valle+del+Cauca%22%2C%22id%22%3A%22ChIJpZ2Pr3mmMI4Ri1moM1wlbmI%22%2C%22source%22%3A%22SEARCH%22%2C%22latitude%22%3A3.4514948%2C%22longitude%22%3A-76.5453476%2C%22provider%22%3A%22google_places%22%7D",
    "mapsVerified": true
  },
  {
    "venue": "Cardinals",
    "drop": {
      "addressLine1": "Cra. 5 #13-5",
      "addressLine2": "San Pedro, Cali, Valle del Cauca",
      "id": "ChIJXwGvdGamMI4R4DVsZ1i_USo",
      "source": "SEARCH",
      "latitude": 3.4522256,
      "longitude": -76.5311529,
      "provider": "google_places"
    },
    "key": "Cardinals · Dec23",
    "address": "Carrera 5 #13-05, city centre, Cali",
    "checkedAt": "2026-12-23",
    "source": "https://m.uber.com/go/pickup?drop%5B0%5D=%7B%22addressLine1%22%3A%22Cra.+5+%2313-5%22%2C%22addressLine2%22%3A%22San+Pedro%2C+Cali%2C+Valle+del+Cauca%22%2C%22id%22%3A%22ChIJXwGvdGamMI4R4DVsZ1i_USo%22%2C%22source%22%3A%22SEARCH%22%2C%22latitude%22%3A3.4522256%2C%22longitude%22%3A-76.5311529%2C%22provider%22%3A%22google_places%22%7D",
    "mapsVerified": true
  },
  {
    "venue": "Andrés Carne de Res Cali",
    "drop": {
      "addressLine1": "Premier Limonar Mall",
      "addressLine2": "Autopista Sur #68-70, Comuna 17, Cali, Valle del Cauca",
      "id": "ChIJMcxpX1ehMI4Rc0l13C4I_bM",
      "source": "SEARCH",
      "latitude": 3.3947822999999997,
      "longitude": -76.5449321,
      "provider": "google_places"
    },
    "key": "Andrés Carne de Res Cali · Dec23",
    "address": "Autopista Sur #68-70, Cenco Limonar, third floor, Cali",
    "checkedAt": "2026-12-23",
    "source": "https://m.uber.com/go/pickup?drop%5B0%5D=%7B%22addressLine1%22%3A%22Premier+Limonar+Mall%22%2C%22addressLine2%22%3A%22Autopista+Sur+%2368-70%2C+Comuna+17%2C+Cali%2C+Valle+del+Cauca%22%2C%22id%22%3A%22ChIJMcxpX1ehMI4Rc0l13C4I_bM%22%2C%22source%22%3A%22SEARCH%22%2C%22latitude%22%3A3.3947822999999997%2C%22longitude%22%3A-76.5449321%2C%22provider%22%3A%22google_places%22%7D",
    "mapsVerified": true,
    "arrivalNote": "Arrival at Cenco Limonar shopping centre. The venue is on the third floor."
  },
  {
    "venue": "Andrés Cali · Cenco Limonar",
    "drop": {
      "addressLine1": "Premier Limonar Mall",
      "addressLine2": "Autopista Sur #68-70, Comuna 17, Cali, Valle del Cauca",
      "id": "ChIJMcxpX1ehMI4Rc0l13C4I_bM",
      "source": "SEARCH",
      "latitude": 3.3947822999999997,
      "longitude": -76.5449321,
      "provider": "google_places"
    },
    "key": "Andrés Carne de Res Cali · Dec23 · Andrés Cali · Cenco Limonar",
    "address": "Autopista Sur #68-70, Cenco Limonar, third floor, Comuna 17, Cali",
    "checkedAt": "2026-12-23",
    "source": "https://m.uber.com/go/pickup?drop%5B0%5D=%7B%22addressLine1%22%3A%22Premier+Limonar+Mall%22%2C%22addressLine2%22%3A%22Autopista+Sur+%2368-70%2C+Comuna+17%2C+Cali%2C+Valle+del+Cauca%22%2C%22id%22%3A%22ChIJMcxpX1ehMI4Rc0l13C4I_bM%22%2C%22source%22%3A%22SEARCH%22%2C%22latitude%22%3A3.3947822999999997%2C%22longitude%22%3A-76.5449321%2C%22provider%22%3A%22google_places%22%7D",
    "mapsVerified": true,
    "arrivalNote": "Arrival at Cenco Limonar shopping centre. The venue is on the third floor.",
    "ids": [
      "tc-a054f555-12e9-4b46-b0d2-611ce6ab72d8"
    ]
  },
  {
    "venue": "Bohío Restaurante",
    "drop": {
      "addressLine1": "Bohio Restaurante",
      "addressLine2": "Av. 9 Nte. #15N-40, Santa Monica Residential, Cali, Valle del Cauca",
      "id": "ChIJA_-5r0SpMI4R7pYs68Tj9BI",
      "source": "SEARCH",
      "latitude": 3.4596492999999997,
      "longitude": -76.5338668,
      "provider": "google_places"
    },
    "key": "Bohío Restaurante · Dec23",
    "address": "Avenida 9 Norte #15N-40, Granada, Cali",
    "checkedAt": "2026-12-23",
    "source": "https://m.uber.com/go/pickup?drop%5B0%5D=%7B%22addressLine1%22%3A%22Bohio+Restaurante%22%2C%22addressLine2%22%3A%22Av.+9+Nte.+%2315N-40%2C+Santa+Monica+Residential%2C+Cali%2C+Valle+del+Cauca%22%2C%22id%22%3A%22ChIJA_-5r0SpMI4R7pYs68Tj9BI%22%2C%22source%22%3A%22SEARCH%22%2C%22latitude%22%3A3.4596492999999997%2C%22longitude%22%3A-76.5338668%2C%22provider%22%3A%22google_places%22%7D",
    "mapsVerified": true
  },
  {
    "venue": "Johnny Studio",
    "aliases": [
      "San Antonio"
    ],
    "drop": {
      "addressLine1": "Cra. 10 # 2-107",
      "addressLine2": "COMUNA 3, Cali, Valle del Cauca",
      "id": "ChIJOWA24XymMI4RItvGxsx-nHA",
      "source": "SEARCH",
      "latitude": 3.4465043,
      "longitude": -76.5389685,
      "provider": "google_places"
    },
    "key": "Johnny Studio · Dec23",
    "address": "Carrera 10 #2-107, COMUNA 3, Cali, Valle del Cauca",
    "checkedAt": "2026-12-23",
    "source": "https://m.uber.com/go/pickup?drop%5B0%5D=%7B%22addressLine1%22%3A%22Cra.+10+%23+2-107%22%2C%22addressLine2%22%3A%22COMUNA+3%2C+Cali%2C+Valle+del+Cauca%22%2C%22id%22%3A%22ChIJOWA24XymMI4RItvGxsx-nHA%22%2C%22source%22%3A%22SEARCH%22%2C%22latitude%22%3A3.4465043%2C%22longitude%22%3A-76.5389685%2C%22provider%22%3A%22google_places%22%7D",
    "mapsVerified": true
  },
  {
    "key": "Outside El Mulato Cabaret · route",
    "venue": "Outside El Mulato Cabaret",
    "address": "Carrera 32 between Calle 7 and Calle 8, El Cedro, Cali",
    "latitude": 3.428413,
    "longitude": -76.538077,
    "checkedAt": "2026-12-02",
    "source": "https://www.waze.com/live-map/directions?to=place.ChIJP4LM75mmMI4RaE2epq1840Q",
    "mapsVerified": true,
    "drop": {
      "latitude": 3.4284036,
      "longitude": -76.53808719999999,
      "addressLine1": "Cra 32 #7-45",
      "addressLine2": "La Alameda, Cali, Valle del Cauca",
      "id": "ChIJ5QIj8JmmMI4Rr6ZT6nnYus0",
      "provider": "google_places",
      "source": "SEARCH"
    },
    "arrivalNote": "Street arrival in front of El Mulato Cabaret on the published route; not a confirmed event entrance."
  },
  {
    "venue": "Barrio Obrero · Carrera 11B",
    "source": "https://www.google.com/maps/search/?api=1&query=Museo%20de%20la%20Salsa%20Cali",
    "drop": {
      "addressLine1": "Museo De La Salsa - Barrio Obrero",
      "addressLine2": "Cra. 11b #24 - 44, Cali, Valle del Cauca",
      "id": "ChIJUVBc4FumMI4R25C88ZjLDtc",
      "source": "SEARCH",
      "latitude": 3.4484491000000004,
      "longitude": -76.5185782,
      "provider": "google_places"
    },
    "key": "Barrio Obrero · Carrera 11B · route",
    "address": "Carrera 11B between Calle 24 and Calle 25, Barrio Obrero, Cali",
    "checkedAt": "2026-12-09",
    "mapsVerified": true,
    "arrivalNote": "Arrival at Museo de la Salsa on the published Carrera 11B route; not a confirmed concert entrance."
  }
];
// Shared by the browser and source projector. A new approved row at a known
// physical address can use its arrival without waiting for another ID allowlist.
function findDestination(event, records) {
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

  function uberLink(event) {
    if(!isApproved(event,2026)||event.uberLocationVerified===false||['cancelled','completed','rescheduled'].includes(event.status))return null;
    if(!validDate(event.locationCheckedAt)||(event.locationVerified!==true&&event.uberLocationVerified!==true))return null;
    const destination=findDestination(event,UBER_DESTINATIONS);
    if(!destination?.drop)return null;
    const url=new URL('https://m.uber.com/looking');
    // Preserve the exact public place ID selected in Uber. Coordinates alone
    // can be reverse-geocoded to a neighbouring business or parking lot.
    url.search=new URLSearchParams({'drop[0]':JSON.stringify(destination.drop)}).toString();
    return url.href.length<=2048?url.href:null;
  }
  function formatCalendarInstant(date) {
    return date.toISOString().replace(/[-:]/g,"").replace(/\.\d{3}Z$/,"Z");
  }
  function calendarOccurrence(event,selection={},today=caliToday()) {
    if(!event?.weekly)return event;
    if(validDate(event.date))return classDateAllowed(event,event.date)?event:null;
    const selected=validDate(selection.date)?selection.date:today;
    const range=selection.mode==='week'?weekRange(selected):null;
    const start=range?.start||selected;
    const last=Array.isArray(event.classDates)&&event.classDates.length
      ?event.classDates.filter(inSeason).sort().at(-1):'2026-12-31';
    const end=selection.mode==='day'?start:range?.end||last;
    if(!end||start<'2026-11-30'||start>'2027-12-31')return null;
    const cursor=new Date(start+'T12:00:00Z');
    const weekdays=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
    const weekday=weekdays.indexOf(String(event.weekday).trim().toLowerCase());
    if(!validDate(start)||weekday<0)return null;
    for(let day=start;day<=end;day=cursor.toISOString().slice(0,10)) {
      if(!closedClassDate(event,day)&&classDateAllowed(event,day)&&(Array.isArray(event.classDates)&&event.classDates.length||cursor.getUTCDay()===weekday)) {
        const session=event.classSchedule?.[day];
        const startTime=session?.startTime??event.startTime,endTime=session?.endTime??event.endTime;
        const endDate=startTime&&endTime&&endTime<startTime
          ?new Date(Date.parse(day+'T12:00:00Z')+86_400_000).toISOString().slice(0,10):day;
        return {...event,date:day,endDate,startTime,endTime,...(session?{timeLabel:startTime+'–'+endTime}:{})};
      }
      cursor.setUTCDate(cursor.getUTCDate()+1);
    }
    return null;
  }
  function calendarDraft(event,selection={}) {
    if(!event||!isApproved(event,2026))return {reason:"Activity details to be confirmed"};
    if(closedClassDate(event)||event.weekly&&validDate(event.date)&&!classDateAllowed(event,event.date))return {reason:"No class on this date"};
    if(event.status==="cancelled")return {reason:"This activity has been cancelled"};
    if(event.status==="completed")return {reason:"This activity has ended"};
    if(event.kind==='class'&&!event.weekly&&event.date>='2027-01-01'&&!event.startTime)return {reason:'Time to be confirmed'};
    if(event.status==="proposed"&&!event.weekly)return {reason:"Schedule to be confirmed before adding to Calendar"};
    if(event.status==="rescheduled"&&event.newScheduleConfirmed!==true)return {reason:"New schedule to be confirmed"};
    const occurrence=calendarOccurrence(event,selection);
    if(event.weekly&&!occurrence)return {reason:"No class occurrence in this selection"};
    if(!validDate(occurrence?.date))return {reason:"Date to be confirmed"};

    const {date,startTime,endTime,allDay}=occurrence;
    const provisionalDay=!allDay&&!startTime;
    if(allDay||provisionalDay) {
      const lastDay=provisionalDay?date:(occurrence.endDate??date);
      if(!validDate(lastDay)||lastDay<date)return {reason:"End date to be confirmed"};
      const nextDay=new Date(Date.parse(lastDay+"T00:00:00Z")+86_400_000);
      const dates=date.replaceAll("-","")+"/"+nextDay.toISOString().slice(0,10).replaceAll("-","");
      const note=provisionalDay?(endTime?"Start time to be confirmed. Adds an all-day reminder.":"Time to be confirmed. Adds an all-day reminder."):null;
      return {occurrence,dates,note};
    }

    const start=caliInstant(date,startTime);
    if(!start)return {reason:!startTime&&!endTime?"Start and end times to be confirmed":"Start time to be confirmed"};
    if(!endTime) {
      const midnight=new Date(caliInstant(date,"00:00").getTime()+86_400_000);
      const dates=formatCalendarInstant(start)+"/"+formatCalendarInstant(midnight);
      return {occurrence,dates,note:"End time to be confirmed. Calendar holds the time until midnight in Cali."};
    }

    const end=caliInstant(occurrence.endDate??date,endTime);
    if(!end)return {reason:"End time or end date to be confirmed"};
    if(end<=start)return {reason:"End date and time to be confirmed"};
    return {occurrence,dates:formatCalendarInstant(start)+"/"+formatCalendarInstant(end)};
  }
  function calendarUnavailableReason(event,selection={}) {
    return calendarDraft(event,selection).reason??null;
  }
  function calendarLink(event,selection={}) {
    return calendarDraftLink(calendarDraft(event,selection), selection.language || "en");
  }
  function calendarDraftLink({occurrence:event,dates,note,reason}, locale) {
    if(reason)return null;
    const locationConfirmed=event.locationVerified===true&&validDate(event.locationCheckedAt)&&event.venue&&event.address;
    const booking=httpsUrl(event.bookingUrl);
    const localize = value => translate(value, locale);
    const description=[localize(note),localize(event.summary),!locationConfirmed&&localize("Venue")+": "+localize(event.venue||'To be confirmed')+" · "+localize("Location to be confirmed"),
      event.price&&localize("Price")+": "+localize(event.price),localize(event.priceDetails),localize(event.specialRemarks),
      booking&&localize("Booking")+": "+booking,localize("Times are local to Cali, Colombia."),
      localize("Check Taste Cali for changes before you go. A saved Calendar event does not update automatically.")]
      .filter(Boolean).join("\n\n");
    const url=new URL("https://calendar.google.com/calendar/r/eventedit");
    url.search=new URLSearchParams({action:"TEMPLATE",text:localize(event.title),dates,stz:TIME_ZONE,etz:TIME_ZONE,
      location:locationConfirmed?[event.venue,event.address].join(", "):'',details:description}).toString();
    return url.href;
  }
  function periodOf(date) {
    if(date>'2026-12-31')return 'after';
    if(date<'2026-12-25')return 'before';
    const day=Number(date.slice(-2));
    return day<25?"before":day<31?"fair":"year-end";
  }
  function tag(name,className,text) {
    const e=document.createElement(name);
    if(className) e.className=className;
    if(text) e.textContent=text;
    return e;
  }
  function action(label,url,className) {
    const a=tag("a",className,label);
    a.setAttribute('href',url); a.target="_blank"; a.rel="noopener noreferrer";
    return a;
  }
  function eventFact(text,icon,kind) {
    const fact=tag("span",kind||"");
    const mark=tag("span","event-meta-icon event-"+icon,icon==="cost"?"$":"");
    mark.setAttribute("aria-hidden","true");
    fact.append(mark,tag("span","",text));
    return fact;
  }
  function scheduleNote(label,event,localize = value => value) {
    return (label||"").split(/\s*·\s*|\n/).map(line=>line.trim()).filter(line=>{
      if(!line||/^(?:time\s+)?(?:to (?:be )?confirm(?:ed)?|tbc)[:.]?$/i.test(line))return false;
      if(/^(?:end|closing) time (?:to (?:be )?)?confirm(?:ed)?[.]?$/i.test(line))return false;
      const times=line.match(/^(?:from\s+)?(\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?)(?:\s*[–-]\s*(\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?))?$/i);
      if(!times)return true;
      const normalize=value=>{
        const [,hour,minute="00",period]=value.match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])?/i);
        const h=period?Number(hour)%12+(period.toLowerCase()==="p"?12:0):Number(hour);
        return String(h).padStart(2,"0")+":"+minute;
      };
      return normalize(times[1])!==event.startTime||(times[2]&&normalize(times[2])!==event.endTime);
    }).map(localize).join(" · ");
  }
  function pricePresentation(event) {
    const raw=String(event.price||'').trim();
    const first=raw.split(/[;\n]/,1)[0].trim();
    const classPrice=event.weekly===true||event.kind==='class';
    const missing=classPrice?'Single-class price to be confirmed':'Price to be confirmed';
    const packageOnly=classPrice&&/\bmonthly\b|\/\s*(?:month|mes)\b|\b(?:pack|package|subscription|plan)\b/i.test(first);
    const uncertain=/\bpreviously\b|\bdirectory listing\b|\bprices? to confirm\b|\bprice to be confirmed\b/i.test(first);
    const amounts=first.match(/(?:\bCOP\s*|\$\s*)?\d+(?:[.,]\d{3})+(?:[.,]\d{1,2})?|(?:\bCOP\s*|\$\s*)\d+/gi)||[];
    const free=/\bfree\b|\bgratis\b/i.test(first);
    // Keep the full source intact; only its presentation is split.
    // Never present a subscription or a pack as an individual class price.
    let summary=missing,remaining=raw;
    const sectionPricing=first==="Prices vary by section. Check official tickets.";
    const soldOut=/^sold out[.!]?$/i.test(first);
    const tableOnly=/^only table bookings$/i.test(first);
    if(first&&!packageOnly&&!uncertain&&(free||amounts.length===1||sectionPricing||soldOut||tableOnly)) {
      summary=first.replace(/^\$\s*/,'').replace(/^free\b/i,'Free').replace(/\bCOP\s+(\d{1,3}(?:\.\d{3})+)\b/g,(_,amount)=>'COP '+amount.replaceAll('.',','));
      remaining=raw.slice(first.length).replace(/^[;\s]+/,'');
    }
    // Keep the public qualifier from the source beside the amount, including in shares.
    if(amounts.length===1&&summary!==missing&&!free){
      const terms=String(event.priceDetails||'');
      if(/last published.*tier/i.test(terms))summary+=' · last published tier';
      else if(!/^from\b/i.test(summary)&&/starting price|prices? vary by section|published categories range|individual .*admission from/i.test(terms))summary='From '+summary;
    }
    if(/^(?:single-class )?price to be confirmed[.]?$/i.test(remaining))remaining='';
    // Keep the free admission window visible in the card and the shared invitation.
    if(summary==="Free" && event.priceDetails==="Free entry from 15:00 to 18:00. After 18:00, VIP COP 20.000 and Palco COP 30.000.")summary="Free 15:00–18:00";
    const extras=[remaining,String(event.priceDetails||'').trim()];
    const seen=new Set([summary.toLowerCase(),raw.toLowerCase()===summary.toLowerCase()?raw.toLowerCase():'']);
    const details=[];
    for(let text of extras) {
      if(!text)continue;
      if(text.startsWith(summary+';'))text=text.slice(summary.length+1).trim();
      if((text.match(/confirm terms/gi)||[]).length>1) {
        text=text.replace(/\s*·?\s*confirm terms\.?/gi,'').trim().replace(/[;.]\s*$/,'')+'. Confirm terms.';
      }
      const key=text.replace(/\s+/g,' ').toLowerCase();
      if(key&&!seen.has(key)){details.push(text);seen.add(key);}
    }
    return {summary,details};
  }
  function sharePlanButton(title,id,locale) {
    const es=locale==="es";
    const label=es?"Compartir plan":"Share this plan";
    const button=tag("button","share-plan-button");
    button.type="button";
    button.setAttribute("aria-label", (es?"Compartir ":"Share ")+title);
    const icon=tag("span","share-plan-icon");
    icon.setAttribute("aria-hidden","true");
    button.append(icon,tag("span","",label));
    button.addEventListener("click",()=>openPlanShare(button,title,id,es));
    return button;
  }
  const PLAN_LINK_ICONS = {
    official: '<path d="M14 4h6v6m0-6-8 8"/><path d="M11 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-6"/>',
    booking: '<path d="M21 8V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v2a4 4 0 0 1 0 8v2a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-2a4 4 0 0 1 0-8Z"/><path d="M14 8h.01M14 12h.01M14 16h.01"/>'
  };
  function planLink(type,label,url) {
    const link=action('',url,'plan-secondary');
    const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
    icon.setAttribute('viewBox','0 0 24 24');
    icon.setAttribute('aria-hidden','true');
    icon.innerHTML=PLAN_LINK_ICONS[type];
    link.append(icon,tag('span','',label));
    return link;
  }
  function openPlanShare(button,title,id,es) {
    const label=(en,spanish)=>es?spanish:en;
    const message=globalThis.TasteCaliSEO?.shareMessage(title,id,es?"es":"en");
    if(!message)return;
    const {url,text}=message;
    const dialog=tag("dialog","share-plan-dialog");
    const header=tag("div","share-plan-dialog-header");
    const heading=tag("h2","",""+label("Share this plan","Compartir plan"));
    heading.id="share-plan-dialog-title";
    dialog.setAttribute("aria-labelledby",heading.id);
    const close=tag("button","share-plan-close","×");
    close.type="button";
    close.setAttribute("aria-label",label("Close","Cerrar"));
    close.addEventListener("click",()=>dialog.close());
    header.append(heading,close);
    dialog.append(header,tag("p","share-plan-summary",title));
    dialog.append(action("WhatsApp ↗","https://wa.me/?text="+encodeURIComponent(text),"share-plan-whatsapp"));
    const copy=tag("button","share-plan-option",label("Copy link","Copiar enlace"));
    copy.type="button";
    const status=tag("p","share-plan-status");
    status.setAttribute("role","status");
    copy.addEventListener("click",async()=>{
      try {
        await navigator.clipboard.writeText(url);
        status.textContent=label("Link copied","Enlace copiado");
      } catch {
        const field=tag("input","share-plan-copy-field");
        field.value=url;
        field.readOnly=true;
        field.setAttribute("aria-label",label("Plan link","Enlace del plan"));
        status.replaceChildren(field);
        field.select();
      }
    });
    dialog.append(copy);
    if(typeof navigator.share==="function") {
      const more=tag("button","share-plan-option",label("More sharing options","Más opciones para compartir"));
      more.type="button";
      more.addEventListener("click",async()=>{
        try {
          await navigator.share({text});
          dialog.close();
        } catch(error) {
          if(error.name!=="AbortError")status.textContent=label("Use WhatsApp or copy the link.","Usa WhatsApp o copia el enlace.");
        }
      });
      dialog.append(more);
    }
    dialog.append(status);
    dialog.addEventListener("close",()=>{
      dialog.remove();
      button.focus();
    });
    document.body.append(dialog);
    dialog.showModal();
  }
  function eventCard(event,selection={}) {
    const locale = selection.language || "en";
    const localize = value => translate(value, locale);
    const item=tag("li","event");
    item.dataset.kind=KINDS.has(event.kind)?event.kind:"other";
    item.dataset.category=String(event.category||"").trim().toLowerCase();
    item.dataset.status=event.status;
    item.dataset.primaryCategory=event.primaryCategory;
    if(event.officialFeriaEvent===true)item.dataset.feria="true";
    item.id=event.weekly&&validDate(event.date)?event.id+'-'+event.date:event.id;
    const date=tag(validDate(event.date)?"time":"div","event-date");
    const hasDate=validDate(event.date);
    const weekday=hasDate?dayFormatters[locale].format(caliInstant(event.date,"12:00")):"";
    if(hasDate) {
      date.dateTime=event.date;
      date.append(tag("span","",weekday),tag("strong","",String(Number(event.date.slice(-2)))),tag("span","",localize(shortMonths[Number(event.date.slice(5,7))-1])));
    } else {
      date.append(tag("span","",localize(event.weekly?"Every":"Date")),tag("strong","",event.weekly?event.weekday.slice(0,3):localize("TBC")));
    }

    const panel=tag("div","event-content"),copy=tag("div","event-copy");
    const meta=tag("div","event-meta");
    const hasTimeRange=event.startTime&&event.endTime;
    const sourceTime=event.timeLabel||"Time to be confirmed";
    const extraDays=hasDate&&validDate(event.endDate)
      ?(Date.parse(event.endDate)-Date.parse(event.date))/86_400_000:0;
    const durationNote=extraDays>0?" (+"+extraDays+" "+localize(extraDays===1?"day":"days")+")":"";
    const shortTime=hasTimeRange
      ?event.startTime+"–"+event.endTime+durationNote+(event.weekly&&!event.classSchedule?.[event.date]?" "+localize("usual"):"")
      :event.weekly
        ?localize(sourceTime.split("\n",1)[0])
        :event.startTime
          ?event.startTime+" · "+localize("End time to be confirmed")
          :localize(event.endTime?"Start time to be confirmed":"Time to be confirmed");
    if(!isCandidate(event)||event.startTime)meta.append(eventFact(shortTime,"clock"));
    const eventTitle=localize(event.title);
    const split=eventTitle.lastIndexOf(" ");
    const title=tag("h4","event-title",eventTitle.slice(0,split+1));
    const tail=tag("span","event-title-tail",eventTitle.slice(split+1)+" ");
    const categoryLabel=tag("span","event-kind",localize(CATEGORY_LABELS.get(event.primaryCategory)||event.category||'To be confirmed'));
    tail.append(categoryLabel);
    let feria;
    if(event.officialFeriaEvent===true) {
      feria=tag("span","feria-identifier");
      const logo=tag("img","feria-logo");
      logo.src=event.pickOfTheDay===true
        ?"./assets/feria-oficial-2026-carbon.svg"
        :"./assets/feria-oficial-2026.svg";
      logo.alt="Feria de Cali";
      logo.width=50;
      logo.height=24;
      feria.append(logo);
    }
    title.append(tail);
    if(event.status!=="confirmed"&&!(event.weekly&&event.status==="proposed")) {
      meta.append(tag("span","event-status",localize(isCandidate(event)?"Not confirmed yet":STATUSES.get(event.status))));
    }
    const venue=localize(event.venue||"Venue to be confirmed");
    const pricing=pricePresentation(event);
    const price=localize(pricing.summary);
    const facts=tag("div","event-meta event-facts");
    facts.append(eventFact(venue,"pin"));
    if(!(event.date>="2027-01-01" && /to be confirmed/i.test(event.price)))facts.append(eventFact(price.replace(/^\$\s*/,""),"cost","event-price"));
    copy.append(title,meta,facts);
    if(event.pickOfTheDay===true) {
      item.classList.add("top-pick-ticket");
      const ribbon=tag("div","ticket-ribbon");
      const label=tag("strong","",localize("Top Pick"));
      const star=tag("span","","✦");
      star.setAttribute("aria-hidden","true");
      label.prepend(star," ");
      ribbon.append(label);
      if(feria)ribbon.append(feria);
      item.append(ribbon);
    }
    panel.append(copy);
    if(feria&&event.pickOfTheDay!==true)panel.append(feria);
    if(event.status==="cancelled" || event.status==="rescheduled") {
      panel.append(tag("p","change-notice",localize(event.status==="cancelled"?"This activity has been cancelled.":(event.changeNote||"This activity has been rescheduled. Check the new details before making plans."))));
    }

    const directions=directionsLink(event);
    const search=["cancelled","completed","rescheduled"].includes(event.status)?null:httpsUrl(event.mapsSearchUrl);
    const details=tag("details","event-details");
    const summary=tag("summary","event-control");
    summary.setAttribute("aria-label",localize("View details"));
    summary.append(tag("span","event-control-label",localize("Details")));
    details.append(summary);
    const body=tag("div","detail-body");
    const address=(event.mapsAddress||event.address||"").trim();
    const description=event.weekly?null:localize(isCandidate(event)?event.summary.replace(/^Not confirmed yet\.\s*/i,""):event.summary);
    const schedule=scheduleNote(event.timeLabel,event,localize);
    const additional=event.weekly?[localize(event.level||event.summary),schedule].filter(Boolean).join(" · "):schedule;
    const source=httpsUrl(event.eventSourceUrl)||httpsUrl(event.schoolSourceUrl),organiser=httpsUrl(event.organiserUrl);
    const booking=["cancelled","completed"].includes(event.status)?null:httpsUrl(event.bookingUrl);
    // A fresh empty source cell is authoritative and must not revive an old URL.
    const official=Object.prototype.hasOwnProperty.call(event,'officialUrl')
      ?httpsUrl(event.officialUrl):(source===booking?organiser:null)||source||organiser;
    const venueAddress=address&&(event.venue&&!address.toLowerCase().includes(event.venue.toLowerCase())?venue+" · "+localize(address):localize(address));
    const sections=new Set();
    for(const content of [description,venueAddress,additional,...pricing.details.map(localize)]) {
      if(content&&!sections.has(content)) {
        body.append(tag("p","event-detail",content));
        sections.add(content);
      }
    }
    const remarks=localize(event.specialRemarks);
    if(remarks&&!sections.has(remarks))body.append(tag("p","event-detail",remarks));
    if(!body.childElementCount)details.hidden=true;
    details.append(body);
    const calendar=calendarLink(event,selection);
    const toolbar=tag("div","event-toolbar");
    const uber=uberLink(event);
    const controls=[
      {service:"calendar",label:"Add Calendar",accessible:"Add Calendar in Google Calendar",url:calendar},
      {service:"maps",label:"Open Maps",accessible:directions?"Open Maps for directions":search?"Open Maps to search for the venue":"Open Maps",url:directions||search},
      {service:"uber",label:"Order Uber",accessible:uber?localize("Order Uber to")+" "+venue:localize("Order Uber — destination to be confirmed"),url:uber},
    ];
    for(const {service,label,accessible,url} of controls) {
      if(!url && (service!=="calendar" || pendingFeriaDate(event) || isCandidate(event) || (event.kind==="class"&&event.date>="2027-01-01"&&!event.startTime)))continue;
      const control=url?action("",url,"event-control"):tag("button","event-control");
      control.dataset.service=service;
      control.setAttribute("aria-label",localize(accessible));
      const icon=service==="uber"?tag("span","service-mark service-uber"):tag("img","service-mark");
      if(service==="uber") {
        icon.setAttribute("aria-hidden","true");
      } else {
        icon.alt="";
        icon.src="./assets/servicios/"+service+".png";
        icon.width=icon.height=14;
      }
      const labelText=tag("span","event-control-label");
      const words=tag("span","service-text");
      const controlLabel=localize(label);
      const splitAt=controlLabel.lastIndexOf(" ");
      words.append(tag("span","service-verb",controlLabel.slice(0,splitAt))," ",tag("span","service-name",controlLabel.slice(splitAt+1)));
      labelText.append(icon,words);
      control.append(labelText);
      if(!url) {
        control.type="button";control.disabled=true;
      }
      toolbar.append(control);
    }
    toolbar.prepend(details);
    const planActions=tag('div','plan-actions');
    if(official&&official!==booking)planActions.append(planLink('official',localize('Official link'),official));
    if(booking)planActions.append(planLink('booking',localize('Booking link'),booking));
    planActions.append(sharePlanButton(eventTitle,item.id,locale));
    toolbar.insertBefore(planActions,details.nextSibling);
    panel.append(toolbar);
    item.append(date);
    item.append(panel);
    return item;
  }
  function render() {
    const content=globalThis.TASTE_CALI_CONTENT;
    const activities=visibleEvents(content);
    const category=document.getElementById('category-filter');
    const choices=[['all',filters.category==='all'?'Activities':'All activities'],...CATEGORIES];
    if(!choices.some(([value])=>value===filters.category))filters.category='all';
    category.replaceChildren(...choices.map(([value,label])=>{
      const option=tag('option','',translate(label));
      option.value=value;
      return option;
    }));
    category.value=filters.category;
    const classesView=filters.view==='classes';
    const classes=activities.filter(isSalsaClass);
    for(const select of document.querySelectorAll('[data-class-filter]')) {
      const key=select.dataset.classFilter;
      const [label,allLabel]=CLASS_FILTERS[key];
      const values=[...new Set(classes.flatMap(classValues[key]))];
      values.sort(key==='level'?(a,b)=>CLASS_LEVELS.indexOf(a)-CLASS_LEVELS.indexOf(b):(a,b)=>a.localeCompare(b));
      if(!values.includes(filters[key]))filters[key]='all';
      const options=[['all',filters[key]==='all'?label:allLabel],...values.map(value=>[value,value])];
      select.replaceChildren(...options.map(([value,text])=>{
        const option=tag('option','',translate(text));
        option.value=value;
        return option;
      }));
      select.value=filters[key];
      select.disabled=values.length===0;
    }
    const active=filters.mode!=='all'||(classesView?Object.keys(CLASS_FILTERS).some(key=>filters[key]!=='all'):filters.category!=='all');
    const events=filterEvents(content,filters);
    const list=document.getElementById("agenda-events"),empty=document.getElementById("agenda-empty");
    const results=document.getElementById('agenda-results');
    document.querySelector('.agenda-meta').append(results);
    const openCards = new Set([...list.querySelectorAll('.event-details[open]')].map(detail => detail.closest('.event').id));
    const linkedCard = list.querySelector('.event-linked')?.id;
    list.replaceChildren();empty.hidden=events.length>0;
    const total=activities.length;
    const pastFeria=filters.view==='feria' && caliToday()>'2026-12-30' && !activities.some(isFeriaProgramme);
    const resultName=classesView?(events.length===1?'class':'classes'):(events.length===1?'Event':'Events');
    results.textContent=events.length+' '+translate(resultName)+(classesView&&active?' '+translate('matching your filters'):'');
    const noMatches=filters.view==='feria'?'No Feria events match your filters':classesView?(classes.length?'No classes match your filters':'Weekly salsa schedule is coming'):filters.mode==='day'&&filters.category==='all'?'No activities today':'No activities match your filters';
    empty.querySelector('h3').textContent=translate(pastFeria?'Feria de Cali 2026 has ended':
      classesView||total?noMatches:'More plans coming soon');
    empty.querySelector('p').textContent=translate(pastFeria?'Select Events to see upcoming plans.':
      classesView?(classes.length?'Try another class filter or clear the date filter.':'Check back for the weekly salsa schedule.'):
      total?'Choose another activity type or clear the date filter.':'Check back for new events and classes in Cali.');
    const alerts=events.filter(e=>e.status==="cancelled" || e.status==="rescheduled");
    const groups=alerts.length?[["updates","Changes & cancellations",alerts]]:[];
    const scheduled=events.filter(event=>!alerts.includes(event));
    if(filters.mode==="day") {
      scheduled.sort((a,b)=>Number(b.pickOfTheDay===true)-Number(a.pickOfTheDay===true));
    }
    if(classesView) {
      if(scheduled.length)groups.push(['classes','Salsa classes',scheduled.filter(event=>validDate(event.date))]);
    } else {
      const undated=scheduled.filter(pendingFeriaDate);
      const plans=scheduled.filter(event=>!pendingFeriaDate(event));
      if(plans.length)groups.push(["before",filters.view==='feria'?'Feria de Cali':'Upcoming events',plans]);
      if(undated.length)groups.push(['undated','Dates to be confirmed',undated]);
    }
    for(const[key,label,entries]of groups) {
      if(!entries.length)continue;
      const section=tag("section","period"),heading=tag("h3","period-title",translate(label));
      heading.id="period-"+key;section.setAttribute("aria-labelledby",heading.id);
      const cards=tag("ul","period-list");cards.append(...entries.map(event=>{
        const card=eventCard(event,{...filters,language});
        if(openCards.has(card.id))card.querySelector('.event-details').open=true;
        if(linkedCard===card.id)card.classList.add('event-linked');
        return card;
      }));
      if(key==="before") {
        const headingRow=tag("div","period-heading-row");
        headingRow.append(heading,results);
        section.append(headingRow);
      } else section.append(heading);
      section.append(cards);list.append(section);
    }
  }
  if(typeof module==="object"&&module.exports)module.exports={supportedYear,inSeason,eventEndsAt,visibleEvents,calendarLink,periodOf,httpsUrl,validDate,filterEvents,weekRange,caliToday,directionsLink,uberLink,calendarOccurrence,calendarUnavailableReason,pricePresentation,eventCard,isSalsaClass,classDateAllowed,availableWeeks,isFeriaProgramme};
  if(typeof document!=="undefined") {
    // The approved build embeds the same public extract used by the live refresh.
    // This keeps the agenda usable before the request completes, or if it fails.
    function readInitialAgenda() {
      try {
        const source=document.getElementById('agenda-initial-data');
        if(!source)return null;
        const content=JSON.parse(source.textContent);
        const updatedAt=content.updatedAt??content.syncedAt;
        return supportedYear(content.year)&&Array.isArray(content.events)&&Number.isFinite(Date.parse(updatedAt))?content:null;
      } catch { return null; }
    }
    const initialAgenda=readInitialAgenda();
    const pageSEO=globalThis.TasteCaliSEO?.init();
    globalThis.TASTE_CALI_CONTENT=initialAgenda||{year:2026,events:[]};
    const category=document.getElementById('category-filter');
    const form=document.getElementById('agenda-filters');
    const stickyHeader=document.querySelector('.concept-header');
    function updateHeaderHeight() {
      document.documentElement.style.setProperty('--header-height',stickyHeader.getBoundingClientRect().height+'px');
    }
    new ResizeObserver(updateHeaderHeight).observe(stickyHeader);
    updateHeaderHeight();
    const todayButton=form.querySelector('[data-date-mode="day"]');
    const weekPicker=document.getElementById('week-filter');
    function setWeekOptions(year) {
      const selected=weekPicker.value;
      const currentWeek=weekRange(caliToday()).start;
      const weekFormat=new Intl.DateTimeFormat(language==="es"?"es-CO":"en",{month:"short",day:"numeric",timeZone:TIME_ZONE});
      const allWeeks=tag('option','',translate('All weeks'));allWeeks.value='';
      weekPicker.replaceChildren(allWeeks);
      for(const {start:monday,end:sunday} of availableWeeks(year,caliToday(),globalThis.TASTE_CALI_CONTENT.events)) {
        const sameMonth=monday.slice(0,7)===sunday.slice(0,7);
        const startText=sameMonth&&language==="es"?String(Number(monday.slice(-2))):weekFormat.format(caliInstant(monday,"12:00"));
        const endText=sameMonth&&language==="en"?String(Number(sunday.slice(-2))):weekFormat.format(caliInstant(sunday,"12:00"));
        const option=tag('option','',startText+'–'+endText);
        option.value=monday;
        weekPicker.append(option);
      }
      if(Array.from(weekPicker.options).some(option=>option.value===selected))weekPicker.value=selected;
      else if(selected){weekPicker.value=Array.from(weekPicker.options).some(option=>option.value===currentWeek)?currentWeek:'';filters.mode=weekPicker.value?'week':'all';}
    }
    const classFilters=document.getElementById('class-filters');
    const viewButtons=form.querySelectorAll('[data-agenda-view]');
    function commitFilters() {
      filters.date=filters.mode==='week'?weekPicker.value:caliToday();
      const classesView=filters.view==='classes';
      category.hidden=classesView;
      classFilters.hidden=!classesView;
      form.toggleAttribute('data-classes',classesView);
      form.toggleAttribute('data-feria',filters.view==='feria');
      for(const button of viewButtons)button.setAttribute('aria-pressed',String(button.dataset.agendaView===filters.view));
      todayButton.setAttribute('aria-pressed',String(filters.mode==='day'));
      weekPicker.toggleAttribute('data-selected',filters.mode==='week');
      render();
    }
    const linkMessage=tag('div','event-link-message');
    linkMessage.hidden=true;
    linkMessage.setAttribute('role','status');
    const linkText=tag('p','');
    const explore=tag('button','explore-agenda','Explore the agenda');
    explore.type='button';
    linkMessage.append(linkText,explore);
    form.before(linkMessage);
    let linkStatus="";
    function setLinkStatus(status) {
      linkStatus=status;
      linkText.textContent=translate(status);
    }
    function clearEventLink() {
      history.replaceState(null,'',location.pathname+location.search);
      linkMessage.hidden=true;
      document.querySelector('.event-linked')?.classList.remove('event-linked');
    }
    explore.addEventListener('click',()=>{
      clearEventLink();
      filters.mode='all';filters.category='all';
      filters.school=filters.level=filters.style='all';
      weekPicker.value='';
      commitFilters();
      form.scrollIntoView({block:'start'});
    });
    function followEventLink() {
      document.querySelector('.event-linked')?.classList.remove('event-linked');
      if(!location.hash){linkMessage.hidden=true;return;}
      let id;
      try{id=decodeURIComponent(location.hash.slice(1));}catch{id='';}
      const rows=visibleEvents(globalThis.TASTE_CALI_CONTENT);
      const target=rows.find(e=>(e.weekly&&validDate(e.date)?e.id+'-'+e.date:e.id)===id);
      linkMessage.hidden=false;
      if(!target){
        setLinkStatus('This activity is no longer available. Explore the current agenda.');
        form.scrollIntoView({block:'start'});
        return;
      }
      filters.view=isSalsaClass(target)?'classes':'events';
      filters.mode='all';filters.category='all';
      filters.school=filters.level=filters.style='all';
      weekPicker.value='';
      commitFilters();
      setLinkStatus('You opened a shared activity.');
      const card=document.getElementById(id);
      if(!card)return;
      const details=card.querySelector('details');
      if(details&&!details.hidden)details.open=true;
      card.classList.add('event-linked');
      card.tabIndex=-1;
      card.focus({preventScroll:true});
      card.scrollIntoView({block:'center'});
      form.setAttribute('data-scroll-hidden','');
    }
    window.addEventListener('hashchange',followEventLink);
    const languageButtons=[...document.querySelectorAll("[data-language-choice]")];
    const localText = [...document.querySelectorAll('[data-language-text]')].map(node=>[node,node.getAttribute('data-language-text')||node.textContent]);
    const localLabels = [...document.querySelectorAll('[data-language-label]')].map(node=>[node,node.getAttribute("data-language-label")||node.getAttribute("aria-label")]);
    const agendaMessage = document.getElementById('agenda-sync-message');
    const defaultTitle = document.title;
    let syncStatus = agendaMessage.textContent;
    function setSyncStatus(status) {
      syncStatus=status;
      agendaMessage.textContent=translate(status);
    }
    function applyLanguage(selected, navigate = false) {
      language=selected==="es"?"es":"en";
      document.documentElement.lang=language;
      if(pageSEO)pageSEO.apply(language,navigate);
      else document.title=language==="es"?translate("Taste Cali · Cali calendar"):defaultTitle;
      for(const button of languageButtons)button.setAttribute("aria-pressed",String(button.dataset.languageChoice===language));
      for(const [node,english] of localText)node.textContent=translate(english);
      for(const [node,english] of localLabels)node.setAttribute("aria-label",translate(english));
      explore.textContent=translate("Explore the agenda");
      setLinkStatus(linkStatus);
      setSyncStatus(syncStatus);
      setWeekOptions(globalThis.TASTE_CALI_CONTENT.year);
      commitFilters();
    }
    try {
      language=pageSEO?.language || (localStorage.getItem("taste-cali-language")==="es"?"es":"en");
    } catch { language=pageSEO?.language || "en"; /* Explicit URLs work without storage. */ }
    for(const button of languageButtons)button.addEventListener("click",event=>{
      if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      event.preventDefault();
      if(button.dataset.languageChoice===language)return;
      applyLanguage(button.dataset.languageChoice,true);
      try { localStorage.setItem("taste-cali-language",language); } catch { /* Preference applies in this tab. */ }
    });
    window.addEventListener('popstate',()=>{if(pageSEO)applyLanguage(pageSEO.localeFromURL());});
    form.addEventListener('submit',event=>event.preventDefault());
    todayButton.addEventListener('click',()=>{
      weekPicker.value='';
      filters.mode=filters.mode==='day'?'all':'day';
      commitFilters();
    });
    weekPicker.addEventListener('change',()=>{
      filters.mode=weekPicker.value?'week':'all';
      commitFilters();
    });
    category.addEventListener('change',()=>{
      filters.category=category.value;
      commitFilters();
    });
    for(const select of classFilters.querySelectorAll('[data-class-filter]'))select.addEventListener('change',()=>{
      filters[select.dataset.classFilter]=select.value;
      commitFilters();
    });
    for(const button of viewButtons)button.addEventListener('click',()=>{
      const nextView=button.dataset.agendaView;
      if(nextView!==filters.view&&(nextView==='feria'||filters.view==='feria')) {
        filters.mode='all';filters.category='all';weekPicker.value='';
      }
      filters.view=nextView;
      commitFilters();
    });
    document.addEventListener('visibilitychange',()=>{
      if (!document.hidden) {setWeekOptions(globalThis.TASTE_CALI_CONTENT.year);commitFilters();}
    });
    window.addEventListener('focus',()=>{setWeekOptions(globalThis.TASTE_CALI_CONTENT.year);commitFilters();});
    setInterval(()=>{
      if(!document.hidden){setWeekOptions(globalThis.TASTE_CALI_CONTENT.year);commitFilters();}
    },60_000);
    function updateCompactHeader() {
      if(window.scrollY>160)stickyHeader.setAttribute('data-compact','');
      else if(window.scrollY<=0)stickyHeader.removeAttribute('data-compact');
    }
    updateCompactHeader();
    let lastScrollY=window.scrollY;
    window.addEventListener('scroll',()=>{
      updateCompactHeader();
      const current=window.scrollY;
      const delta=current-lastScrollY;
      if(Math.abs(delta)<10 && current>0)return;
      lastScrollY=current;
      const pinned=form.getBoundingClientRect().top<=parseFloat(getComputedStyle(form).top)+1;
      const keyboardFocus=form.contains(document.activeElement) && document.activeElement.matches(':focus-visible');
      form.toggleAttribute('data-scroll-hidden',delta>0 && pinned && !keyboardFocus);
    },{passive:true});
    document.addEventListener('keydown',event=>{
      if(event.key==='Tab')form.removeAttribute('data-scroll-hidden');
    });
    async function loadAgenda() {
      try {
        const response=await fetch('./agenda-data.json',{cache:'no-store',credentials:'same-origin'});
        if(!response.ok)throw Error('Unavailable');
        const content=await response.json();
        const updatedAt=content.updatedAt??content.syncedAt;
        if(!supportedYear(content.year) || !Array.isArray(content.events) || !Number.isFinite(Date.parse(updatedAt)))throw Error('Invalid agenda');
        globalThis.TASTE_CALI_CONTENT=content;
        setWeekOptions(content.year);
        commitFilters();
        setSyncStatus('');
        followEventLink();

      } catch {
        setSyncStatus(globalThis.TASTE_CALI_CONTENT.events.length?'':'The agenda is temporarily unavailable. Check back shortly.');
      }
    }
    if(initialAgenda) {
      applyLanguage(language);
      setSyncStatus('');
      followEventLink();
    }
    loadAgenda();
  }
})();
