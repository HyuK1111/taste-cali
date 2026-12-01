(function () {
  "use strict";
  const TIME_ZONE = "America/Bogota";
  const KINDS = new Map([["class","Class"],["social","Social dance"],["party","Salsa party"],["music","Live music"],["feria","Feria de Cali"],["other","In Cali"]]);
  const STATUSES = new Map([["proposed","To be confirmed"],["confirmed","Confirmed"],["rescheduled","Rescheduled"],["cancelled","Cancelled"],["completed","Ended"]]);
  const PERIODS = [["before","Before the Feria"],["fair","Feria · Dec 25–30"],["year-end","Year’s end"]];
  const CATEGORIES = [['dancing','Parties & social dances'],['class','Salsa classes'],['music','Concerts & live music'],['feria','Feria de Cali'],['other','Other activities']];
  const filters={mode:'all',date:'',category:'all'};
  const dayFormatter = new Intl.DateTimeFormat("en",{weekday:"short",timeZone:TIME_ZONE});
  const timeFormatter = new Intl.DateTimeFormat("en",{hour:"numeric",minute:"2-digit",timeZone:TIME_ZONE});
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
  function isApproved(event,year) {
    if (event?.approvedForPublication!==true || typeof event.title!=="string" || !event.title.trim() || !STATUSES.has(event.status)) return false;
    if (event.weekly===true) return typeof event.weekday==="string" && event.weekday.length>0;
    if (validDate(event.date)) return event.date>=year+"-11-30" && event.date<=year+"-12-31";
    return event.status==="rescheduled" || event.status==="cancelled";
  }
  function visibleEvents(content) {
    if (content?.year!==2026 || !Array.isArray(content.events)) return [];
    return content.events.filter(e=>isApproved(e,content.year) && e.status!=="completed")
      .sort((a,b)=>(a.date||"9999").localeCompare(b.date||"9999") ||
        (a.startTime||"99:99").localeCompare(b.startTime||"99:99") || a.title.localeCompare(b.title));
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
  function filterEvents(content,selection={}) {
    const range=selection.mode==='week'?weekRange(selection.date):null;
    return visibleEvents(content).filter(e=>{
      if(selection.mode==='day' && (!validDate(selection.date)||e.weekly||e.date!==selection.date))return false;
      if(selection.mode==='week' && (!range||e.weekly||!validDate(e.date)||e.date<range.start||e.date>range.end))return false;
      if(selection.mode==='month' && (!validDate(selection.date)||e.weekly||!validDate(e.date)||e.date.slice(0,7)!==selection.date.slice(0,7)))return false;
      const category=selection.category||'all';
      return category==='all'||(category==='dancing'?['party','social'].includes(e.kind):category.startsWith('custom:')?e.category===category.slice(7):e.kind===category);
    });
  }
  function directionsLink(event) {
    if(!isApproved(event,2026) || event.locationVerified!==true || !validDate(event.locationCheckedAt) || !event.venue || !event.address || ['cancelled','completed','rescheduled'].includes(event.status))return null;
    if(/confirm|\btbc\b|\btbd\b|por definir|other locations|various/i.test(event.venue+' '+event.address))return null;
    const url=new URL('https://www.google.com/maps/dir/');
    url.search=new URLSearchParams({api:'1',destination:event.venue+', '+event.address+', Cali, Colombia'}).toString();
    if(event.placeId && /^ChI[A-Za-z0-9_-]+$/.test(event.placeId))url.searchParams.set('destination_place_id',event.placeId);
    return url.href.length<=2048?url.href:null;
  }
  function formatCalendarInstant(date) {
    return date.toISOString().replace(/[-:]/g,"").replace(/\.\d{3}Z$/,"Z");
  }
  function calendarLink(event) {
    if (event?.weekly) return null;
    if (!isApproved(event,2026) || !["confirmed","rescheduled"].includes(event.status)) return null;
    if (event.status==="rescheduled" && event.newScheduleConfirmed!==true) return null;
    const start=caliInstant(event.date,event.startTime);
    const end=caliInstant(event.endDate??event.date,event.endTime);
    if (!start || !end || end<=start) return null;
    const booking=httpsUrl(event.bookingUrl);
    const description=[event.summary,event.locationVerified===false&&'Venue: '+(event.venue||'To be confirmed')+' · Location to be confirmed',event.price&&"Price: "+event.price,event.priceDetails,event.specialRemarks,
      booking&&"Booking: "+booking,"Times are local to Cali, Colombia.",
      "Check Taste Cali for changes before you go. A saved Calendar event does not update automatically."]
      .filter(Boolean).join("\n\n");
    const url=new URL("https://calendar.google.com/calendar/r/eventedit");
    url.search=new URLSearchParams({action:"TEMPLATE",text:event.title,
      dates:formatCalendarInstant(start)+"/"+formatCalendarInstant(end),stz:TIME_ZONE,etz:TIME_ZONE,
      location:event.locationVerified===false?'':[event.venue,event.address].filter(Boolean).join(", "),details:description}).toString();
    return url.href;
  }
  function periodOf(date) {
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
    a.href=url; a.target="_blank"; a.rel="noopener noreferrer";
    return a;
  }
  function eventCard(event) {
    const item=tag("li","event");
    item.dataset.kind=KINDS.has(event.kind)?event.kind:"other";
    item.dataset.status=event.status;
    item.id=event.id;
    const date=tag("time","event-date");
    if(validDate(event.date)) {
      date.dateTime=event.date;
      date.append(tag("span","",event.date.slice(5,7)==='11'?'Nov':'Dec'),tag("strong","",String(Number(event.date.slice(-2)))));
    } else { date.append(tag("span","",event.weekly?'Every':'Date'),tag("strong","",event.weekly?event.weekday.slice(0,3):'TBC')); }
    const panel=tag("div","event-content"),meta=tag("div","event-meta");
    const start=caliInstant(event.date,event.startTime);
    const day=event.weekly?event.weekday:validDate(event.date)?dayFormatter.format(caliInstant(event.date,"12:00")):"New date to be confirmed";
    meta.append(tag("span","event-kind",event.category||KINDS.get(event.kind)||"In Cali"),
      tag("span","",start?day+" · "+timeFormatter.format(start):day),
      tag("span","event-status",STATUSES.get(event.status)));
    panel.append(meta,tag("h4","event-title",event.title),tag("p","event-venue",event.venue||"Venue to be confirmed"));
    const directions=directionsLink(event);
    if(event.locationVerified===true && event.address)panel.append(tag('p','event-detail',event.address));
    else panel.append(tag('p','location-pending','Location to be confirmed'));
    if(directions) {const actions=tag('div','event-actions');actions.append(action('Get directions',directions,'directions-link'));panel.append(actions);}
    if(!start) panel.append(tag("p","event-detail event-time",event.timeLabel||"Time to be confirmed"));
    panel.append(tag("p","event-detail event-price",event.price||"Price to be confirmed"));
    if(event.status==="cancelled" || event.status==="rescheduled") {
      panel.append(tag("p","change-notice",event.status==="cancelled"?"This activity has been cancelled.":(event.changeNote||"This activity has been rescheduled. Check the new details before making plans.")));
    }
    const details=tag("details","event-details");
    details.append(tag("summary","","View details"));
    const body=tag("div","detail-body");
    if(start && event.timeLabel && event.timeLabel!==event.startTime) body.append(tag("p","event-detail event-time",event.timeLabel));
    if(event.summary) body.append(tag("p","event-detail",event.summary));
    if(event.priceDetails) body.append(tag("p","event-detail",event.priceDetails));
    if(event.specialRemarks) body.append(tag("p","event-detail special-remarks",event.specialRemarks));
    const links=tag("div","event-actions");
    const organiser=httpsUrl(event.organiserUrl),booking=httpsUrl(event.bookingUrl);
    if(organiser) links.append(action("Organiser",organiser));
    if(booking && !["cancelled","completed"].includes(event.status)) links.append(action("Booking info",booking));
    if(links.childElementCount) body.append(links);
    const checked=event.checkedAt && !Number.isNaN(new Date(event.checkedAt).getTime());
    body.append(tag("p","verification",checked?"Last checked: "+dateFormatter.format(new Date(event.checkedAt)):"Last check date to be confirmed"));
    details.append(body);panel.append(details);
    const calendar=calendarLink(event);
    if(calendar) {
      const actions=tag("div","event-actions");
      actions.append(action("Add to Google Calendar",calendar,"calendar-link"));panel.append(actions);
    } else if(["confirmed","rescheduled"].includes(event.status)) {
      const button=tag("button","calendar-link calendar-unavailable","Add to Google Calendar");
      button.type="button";button.disabled=true;
      const hint=tag("p","calendar-hint",event.weekly?"Confirm the date and holiday schedule before going":event.status==='rescheduled'?"New schedule to be confirmed":!event.startTime?"Start and end times to be confirmed":"End time to be confirmed");
      hint.id=event.id+"-calendar-note";button.setAttribute("aria-describedby",hint.id);
      panel.append(button,hint);
    }
    item.append(date,panel);return item;
  }
  function render() {
    const content=globalThis.TASTE_CALI_CONTENT;
    const activities=visibleEvents(content);
    const category=document.getElementById('category-filter');
    const extras=[...new Set(activities.filter(e=>e.kind==='other'&&e.category&&!['Other','In Cali'].includes(e.category)).map(e=>e.category))].sort();
    const choices=[['all',filters.category==='all'?'Activities':'All activities'],...CATEGORIES,...extras.map(c=>['custom:'+c,c])];
    if(!choices.some(([value])=>value===filters.category))filters.category='all';
    category.replaceChildren(...choices.map(([value,label])=>{
      const option=tag('option','',label);
      option.value=value;
      return option;
    }));
    category.value=filters.category;
    const activeCount=Number(filters.mode!=='all')+Number(filters.category!=='all');
    const events=filterEvents(content,filters);
    const list=document.getElementById("agenda-events"),empty=document.getElementById("agenda-empty");
    list.replaceChildren();empty.hidden=events.length>0;
    const total=activities.length,active=activeCount>0;
    document.getElementById('agenda-results').textContent=events.length+' '+(events.length===1?'activity':'activities')+(active?' matching your filters':'');
    empty.querySelector('h3').textContent=total?'No activities match your filters':'December picks are coming';
    empty.querySelector('p').textContent=total?'Try another date or activity type. To reset a date filter, tap its selected button again.':'Check this page for the first Taste Cali picks.';
    const stamp=document.getElementById("agenda-updated");
    if(stamp && validDate(content?.snapshotDate)) stamp.textContent="Agenda updated "+dateFormatter.format(caliInstant(content.snapshotDate,"12:00"));
    const alerts=events.filter(e=>e.status==="cancelled" || e.status==="rescheduled");
    const groups=alerts.length?[["updates","Changes & cancellations",alerts]]:[];
    for(const[key,label]of PERIODS) groups.push([key,label,events.filter(e=>validDate(e.date) && periodOf(e.date)===key && !alerts.includes(e))]);
    groups.push(['weekly','Weekly classes · confirm holiday availability',events.filter(e=>e.weekly && !alerts.includes(e))]);
    for(const[key,label,entries]of groups) {
      if(!entries.length)continue;
      const section=tag("section","period"),heading=tag("h3","period-title",label);
      heading.id="period-"+key;section.setAttribute("aria-labelledby",heading.id);
      const cards=tag("ul","period-list");cards.append(...entries.map(eventCard));
      section.append(heading,cards);list.append(section);
    }
  }
  if(typeof module==="object"&&module.exports)module.exports={visibleEvents,calendarLink,periodOf,httpsUrl,validDate,filterEvents,weekRange,caliToday,directionsLink};
  if(typeof document!=="undefined") {
    globalThis.TASTE_CALI_CONTENT={year:2026,events:[]};
    const dateInput=document.getElementById('date-filter'),category=document.getElementById('category-filter');
    const form=document.getElementById('agenda-filters');
    const dateButtons=form.querySelectorAll('[data-date-mode]');
    const defaultDate=['2026-11-30',caliToday(),'2026-12-31'].sort()[1];
    dateInput.value=defaultDate;
    function updateFilterFields() {
      const usesDate=filters.mode!=='all';
      for(const button of dateButtons)button.setAttribute('aria-pressed',String(button.dataset.dateMode===filters.mode));
      document.getElementById('date-filter-label').hidden=!usesDate;
      document.getElementById('date-filter-caption').textContent=filters.mode==='week'?'A day in this week':filters.mode==='month'?'A day in this month':'Choose a date';
      const range=weekRange(dateInput.value);
      const recurring='Weekly classes and undated changes appear under All dates.';
      const week=range && 'Mon '+dateFormatter.format(caliInstant(range.start,'12:00'))+' – Sun '+dateFormatter.format(caliInstant(range.end,'12:00'))+'.';
      document.getElementById('filter-range').textContent=usesDate?[filters.mode==='week'&&week,recurring].filter(Boolean).join(' '):'';
    }
    function commitFilters() {
      if(!dateInput.validity.valid||!dateInput.value)dateInput.value=filters.date||defaultDate;
      filters.date=dateInput.value;
      filters.category=category.value;
      updateFilterFields();
      render();
    }
    form.addEventListener('submit',event=>event.preventDefault());
    for(const button of dateButtons)button.addEventListener('click',()=>{
      filters.mode=button.dataset.dateMode===filters.mode?'all':button.dataset.dateMode;
      commitFilters();
    });
    for(const input of [dateInput,category])input.addEventListener('change',commitFilters);
    let lastScrollY=window.scrollY;
    window.addEventListener('scroll',()=>{
      const current=window.scrollY;
      const delta=current-lastScrollY;
      if(Math.abs(delta)<10 && current>0)return;
      lastScrollY=current;
      const pinned=form.getBoundingClientRect().top<=1;
      const keyboardFocus=form.contains(document.activeElement) && document.activeElement.matches(':focus-visible');
      form.toggleAttribute('data-scroll-hidden',delta>0 && pinned && !keyboardFocus);
    },{passive:true});
    document.addEventListener('keydown',event=>{
      if(event.key==='Tab')form.removeAttribute('data-scroll-hidden');
    });
    async function loadAgenda() {
      const message=document.getElementById('agenda-sync-message');
      try {
        const response=await fetch('./agenda-data.json',{cache:'no-store'});
        if(!response.ok)throw Error('Unavailable');
        const content=await response.json();
        if(content.year!==2026 || !Array.isArray(content.events) || !Number.isFinite(Date.parse(content.updatedAt)))throw Error('Invalid agenda');
        globalThis.TASTE_CALI_CONTENT=content;
        render();
        const updated=new Date(content.updatedAt);
        document.getElementById('agenda-updated').textContent='Agenda updated '+dateFormatter.format(updated)+' · '+timeFormatter.format(updated)+' Cali';
        message.textContent='';
      } catch {
        message.textContent='The agenda is temporarily unavailable. Check back shortly.';
      }
    }
    loadAgenda();
  }
})();
