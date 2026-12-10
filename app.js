(() => {
  const legacyCatalog = window.CATALOG_DATA || {wellesley:window.WELLESLEY_COURSES||[], mit:(window.MIT_COURSE_PARTS||[]).flat(), meta:window.CATALOG_META||{}};
  const catalogs = window.SEMESTER_CATALOGS || {};
  const semesterConfig = window.SEMESTER_CONFIG || {default:"current",available:[{id:"current",label:legacyCatalog.meta.term||"Current term"}]};
  if (!catalogs.current) catalogs.current = legacyCatalog;
  let semesterId = catalogs[semesterConfig.default] ? semesterConfig.default : Object.keys(catalogs)[0];
  let data = catalogs[semesterId] || legacyCatalog;
  const $ = id => document.getElementById(id);
  const storageKey = (id=semesterId) => `crossreg-schedule-v3:${id}`;
  function loadSchedule(id=semesterId) {
    try {
      const saved=localStorage.getItem(storageKey(id));
      if(saved)return JSON.parse(saved);
      if(id==="2026-fall")return JSON.parse(localStorage.getItem("crossreg-schedule-v2")||"[]");
    } catch (_) {}
    return [];
  }
  const state = {schedule:loadSchedule(), matches:[], visible:20};
  const days = ["M","T","W","R","F"], dayNames={M:"Mon",T:"Tue",W:"Wed",R:"Thu",F:"Fri"};
  const mins = time => {const [h,m]=time.split(":").map(Number);return h*60+m};
  const clock = time => {const [h,m]=time.split(":").map(Number);return `${h%12||12}:${String(m).padStart(2,"0")} ${h>=12?"PM":"AM"}`};
  const meetingText = m => `${m.days.join("")} ${clock(m.start)}–${clock(m.end)}`;
  const cleanText = value => String(value || "").replace(/[&<>"']/g,character=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[character]);
  const overlaps = (a,b) => a.days.some(d=>b.days.includes(d)) && mins(a.start)<mins(b.end) && mins(a.end)>mins(b.start);
  const busy = () => state.schedule.flatMap(item=>item.meetings.map(meeting=>({...meeting,location:item.location})));

  // Some MIT options meet at two different times (e.g. TR2.30-4 plus F9); the extra times live in option.also.
  const optionMeetings = option => [option,...(option.also||[])];
  const optionText = option => optionMeetings(option).map(meetingText).join(" + ");
  function fitGroups(course) {
    return course.groups.map(group=>({...group,options:group.options.filter(option=>!busy().some(item=>optionMeetings(option).some(meeting=>overlaps(item,meeting))))}));
  }
  function parseClock(value) {
    const match=value.match(/(\d+):(\d+)\s*(AM|PM)/i);if(!match)return 0;
    let hour=+match[1]%12;if(match[3].toUpperCase()==="PM")hour+=12;return hour*60+(+match[2]);
  }
  function shuttleForOption(option) {
    let choice=null;
    for (const day of option.days) {
      const local=busy().filter(m=>m.days.includes(day)&&m.location==="Wellesley");
      const previous=Math.max(0,...local.filter(m=>mins(m.end)<=mins(option.start)).map(m=>mins(m.end)));
      const next=Math.min(1440,...local.filter(m=>mins(m.start)>=mins(option.end)).map(m=>mins(m.start)));
      const out=SHUTTLE_DATA.trips.filter(t=>parseClock(t.wellesley)>=previous+10&&parseClock(t.mit)<=mins(option.start)-10).at(-1);
      const back=SHUTTLE_DATA.trips.find(t=>parseClock(t.mit)>=mins(option.end)+10&&parseClock(t.returnWellesley)<=next-10);
      if(!out||(next<1440&&!back))return null;choice=choice||{out,back};
    }
    return choice;
  }
  function shuttle(groups) {
    const plans=groups.map(g=>g.options.map(shuttleForOption).filter(Boolean));
    return plans.every(p=>p.length)?plans[0][0]:null;
  }

  function renderSemesterTabs() {
    $("semesterTabs").innerHTML=semesterConfig.available.filter(semester=>catalogs[semester.id]).map(semester=>`<button class="semester-tab" type="button" role="tab" data-semester="${semester.id}" aria-selected="${semester.id===semesterId}">${semester.label}</button>`).join("");
  }
  function updateCatalogNote() {
    $("dataNote").textContent=`${data.meta.term||"Current term"} catalog updated ${data.meta.updated||"recently"} · ${data.wellesley.length.toLocaleString()} Wellesley sections · ${data.mit.length.toLocaleString()} scheduled MIT subjects`;
  }
  function addWellesleyCourse(course){
    if(!course||state.schedule.some(item=>item.sourceId===course.id))return;
    state.schedule.push({id:`w-${course.id}`,sourceId:course.id,kind:"wellesley",location:"Wellesley",code:course.code,title:course.title,meetings:course.meetings});saveAndRender();
  }
  function switchSemester(nextId) {
    if(nextId===semesterId||!catalogs[nextId])return;
    semesterId=nextId;data=catalogs[semesterId];state.schedule=loadSchedule();state.matches=[];state.visible=20;
    $("wellesleySearch").value="";$("suggestions").hidden=true;$("clearQuery").hidden=true;$("resultsSection").hidden=true;$("blockForm").hidden=true;
    renderSemesterTabs();updateCatalogNote();saveAndRender();
  }

  function saveAndRender() {
    localStorage.setItem(storageKey(),JSON.stringify(state.schedule));
    $("clearSchedule").hidden=!state.schedule.length;
    $("selectedCourses").innerHTML=state.schedule.length?state.schedule.map(item=>`<div class="course-chip"><div><strong>${item.code||item.title} · ${item.title}</strong><small>${item.location} · ${item.meetings.map(meetingText).join(" · ")}</small></div><button data-remove="${item.id}" aria-label="Remove ${item.title}">×</button></div>`).join(""):`<div class="empty-state"><b>W</b><p>Your courses and time blocks will appear here.</p></div>`;
    renderCalendar();
  }
  function renderCalendar() {
    let html=`<div></div>${days.map(d=>`<div class="cal-head">${dayNames[d]}</div>`).join("")}`;
    for(let hour=8;hour<22;hour++) html+=`<div class="cal-time">${hour%12||12} ${hour<12?"am":"pm"}</div>${days.map(()=>`<div class="cal-cell"></div>`).join("")}`;
    state.schedule.forEach(item=>item.meetings.forEach(meeting=>meeting.days.forEach(day=>{
      const start=Math.max(mins(meeting.start),480),end=Math.min(mins(meeting.end),1320);if(end<=start||!days.includes(day))return;
      const top=34+(start-480)/60*52, height=Math.max(24,(end-start)/60*52-4), column=days.indexOf(day);
      html+=`<div class="cal-event ${item.kind}" data-remove="${item.id}" title="Click to remove" style="left:calc(54px + (100% - 54px)/5*${column} + 4px);width:calc((100% - 54px)/5 - 8px);top:${top}px;height:${height}px"><strong>${item.code||item.title}</strong><small>${clock(meeting.start)}</small></div>`;
    })));
    $("calendar").innerHTML=html;
    $("calendar").insertAdjacentHTML("afterend",`<div class="calendar-legend"><span><i style="background:#dfeee3"></i>Wellesley</span><span><i style="background:#fde8df"></i>MIT</span><span><i style="background:#e8e7ef"></i>Time block</span><span>Click any event to remove it</span></div>`);
    const legends=document.querySelectorAll(".calendar-legend");legends.forEach((el,i)=>{if(i<legends.length-1)el.remove()});
  }
  function renderSuggestions(query) {
    const q=query.trim().toLowerCase();if(q.length<2){$("suggestions").hidden=true;return}
    const found=data.wellesley.filter(c=>!state.schedule.some(s=>s.sourceId===c.id)&&`${c.code} ${c.title} ${c.instructor||""}`.toLowerCase().includes(q)).slice(0,10);
    $("suggestions").innerHTML=found.length?found.map(c=>`<button class="suggestion" data-add="${c.id}"><strong>${c.code} · ${c.title}</strong><small>${c.meetings.map(meetingText).join(" · ")}</small></button>`).join(""):`<div class="suggestion"><small>No Wellesley courses found.</small></div>`;$("suggestions").hidden=false;
  }
  function findMatches() {
    const q=$("mitQuery").value.trim().toLowerCase(),level=$("levelFilter").value,needBus=$("shuttleOnly").checked,minRating=+$("ratingFilter").value;
    state.matches=data.mit.map(course=>{const groups=fitGroups(course);if(groups.some(g=>!g.options.length))return null;return {...course,fitGroups:groups,shuttle:shuttle(groups)}}).filter(Boolean).filter(c=>(!q||`${c.code} ${c.title} ${c.description||""}`.toLowerCase().includes(q))&&(!level||c.level===level)&&(!minRating||(c.rating&&c.rating>=minRating))&&(!needBus||c.shuttle));state.visible=20;renderResults();$("resultsSection").hidden=false;$("resultsSection").scrollIntoView({behavior:"smooth"});
  }
  function renderResults() {
    $("resultsTitle").textContent=`${state.matches.length.toLocaleString()} MIT courses fit`;$("resultsSummary").textContent=`${data.meta.term||"Current term"} · Checked against ${state.schedule.length} schedule item${state.schedule.length===1?"":"s"}`;
    $("results").innerHTML=state.matches.slice(0,state.visible).map(c=>{
      const already=state.schedule.some(i=>i.kind==="mit"&&i.code===c.code);
      const meetings=c.fitGroups.flatMap(g=>g.options.slice(0,2).map(o=>`<span class="meeting">${cleanText(g.type)}: ${optionText(o)}</span>`)).join("");
      const bus=c.shuttle?`<div class="bus">🚌 <strong>Leave Wellesley ${c.shuttle.out.wellesley}</strong> → MIT ${c.shuttle.out.mit}${c.shuttle.back?` · Return ${c.shuttle.back.mit}`:""}</div>`:`<div class="bus">No workable Exchange Bus found.</div>`;
      const rating=c.rating?`<div class="metric"><span class="stars" style="--score:${Math.min(100,c.rating/7*100)}%" aria-label="${c.rating} out of 7"><span>★★★★★★★</span></span><strong>${c.rating.toFixed(1)}/7</strong><small>student rating</small></div>`:`<div class="metric unavailable"><strong>Not rated yet</strong><small>student rating</small></div>`;
      const hours=c.hours?`<div class="metric"><span class="metric-icon">◷</span><strong>${c.hours.toFixed(1)} hrs/week</strong><small>${c.inClassHours?`${c.inClassHours.toFixed(1)} in class`:""}${c.inClassHours&&c.outOfClassHours?" + ":""}${c.outOfClassHours?`${c.outOfClassHours.toFixed(1)} outside`:""}</small></div>`:`<div class="metric unavailable"><strong>Hours unavailable</strong><small>weekly workload</small></div>`;
      const required=c.prerequisites&&c.prerequisites!=="None"?`<div class="prep-row"><span class="prep-label required">Required</span><span>${cleanText(c.prerequisites)}</span></div>`:"";
      const corequired=c.corequisites?`<div class="prep-row"><span class="prep-label required">Corequisite</span><span>${cleanText(c.corequisites)}</span></div>`:"";
      const recommended=c.recommendedPreparation?`<div class="prep-row"><span class="prep-label recommended">Recommended</span><span>${cleanText(c.recommendedPreparation)}</span></div>`:"";
      const preparation=required||corequired||recommended?`<div class="preparation">${required}${corequired}${recommended}</div>`:`<div class="preparation none"><span>No listed prerequisites</span></div>`;
      const terms=(c.terms||["fall"]).map(term=>term==="spring"?`<span class="term-badge spring" title="Usually offered in spring">🌸 Spring</span>`:`<span class="term-badge fall" title="Usually offered in fall">🍂 Fall</span>`).join("");
      return `<article class="result-card"><div class="result-top"><h3><span>${cleanText(c.code)}</span>${cleanText(c.title)}</h3><div class="result-tags"><span class="level">${c.level==="G"?"Graduate":"Undergrad"}</span><div class="term-badges">${terms}</div></div></div><div class="course-metrics">${rating}${hours}</div>${preparation}<div class="meetings">${meetings}</div>${bus}<p class="description">${cleanText(c.description||"See the MIT subject listing for details.")}</p><button class="add-mit ${already?"added":""}" data-mit="${cleanText(c.code)}" ${already?"disabled":""}>${already?"Added to schedule ✓":"+ Add to schedule"}</button><a class="result-link" href="${cleanText(c.url)}" target="_blank" rel="noopener">Official listing ↗</a></article>`;
    }).join("")||`<div class="empty-state"><p>No courses match. Try lowering the rating, turning off the shuttle filter, or using a broader search.</p></div>`;$("showMore").hidden=state.visible>=state.matches.length;
  }

  $("wellesleySearch").addEventListener("input",e=>{$("clearQuery").hidden=!e.target.value;renderSuggestions(e.target.value)});
  $("suggestions").addEventListener("click",e=>{const button=e.target.closest("[data-add]");if(!button)return;const c=data.wellesley.find(x=>x.id===button.dataset.add);if(c){addWellesleyCourse(c);$("wellesleySearch").value="";$("suggestions").hidden=true;$("clearQuery").hidden=true}});
  function removeFromSchedule(e){const button=e.target.closest("[data-remove]");if(button){state.schedule=state.schedule.filter(c=>c.id!==button.dataset.remove);saveAndRender();if(!$("resultsSection").hidden)findMatches()}}
  $("selectedCourses").addEventListener("click",removeFromSchedule);$("calendar").addEventListener("click",removeFromSchedule);
  $("results").addEventListener("click",e=>{const button=e.target.closest("[data-mit]");if(!button)return;const c=state.matches.find(x=>x.code===button.dataset.mit);if(!c)return;state.schedule.push({id:`mit-${c.code}-${Date.now()}`,kind:"mit",location:"MIT",code:c.code,title:c.title,meetings:c.fitGroups.flatMap(g=>optionMeetings(g.options.find(o=>shuttleForOption(o))||g.options[0]).map(({days,start,end})=>({days,start,end})))});saveAndRender();renderResults()});
  $("addBlockButton").onclick=()=>{$("blockForm").hidden=false;$("blockName").focus()};$("cancelBlock").onclick=()=>{$("blockForm").hidden=true};
  $("blockForm").addEventListener("submit",e=>{e.preventDefault();const selected=[...document.querySelectorAll("#blockDays input:checked")].map(i=>i.value),start=$("blockStart").value,end=$("blockEnd").value;if(!selected.length||!start||!end||mins(end)<=mins(start)){alert("Choose at least one day and an end time after the start time.");return}state.schedule.push({id:`block-${Date.now()}`,kind:"block",location:$("blockLocation").value,title:$("blockName").value.trim(),meetings:[{days:selected,start,end}]});e.target.reset();e.target.hidden=true;saveAndRender()});
  $("clearSchedule").onclick=()=>{state.schedule=[];saveAndRender()};$("clearQuery").onclick=()=>{$("wellesleySearch").value="";$("suggestions").hidden=true;$("clearQuery").hidden=true};$("findMatches").onclick=findMatches;$("showMore").onclick=()=>{state.visible+=20;renderResults()};$("ratingFilter").addEventListener("input",e=>{$("ratingValue").textContent=+e.target.value?`${(+e.target.value).toFixed(1)}+ / 7`:"Any"});document.addEventListener("click",e=>{if(!e.target.closest(".course-search-wrap"))$("suggestions").hidden=true});
  $("semesterTabs").addEventListener("click",e=>{const button=e.target.closest("[data-semester]");if(button)switchSemester(button.dataset.semester)});
  renderSemesterTabs();updateCatalogNote();saveAndRender();
})();
