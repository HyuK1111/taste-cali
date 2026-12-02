(function () {
  "use strict";
  const TIME_ZONE = "America/Bogota";
  const KINDS = new Map([["class","Class"],["social","Social dance"],["party","Salsa party"],["music","Live music"],["feria","Feria de Cali"],["other","In Cali"]]);
  const STATUSES = new Map([["proposed","To be confirmed"],["confirmed","Confirmed"],["rescheduled","Rescheduled"],["cancelled","Cancelled"],["completed","Ended"]]);
  const PERIODS = [["before","Before the Feria"],["fair","Feria · Dec 25–30"],["year-end","Year’s end"]];
  const CATEGORIES = [['dancing','Parties & social dances'],['music','Concerts & live music'],['feria','Feria de Cali'],['other','Other activities']];
  const CLASS_LEVELS=['Absolute beginner','Basic','Intermediate','Advanced'];
  const CLASS_FILTERS={school:['School','All schools'],level:['Level','All levels'],style:['Salsa style','All salsa styles']};
  const filters={view:'events',mode:'all',date:'',category:'all',school:'all',level:'all',style:'all'};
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
  function isFeriaWorkshop(event) {
    return !event.weekly&&event.kind==='class'&&validDate(event.date)&&periodOf(event.date)==='fair';
  }
  function isSalsaClass(event) {
    return (event.weekly===true||event.kind==='class')&&!isFeriaWorkshop(event);
  }
  function classSchools(event) {
    const school=(event.school||(event.weekly?event.venue:'')||'').trim();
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
  function weeklyMatchesDate(event,selection,range) {
    if(selection.mode!=='day'&&selection.mode!=='week')return true;
    if(!validDate(selection.date))return false;
    const start=selection.mode==='week'?range?.start:selection.date;
    const end=selection.mode==='week'?range?.end:selection.date;
    if(!start||!end)return false;
    const weekdayNames=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
    const dayOfClass=weekdayNames.indexOf(event.weekday.trim().toLowerCase());
    const date=new Date(start+'T12:00:00Z');
    for(let day=start;day<=end;day=date.toISOString().slice(0,10)) {
      if(day>='2026-12-01'&&day<='2026-12-31'&&(day<'2026-12-24'||day>'2026-12-30')&&date.getUTCDay()===dayOfClass)return true;
      date.setUTCDate(date.getUTCDate()+1);
    }
    return false;
  }
  function filterEvents(content,selection={}) {
    const classesView=selection.view==='classes';
    const range=selection.mode==='week'?weekRange(selection.date):null;
    const category=selection.category||'all';
    return visibleEvents(content).filter(event=>{
      if(isSalsaClass(event)!==classesView)return false;
      if(event.weekly) {
        if(!weeklyMatchesDate(event,selection,range))return false;
      } else {
        if(selection.mode==='day'&&(!validDate(selection.date)||event.date!==selection.date))return false;
        if(selection.mode==='week'&&(!range||!validDate(event.date)||event.date<range.start||event.date>range.end))return false;
      }
      if(classesView) {
        return Object.entries(classValues).every(([key,values])=>!selection[key]||selection[key]==='all'||values(event).includes(selection[key]));
      }
      if(category==='feria')return event.kind==='feria'||isFeriaWorkshop(event);
      return category==='all'||(category==='dancing'?['party','social'].includes(event.kind):category.startsWith('custom:')?event.category===category.slice(7):event.kind===category);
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
    if(!event.weekly) {
      if(event.locationVerified===true && event.address)panel.append(tag('p','event-detail',event.address));
      else panel.append(tag('p','location-pending','Location to be confirmed'));
    }
    if(directions) {const actions=tag('div','event-actions');actions.append(action('Get directions',directions,'directions-link'));panel.append(actions);}
    if(event.weekly&&event.status==="proposed") {
      const schedule=event.timeLabel?"Usual time: "+event.timeLabel:"Time to be confirmed";
      panel.append(tag("p","event-detail event-time",schedule));
      panel.append(tag("p","event-detail","Confirm the schedule with the school before going."));
    } else if(!start)panel.append(tag("p","event-detail event-time",event.timeLabel||"Time to be confirmed"));
    if(event.weekly)panel.append(tag("p","event-detail",event.level||event.summary||"Level to be confirmed"));
    panel.append(tag("p","event-detail event-price",event.price||"Price to be confirmed"));
    if(event.weekly&&event.hasClassPackages)panel.append(tag("p","event-detail","Packages or monthly plans listed"));
    if(event.status==="cancelled" || event.status==="rescheduled") {
      panel.append(tag("p","change-notice",event.status==="cancelled"?"This activity has been cancelled.":(event.changeNote||"This activity has been rescheduled. Check the new details before making plans.")));
    }
    const details=tag("details","event-details");
    details.append(tag("summary","","View details"));
    const body=tag("div","detail-body");
    if(start && event.timeLabel && event.timeLabel!==event.startTime) body.append(tag("p","event-detail event-time",event.timeLabel));
    if(event.summary&&!event.weekly) body.append(tag("p","event-detail",event.summary));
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
    const extras=[...new Set(activities.filter(e=>e.kind==='other'&&!e.weekly&&e.category&&!['Other','In Cali'].includes(e.category)).map(e=>e.category))].sort();
    const choices=[['all',filters.category==='all'?'Activities':'All activities'],...CATEGORIES,...extras.map(c=>['custom:'+c,c])];
    if(!choices.some(([value])=>value===filters.category))filters.category='all';
    category.replaceChildren(...choices.map(([value,label])=>{
      const option=tag('option','',label);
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
        const option=tag('option','',text);
        option.value=value;
        return option;
      }));
      select.value=filters[key];
      select.disabled=values.length===0;
    }
    const active=filters.mode!=='all'||(classesView?Object.keys(CLASS_FILTERS).some(key=>filters[key]!=='all'):filters.category!=='all');
    const events=filterEvents(content,filters);
    const list=document.getElementById("agenda-events"),empty=document.getElementById("agenda-empty");
    list.replaceChildren();empty.hidden=events.length>0;
    const total=activities.length;
    const resultName=classesView?(events.length===1?'class':'classes'):(events.length===1?'activity':'activities');
    document.getElementById('agenda-results').textContent=events.length+' '+resultName+(active?' matching your filters':'');
    const noMatches=classesView?(classes.length?'No classes match your filters':'Weekly salsa schedule is coming'):filters.mode==='day'&&filters.category==='all'?'No activities today':'No activities match your filters';
    empty.querySelector('h3').textContent=total?noMatches:'December picks are coming';
    empty.querySelector('p').textContent=classesView?(classes.length?'Try another class filter or tap the date filter again to clear it.':'Check back for the weekly salsa schedule.'):total?'Choose another activity type or tap the selected date filter again to clear it.':'Check this page for the first Taste Cali picks.';
    const stamp=document.getElementById("agenda-updated");
    if(stamp && validDate(content?.snapshotDate)) stamp.textContent="Agenda updated "+dateFormatter.format(caliInstant(content.snapshotDate,"12:00"));
    const alerts=events.filter(e=>e.status==="cancelled" || e.status==="rescheduled");
    const groups=alerts.length?[["updates","Changes & cancellations",alerts]]:[];
    const scheduled=events.filter(event=>!alerts.includes(event));
    if(classesView) {
      groups.push(['classes','Dated classes',scheduled.filter(event=>!event.weekly&&validDate(event.date))]);
      groups.push(['weekly','Weekly salsa classes',scheduled.filter(event=>event.weekly)]);
    } else {
      for(const [key,label] of PERIODS) {
        const entries=scheduled.filter(event=>validDate(event.date)&&periodOf(event.date)===key);
        groups.push([key,label,entries.filter(event=>!isFeriaWorkshop(event))]);
        if(key==='fair')groups.push(['workshops','Feria workshops',entries.filter(isFeriaWorkshop)]);
      }
    }
    for(const[key,label,entries]of groups) {
      if(!entries.length)continue;
      const section=tag("section","period"),heading=tag("h3","period-title",label);
      heading.id="period-"+key;section.setAttribute("aria-labelledby",heading.id);
      const cards=tag("ul","period-list");cards.append(...entries.map(eventCard));
      section.append(heading);
      if(key==="weekly")section.append(tag("p","agenda-updated","Weekly schedule excludes Dec 24–30."));
      section.append(cards);list.append(section);
    }
  }
  if(typeof module==="object"&&module.exports)module.exports={visibleEvents,calendarLink,periodOf,httpsUrl,validDate,filterEvents,weekRange,caliToday,directionsLink};
  if(typeof document!=="undefined") {
    globalThis.TASTE_CALI_CONTENT={year:2026,events:[]};
    const category=document.getElementById('category-filter');
    const form=document.getElementById('agenda-filters');
    const dateButtons=form.querySelectorAll('[data-date-mode]');
    const classFilters=document.getElementById('class-filters');
    const viewButtons=form.querySelectorAll('[data-agenda-view]');
    function commitFilters() {
      filters.date=caliToday();
      const classesView=filters.view==='classes';
      category.hidden=classesView;
      classFilters.hidden=!classesView;
      form.toggleAttribute('data-classes',classesView);
      for(const button of viewButtons)button.setAttribute('aria-pressed',String(button.dataset.agendaView===filters.view));
      for(const button of dateButtons)button.setAttribute('aria-pressed',String(button.dataset.dateMode===filters.mode));
      render();
    }
    form.addEventListener('submit',event=>event.preventDefault());
    for(const button of dateButtons)button.addEventListener('click',()=>{
      filters.mode=button.dataset.dateMode===filters.mode?'all':button.dataset.dateMode;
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
      filters.view=button.dataset.agendaView;
      commitFilters();
    });
    document.addEventListener('visibilitychange',()=>{
      if (!document.hidden&&filters.mode!=='all'&&filters.date!==caliToday()) commitFilters();
    });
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
        commitFilters();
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
