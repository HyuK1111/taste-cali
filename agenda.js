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
  function eventEndsAt(event) {
    if(event.weekly) return caliInstant("2027-01-01","00:00");
    if(!validDate(event.date)) return null;
    const endDate=validDate(event.endDate)&&event.endDate>=event.date?event.endDate:event.date;
    if(event.allDay!==true&&event.startTime&&event.endTime) {
      const end=caliInstant(endDate,event.endTime);
      const start=caliInstant(event.date,event.startTime);
      if(end&&start&&end>start)return end;
    }
    return new Date(caliInstant(endDate,"00:00").getTime()+86_400_000);
  }
  function visibleEvents(content,now=new Date()) {
    if (content?.year!==2026 || !Array.isArray(content.events)) return [];
    return content.events.filter(e=>isApproved(e,content.year) && e.status!=="completed" && (!eventEndsAt(e)||eventEndsAt(e)>now))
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
    const labels=[event.kind,event.category].map(value=>String(value||'').trim().toLowerCase().replace(/[ _-]+/g,' '));
    return (event.weekly===true||event.kind==='class'||labels.some(label=>/^salsa class(?:es)?$/.test(label)))&&!isFeriaWorkshop(event);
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
  function calendarOccurrence(event,selection={},today=caliToday()) {
    if(!event?.weekly)return event;
    const selected=validDate(selection.date)?selection.date:today;
    const range=selection.mode==='week'?weekRange(selected):null;
    const start=range?.start||selected;
    const end=selection.mode==='day'?start:range?.end||'2026-12-31';
    const cursor=new Date(start+'T12:00:00Z');
    const weekdays=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
    const weekday=weekdays.indexOf(String(event.weekday).trim().toLowerCase());
    if(!validDate(start)||weekday<0)return null;
    for(let day=start;day<=end;day=cursor.toISOString().slice(0,10)) {
      if(day>='2026-12-01'&&day<='2026-12-31'&&(day<'2026-12-24'||day>'2026-12-30')&&cursor.getUTCDay()===weekday&&(!Array.isArray(event.confirmedDates)||event.confirmedDates.includes(day)))
        return {...event,date:day,endDate:day};
      cursor.setUTCDate(cursor.getUTCDate()+1);
    }
    return null;
  }
  function calendarDraft(event,selection={}) {
    if(!event||!isApproved(event,2026))return {reason:"Activity details to be confirmed"};
    if(event.status==="cancelled")return {reason:"This activity has been cancelled"};
    if(event.status==="completed")return {reason:"This activity has ended"};
    if(event.status==="proposed")return {reason:"Schedule to be confirmed before adding to Calendar"};
    if(event.status==="rescheduled"&&event.newScheduleConfirmed!==true)return {reason:"New schedule to be confirmed"};
    const occurrence=calendarOccurrence(event,selection);
    if(event.weekly&&(!occurrence||!event.confirmedDates?.includes(occurrence.date)))return {reason:"Class date to be confirmed before adding to Calendar"};
    if(!validDate(occurrence?.date))return {reason:"Date to be confirmed"};

    const {date,startTime,endTime,allDay}=occurrence;
    const provisionalDay=!allDay&&!startTime&&!endTime;
    if(allDay||provisionalDay) {
      const lastDay=provisionalDay?date:(occurrence.endDate??date);
      if(!validDate(lastDay)||lastDay<date)return {reason:"End date to be confirmed"};
      const nextDay=new Date(Date.parse(lastDay+"T00:00:00Z")+86_400_000);
      const dates=date.replaceAll("-","")+"/"+nextDay.toISOString().slice(0,10).replaceAll("-","");
      const note=provisionalDay?"Time to be confirmed. Adds an all-day reminder.":null;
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
    return calendarDraftLink(calendarDraft(event,selection));
  }
  function calendarDraftLink({occurrence:event,dates,note,reason}) {
    if(reason)return null;
    const locationConfirmed=event.locationVerified===true&&validDate(event.locationCheckedAt)&&event.venue&&event.address;
    const booking=httpsUrl(event.bookingUrl);
    const description=[note,event.summary,!locationConfirmed&&'Venue: '+(event.venue||'To be confirmed')+' · Location to be confirmed',event.price&&"Price: "+event.price,event.priceDetails,event.specialRemarks,
      booking&&"Booking: "+booking,"Times are local to Cali, Colombia.",
      "Check Taste Cali for changes before you go. A saved Calendar event does not update automatically."]
      .filter(Boolean).join("\n\n");
    const url=new URL("https://calendar.google.com/calendar/r/eventedit");
    url.search=new URLSearchParams({action:"TEMPLATE",text:event.title,dates,stz:TIME_ZONE,etz:TIME_ZONE,
      location:locationConfirmed?[event.venue,event.address].join(", "):'',details:description}).toString();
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
  function eventFact(text,icon,kind) {
    const fact=tag("span",kind||"");
    const mark=tag("span","event-meta-icon event-"+icon,icon==="cost"?"$":"");
    mark.setAttribute("aria-hidden","true");
    fact.append(mark,tag("span","",text));
    return fact;
  }
  function scheduleNote(label,event) {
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
    }).join(" · ");
  }
  function eventCard(event,selection={}) {
    const item=tag("li","event");
    item.dataset.kind=KINDS.has(event.kind)?event.kind:"other";
    item.dataset.status=event.status;
    item.id=event.id;
    const date=tag(event.weekly?"div":"time","event-date");
    const hasDate=validDate(event.date);
    const weekday=hasDate?dayFormatter.format(caliInstant(event.date,"12:00")):"";
    if(hasDate) {
      date.dateTime=event.date;
      date.append(tag("span","",weekday),tag("strong","",String(Number(event.date.slice(-2)))),tag("span","",event.date.slice(5,7)==="11"?"Nov":"Dec"));
    } else {
      date.append(tag("span","",event.weekly?"Every":"Date"),tag("strong","",event.weekly?event.weekday.slice(0,3):"TBC"));
    }

    const panel=tag("div","event-content"),copy=tag("div","event-copy");
    const meta=tag("div","event-meta");
    const hasTimeRange=event.startTime&&event.endTime;
    const sourceTime=event.timeLabel||"Time to be confirmed";
    const extraDays=hasDate&&validDate(event.endDate)
      ?(Date.parse(event.endDate)-Date.parse(event.date))/86_400_000:0;
    const durationNote=extraDays>0?" (+"+extraDays+(extraDays===1?" day)":" days)"):"";
    const shortTime=hasTimeRange
      ?event.startTime+"–"+event.endTime+durationNote+(event.weekly?" usual":"")
      :event.weekly
        ?sourceTime.split("\n",1)[0]
        :event.startTime
          ?event.startTime+" · End time to be confirmed"
          :event.endTime?"Start time to be confirmed":"Time to be confirmed";
    meta.append(eventFact(shortTime,"clock"));
    const split=event.title.lastIndexOf(" ");
    const title=tag("h4","event-title",event.title.slice(0,split+1));
    const tail=tag("span","event-title-tail",event.title.slice(split+1)+" ");
    tail.append(tag("span","event-kind",event.category||KINDS.get(event.kind)||"In Cali"));
    title.append(tail);
    if(event.status!=="confirmed"&&!(event.weekly&&event.status==="proposed")) {
      meta.append(tag("span","event-status",STATUSES.get(event.status)));
    }
    const venue=event.venue||"Venue to be confirmed";
    const price=event.price||"Price to be confirmed";
    const facts=tag("div","event-meta event-facts");
    facts.append(eventFact(venue,"pin"),eventFact(price.replace(/^\$\s*/,""),"cost","event-price"));
    copy.append(title,meta,facts);
    panel.append(copy);
    if(event.status==="cancelled" || event.status==="rescheduled") {
      panel.append(tag("p","change-notice",event.status==="cancelled"?"This activity has been cancelled.":(event.changeNote||"This activity has been rescheduled. Check the new details before making plans.")));
    }

    const directions=directionsLink(event);
    const search=["cancelled","completed","rescheduled"].includes(event.status)?null:httpsUrl(event.mapsSearchUrl);
    const details=tag("details","event-details");
    const summary=tag("summary","event-control");
    summary.setAttribute("aria-label","View details");
    summary.append(tag("span","event-control-label","Details"));
    details.append(summary);
    const body=tag("div","detail-body");
    const address=(event.mapsAddress||event.address||"").trim();
    const description=event.weekly?null:event.summary;
    const additional=event.weekly?[event.level||event.summary,scheduleNote(event.timeLabel,event)].filter(Boolean).join(" · "):scheduleNote(event.timeLabel,event);
    const source=httpsUrl(event.eventSourceUrl),organiser=httpsUrl(event.organiserUrl);
    const booking=["cancelled","completed"].includes(event.status)?null:httpsUrl(event.bookingUrl);
    const official=(source===booking?organiser:null)||source||organiser;
    const venueAddress=address&&(event.venue&&!address.toLowerCase().includes(event.venue.toLowerCase())?event.venue+" · "+address:address);
    const sections=new Set();
    for(const content of [description,venueAddress,additional]) {
      if(content&&!sections.has(content)) {
        body.append(tag("p","event-detail",content));
        sections.add(content);
      }
    }
    if(official)body.append(action("Official link",official));
    if(booking&&booking!==official)body.append(action("Booking link",booking));
    if(event.specialRemarks&&!sections.has(event.specialRemarks))body.append(tag("p","event-detail",event.specialRemarks));
    if(!body.childElementCount)details.hidden=true;
    details.append(body);
    const calendar=calendarLink(event,selection);
    const toolbar=tag("div","event-toolbar");
    const controls=[
      {label:"Open Maps",accessible:directions?"Open Maps for directions":search?"Open Maps to search for the venue":"Open Maps",url:directions||search},
      {label:"Add Calendar",accessible:"Add Calendar in Google Calendar",url:calendar},
    ];
    for(const {label,accessible,url} of controls) {
      const control=url?action("",url,"event-control"):tag("button","event-control");
      control.setAttribute("aria-label",accessible);
      control.append(tag("span","event-control-label",label));
      if(!url) {
        control.type="button";control.disabled=true;
      }
      toolbar.append(control);
    }
    toolbar.append(details);
    panel.append(toolbar);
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
    empty.querySelector('p').textContent=classesView?(classes.length?'Try another class filter or clear the date filter.':'Check back for the weekly salsa schedule.'):total?'Choose another activity type or clear the date filter.':'Check this page for the first Taste Cali picks.';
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
      const cards=tag("ul","period-list");cards.append(...entries.map(event=>eventCard(event,filters)));
      section.append(heading);
      if(key==="weekly")section.append(tag("p","agenda-updated","Weekly schedule excludes Dec 24–30."));
      section.append(cards);list.append(section);
    }
  }
  if(typeof module==="object"&&module.exports)module.exports={eventEndsAt,visibleEvents,calendarLink,periodOf,httpsUrl,validDate,filterEvents,weekRange,caliToday,directionsLink,calendarOccurrence,calendarUnavailableReason,eventCard,isSalsaClass};
  if(typeof document!=="undefined") {
    globalThis.TASTE_CALI_CONTENT={year:2026,events:[]};
    const category=document.getElementById('category-filter');
    const form=document.getElementById('agenda-filters');
    const todayButton=form.querySelector('[data-date-mode="day"]');
    const weekPicker=document.getElementById('week-filter');
    const weekFormat=new Intl.DateTimeFormat("en",{month:"short",day:"numeric",timeZone:TIME_ZONE});
    function setWeekOptions(year) {
      for(let monday=weekRange(year+'-12-01').start;monday<=year+'-12-31';) {
        const sunday=weekRange(monday).end;
        const startText=weekFormat.format(caliInstant(monday,"12:00"));
        const endText=monday.slice(0,7)===sunday.slice(0,7)
          ?String(Number(sunday.slice(-2)))
          :weekFormat.format(caliInstant(sunday,"12:00"));
        const option=tag('option','',startText+'–'+endText);
        option.value=monday;
        weekPicker.append(option);
        monday=new Date(Date.parse(sunday+'T00:00:00Z')+86_400_000).toISOString().slice(0,10);
      }
    }
    const classFilters=document.getElementById('class-filters');
    const viewButtons=form.querySelectorAll('[data-agenda-view]');
    function commitFilters() {
      filters.date=filters.mode==='week'?weekPicker.value:caliToday();
      const classesView=filters.view==='classes';
      category.hidden=classesView;
      classFilters.hidden=!classesView;
      form.toggleAttribute('data-classes',classesView);
      for(const button of viewButtons)button.setAttribute('aria-pressed',String(button.dataset.agendaView===filters.view));
      todayButton.setAttribute('aria-pressed',String(filters.mode==='day'));
      weekPicker.toggleAttribute('data-selected',filters.mode==='week');
      render();
    }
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
      filters.view=button.dataset.agendaView;
      commitFilters();
    });
    document.addEventListener('visibilitychange',()=>{
      if (!document.hidden) commitFilters();
    });
    window.addEventListener('focus',commitFilters);
    setInterval(()=>{
      if(!document.hidden)commitFilters();
    },60_000);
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
        const response=await fetch('./agenda-data.json',{cache:'no-store',credentials:'same-origin'});
        if(!response.ok)throw Error('Unavailable');
        const content=await response.json();
        const updatedAt=content.updatedAt??content.syncedAt;
        if(content.year!==2026 || !Array.isArray(content.events) || !Number.isFinite(Date.parse(updatedAt)))throw Error('Invalid agenda');
        globalThis.TASTE_CALI_CONTENT=content;
        setWeekOptions(content.year);
        commitFilters();
        message.textContent='';

      } catch {
        message.textContent='The agenda is temporarily unavailable. Check back shortly.';
      }
    }
    loadAgenda();
  }
})();
