(function(){
  function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(ch){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]; }); }

  /* ===== Naver Map links (구글지도 대신 네이버지도) =====
     1차: 이름+주소로 검색. 이름이 네이버지도에 등록돼 있지 않으면 이 검색은
     결과가 안 뜰 수 있어, 주소만으로 검색하는 링크를 함께 둔다.
     주소 검색용으로는 괄호 안 부가정보와 층·호수 같은 뒷부분을 걷어낸다. */
  function cleanAddrForSearch(addr){
    var a=String(addr||"").replace(/\([^)]*\)/g," ").replace(/\s+/g," ").trim();
    var comma=a.indexOf(",");
    if(comma>-1) a=a.slice(0,comma).trim();
    return a;
  }
  function naverMap(name, addr, lat, lon){
    var nm=String(name||"").trim(), ad=cleanAddrForSearch(addr);
    var out="";
    if(nm && ad){
      out+='<a href="https://map.naver.com/p/search/'+encodeURIComponent(nm+" "+ad)+'" target="_blank" rel="noopener">네이버지도에서 보기</a>';
      out+='<a href="https://map.naver.com/p/search/'+encodeURIComponent(ad)+'" target="_blank" rel="noopener">주소로 찾기</a>';
    } else if(ad){
      out+='<a href="https://map.naver.com/p/search/'+encodeURIComponent(ad)+'" target="_blank" rel="noopener">네이버지도에서 보기</a>';
    } else if(nm){
      out+='<a href="https://map.naver.com/p/search/'+encodeURIComponent(nm)+'" target="_blank" rel="noopener">네이버지도에서 보기</a>';
    }
    /* 이름·주소 검색이 모두 안 될 때를 대비해, 좌표가 있는 시설은 좌표 링크를 항상 함께 둔다 */
    var la=parseFloat(lat), lo=parseFloat(lon);
    if(isFinite(la) && isFinite(lo) && la!==0 && lo!==0){
      out+='<a href="https://map.naver.com/p?c='+lo+','+la+',16,0,0,0,dh" target="_blank" rel="noopener">'+(out? "좌표로 위치 보기" : "네이버지도에서 보기")+'</a>';
    }
    return out;
  }

  /* ===== view router: one screen at a time ===== */
  var ROUTES=["home","parking","pharmacy","dalbit","search","sources","privacy","contact"];
  function currentRoute(){
    var h=location.hash.replace(/^#\/?/,"").split("?")[0];
    if(ROUTES.indexOf(h)>-1) return h;
    /* 정적 페이지 경로(/parking/seoul/jung/ 등)에서도 화면이 맞게 뜨도록 경로를 읽는다 */
    var p=location.pathname.replace(/\/+$/,"").split("/").filter(function(x){return x;});
    if(p.length && (p[0]==="parking"||p[0]==="pharmacy"||p[0]==="dalbit"||p[0]==="privacy"||p[0]==="contact"||p[0]==="sources")) return p[0];
    return "home";
  }
  function showView(name){
    document.querySelectorAll("[data-view]").forEach(function(v){
      v.classList.toggle("on", v.getAttribute("data-view")===name);
    });
    document.querySelectorAll("[data-nav]").forEach(function(a){
      a.classList.toggle("on", a.getAttribute("data-nav")===name);
    });
    window.scrollTo(0,0);
  }
  function gotoView(name){
    /* 화면 전환은 해시 내비게이션에 기대지 않고 바로 실행한다.
       해시는 주소 공유용으로만 best-effort로 맞추며, 해시 이동이 막힌
       환경(샌드박스 iframe 등)에서도 전환이 이미 끝나 있게 한다. */
    showView(name);
    if(currentRoute()!==name){ try{ location.hash="#/"+name; }catch(e){} }
  }
  window.addEventListener("hashchange",function(){ showView(currentRoute()); });
  /* 페이지 안의 해시 링크는 기본 동작에 맡기지 않고 직접 화면을 바꾼다.
     링크 클릭을 가로채는 환경에서도 내비게이션이 죽지 않게 하기 위함이다. */
  document.querySelectorAll('a[href^="#/"]').forEach(function(a){
    a.addEventListener("click",function(e){
      if(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button!==0) return;
      var name=a.getAttribute("href").replace(/^#\/?/,"").split("?")[0];
      if(name!=="" && ROUTES.indexOf(name)===-1) return;
      e.preventDefault();
      gotoView(name==="" ? "home" : name);
    });
  });

  /* ===== shared: keyword that is a region name -> exact region filter =====
     "수영구" 같은 단일 지역명뿐 아니라 "부산 수영구", "부산광역시 수영구",
     "경기도 성남시 분당구"처럼 시·도와 시·군·구를 띄어 쓴 검색어도 인식한다. */
  var SIDO_SHORT_MAP={"서울":"서울특별시","경기":"경기도","인천":"인천광역시","대구":"대구광역시","광주":"광주광역시","부산":"부산광역시","대전":"대전광역시","울산":"울산광역시","전남":"전라남도","충남":"충청남도","충북":"충청북도","전북":"전북특별자치도","경북":"경상북도","경남":"경상남도","강원":"강원특별자치도","제주":"제주특별자치도","세종":"세종특별자치시"};
  /* 시·군·구 이름 매칭: "수영구"(구 이름), "창원시 의창구"(시+구 전체),
     "창원 의창구"(시의 '시'를 뺀 시+구), "창원"/"창원시"(시 이름만 → 그 시의 모든 구)를 모두 알아낸다.
     sidoCand가 있으면 그 시·도 안에서만 찾는다. */
  function gunguMatchSet(pairs, sidoCand, restToks){
    var rest=restToks.join(" "), set={}, hit=false;
    pairs.forEach(function(p){
      if(sidoCand && !sidoCand[p[0]]) return;
      var g=p[1], gp=g.split(" "), last=gp[gp.length-1];
      var ok = (g===rest) || (last===rest)
        || (restToks.length===2 && gp.length===2 && (restToks[0]===gp[0] || restToks[0]+"시"===gp[0] || restToks[0]+"군"===gp[0]) && restToks[1]===gp[1])
        || (restToks.length===1 && gp.length===2 && (restToks[0]===gp[0] || restToks[0]+"시"===gp[0] || restToks[0]+"군"===gp[0]));
      if(ok){ set[p[0]+"|"+g]=1; hit=true; }
    });
    return hit ? set : null;
  }
  function matchRegionKeyword(kw, sidoList, pairs){
    kw=String(kw||"").trim().replace(/\s+/g," ");
    if(!kw) return null;
    if(sidoList.indexOf(kw)>-1) return { sido:kw, set:null };
    if(SIDO_SHORT_MAP[kw] && sidoList.indexOf(SIDO_SHORT_MAP[kw])>-1) return { sido:SIDO_SHORT_MAP[kw], set:null };
    var toks=kw.split(" ");
    var set=gunguMatchSet(pairs, null, toks);
    if(set) return { sido:null, set:set };
    if(toks.length>1){
      var first=toks[0], restToks=toks.slice(1);
      var sidoCand={};
      if(sidoList.indexOf(first)>-1) sidoCand[first]=1;
      if(SIDO_SHORT_MAP[first]) sidoCand[SIDO_SHORT_MAP[first]]=1;
      sidoList.forEach(function(s){ if(s.indexOf(first)===0) sidoCand[s]=1; });
      set=gunguMatchSet(pairs, sidoCand, restToks);
      if(set) return { sido:null, set:set };
      /* 시·도만 확실히 알아낸 경우: 시·도 필터 + 나머지 단어는 텍스트 매칭에 맡긴다 */
      var keys=Object.keys(sidoCand).filter(function(s){ return sidoList.indexOf(s)>-1; });
      if(keys.length===1) return { sido:keys[0], set:null, rest:restToks.join(" ") };
    }
    return null;
  }
  /* 지역명으로 못 알아낸 검색어의 텍스트 매칭: 띄어 쓴 단어 전부가 들어 있어야 한다
     (예: "부산 수영구" → 주소 "부산광역시 수영구 …"에 "부산"과 "수영구"가 모두 있음) */
  function kwTextMatch(text, kw){
    var toks=String(kw||"").trim().split(/\s+/);
    for(var i=0;i<toks.length;i++){ if(toks[i] && text.indexOf(toks[i])===-1) return false; }
    return true;
  }
  function selectOrAdd(sel, value){
    for(var i=0;i<sel.options.length;i++){ if(sel.options[i].value===value){ sel.value=value; return; } }
    var o=document.createElement("option"); o.value=value; o.textContent=value+" (등록된 곳 없음)"; sel.appendChild(o); sel.value=value;
  }
  function hourRow(day, v){
    var val = (!v || v==="쉼") ? '<span class="hoff">휴무</span>' : esc(v);
    return '<div class="hrow"><span class="hday">'+day+'</span><span>'+val+'</span></div>';
  }

  /* ===== parking directory (real data: /data.js) ===== */
  var PAGE_SIZE=20, dirPage=1, dirFiltered=[];
  var dirSidoEl=document.getElementById("dirSido"), dirGunguEl=document.getElementById("dirGungu"),
      dirKwEl=document.getElementById("dirKw"), dirSortEl=document.getElementById("dirSort"),
      dirCountEl=document.getElementById("dirCount"), lotListEl=document.getElementById("lotList"),
      pgInfoEl=document.getElementById("pgInfo"), pgPrevEl=document.getElementById("pgPrev"), pgNextEl=document.getElementById("pgNext");
  var SIDO_SHORT={"서울":"서울특별시","경기":"경기도","인천":"인천광역시","대구":"대구광역시","광주":"광주광역시","부산":"부산광역시","대전":"대전광역시","울산":"울산광역시","전남":"전라남도","충남":"충청남도","충북":"충청북도","전북":"전북특별자치도","경북":"경상북도","경남":"경상남도","강원":"강원특별자치도","제주":"제주특별자치도","세종":"세종특별자치시"};
  var GWANGJU_GUNGU={"광산구":1,"남구":1,"동구":1,"북구":1,"서구":1};
  var KNOWN_GUNGU={}, REGION_PAIRS=[], REGION_SEEN={};
  function parseAddrRegion(addr){
    if(!addr) return null;
    var t=String(addr).replace(/,/g," ").split(/\s+/).filter(function(x){ return x; });
    if(t.length<2) return null;
    var s=SIDO_SHORT[t[0]]||t[0];
    if(s==="전남광주통합특별시"){ s = GWANGJU_GUNGU[t[1]] ? "광주광역시" : "전라남도"; }
    if(!window.PARKING_SIDO || window.PARKING_SIDO.indexOf(s)===-1) return null;
    if(s==="세종특별자치시") return null; /* 세종은 동·읍·면 단위라 원본 지역 인덱스를 사용 */
    var g=t[1];
    if(/시$/.test(g) && t[2] && /구$/.test(t[2])) g=g+" "+t[2];
    if(!KNOWN_GUNGU[s+"|"+g]) return null;
    return [s,g];
  }
  function recRegion(r){
    var p=parseAddrRegion(r[1])||parseAddrRegion(r[2]);
    if(p) return p;
    var g=window.PARKING_GUNGU[r[3]]; return [window.PARKING_SIDO[g[0]], g[1]];
  }
  /* 세 카테고리 중 어느 데이터에라도 있는 시·군·구를 모두 모은 목록.
     특정 카테고리에 없는 지역(예: 무료 주차장이 없는 창원시 의창구)도
     드롭다운에서 고를 수 있게 하고, 결과는 0건으로 정직하게 보여준다. */
  function allRegionPairs(){
    var out=[], seen={};
    [REGION_PAIRS, (typeof PH_PAIRS!=="undefined"?PH_PAIRS:null), (typeof DB_PAIRS!=="undefined"?DB_PAIRS:null)].forEach(function(pairs){
      if(!pairs) return;
      pairs.forEach(function(p){ var k=p[0]+"|"+p[1]; if(!seen[k]){ seen[k]=1; out.push(p); } });
    });
    return out;
  }
  function fillDirGungu(keep){
    var sido=dirSidoEl.value, prev=keep?dirGunguEl.value:"";
    dirGunguEl.innerHTML='<option value="">전체</option>';
    var seen={};
    allRegionPairs().forEach(function(p){
      if(sido && p[0]!==sido) return;
      if(seen[p[1]]) return; seen[p[1]]=1;
      var o=document.createElement("option"); o.value=p[1]; o.textContent=p[1]; dirGunguEl.appendChild(o);
    });
    if(prev && seen[prev]) dirGunguEl.value=prev;
  }
  function parkingCard(r){
    var od=r[15]||"평일+토요일+공휴일";
    var hours="<span>운영 <b>"+esc(od)+"</b></span>";
    if(r[6]) hours+="<span>평일 <b>"+esc(r[6])+"</b></span>";
    if(r[7] && r[7]!==r[6]) hours+="<span>토요일 <b>"+esc(r[7])+"</b></span>";
    if(r[8] && r[8]!==r[6]) hours+="<span>공휴일 <b>"+esc(r[8])+"</b></span>";
    var meta=hours;
    if(r[13]==="Y") meta+="<span>장애인 전용구역 <b>있음</b></span>";
    else if(r[13]==="N") meta+="<span>장애인 전용구역 <b>없음</b></span>";
    if(r[10]) meta+="<span>관리 <b>"+esc(r[10])+"</b></span>";
    meta+="<span>기준일자 <b>"+esc(r[14])+"</b></span>";
    var links="";
    if(r[9] && r[9].indexOf("000-0000")===-1) links+='<a href="tel:'+esc(r[9].replace(/[^0-9+]/g,""))+'">전화 '+esc(r[9])+'</a>';
    else if(r[9]) links+='<span style="font-size:13.5px;color:var(--muted);align-self:center;">전화 '+esc(r[9])+' (원본 표기)</span>';
    links+=naverMap(r[0], r[1]||r[2], r[11], r[12]);
    return '<article class="lot"><div class="lot-top"><h3>'+esc(r[0])+'</h3><span class="free">무료</span><span class="type">공영 · '+esc(r[4])+'주차장</span><span class="spots">'+(r[5]>0? r[5].toLocaleString("ko-KR")+"면" : "구획수 미등록")+'</span></div>'
      +'<p class="addr">'+esc(r[1]||r[2])+(r[2] && r[1] && r[2]!==r[1] ? ' <span class="jibun">(지번: '+esc(r[2])+')</span>' : '')+'</p>'
      +'<div class="lot-meta">'+meta+'</div><div class="lot-links">'+links+'</div></article>';
  }
  function applyDir(resetPage){
    if(resetPage) dirPage=1;
    var sido=dirSidoEl.value, gungu=dirGunguEl.value, kw=dirKwEl.value.trim(), sort=dirSortEl.value;
    var kwRegion = kw ? matchRegionKeyword(kw, window.PARKING_SIDO, REGION_PAIRS) : null;
    dirFiltered=window.PARKING_DATA.filter(function(r){
      var reg=recRegion(r);
      if(sido && reg[0]!==sido) return false;
      if(gungu && reg[1]!==gungu) return false;
      if(kw){
        if(kwRegion){
          if(kwRegion.set){ if(!kwRegion.set[reg[0]+"|"+reg[1]]) return false; }
          else if(kwRegion.sido){ if(reg[0]!==kwRegion.sido) return false; if(kwRegion.rest && !kwTextMatch(r[0]+" "+r[1]+" "+r[2], kwRegion.rest)) return false; }
        }
        else if(!kwTextMatch(r[0]+" "+r[1]+" "+r[2], kw)) return false;
      }
      return true;
    });
    if(sort==="spots"){ dirFiltered.sort(function(a,b){ return b[5]-a[5]; }); }
    else if(sort==="name"){ dirFiltered.sort(function(a,b){ return a[0]<b[0]?-1:(a[0]>b[0]?1:0); }); }
    renderDir();
  }
  function renderDir(){
    var total=dirFiltered.length, pages=Math.max(1,Math.ceil(total/PAGE_SIZE));
    if(dirPage>pages) dirPage=pages;
    var start=(dirPage-1)*PAGE_SIZE, slice=dirFiltered.slice(start,start+PAGE_SIZE);
    dirCountEl.innerHTML = total? ("총 <b>"+total.toLocaleString("ko-KR")+"</b>곳 중 "+(start+1)+"–"+Math.min(start+PAGE_SIZE,total)+"곳 표시") : ((dirSidoEl.value || dirGunguEl.value) ? "총 <b>0</b>건 — 이 지역에는 무료 공영주차장이 없습니다." : "총 <b>0</b>건 — 검색 결과가 없습니다. 다른 이름이나 주소로 검색해 보세요.");
    lotListEl.innerHTML = slice.length ? slice.map(parkingCard).join("") : "";
    pgInfoEl.textContent = total? (dirPage+" / "+pages+" 페이지") : "0 / 0 페이지";
    pgPrevEl.disabled = dirPage<=1;
    pgNextEl.disabled = dirPage>=pages;
  }
  function goDirectory(sido,gungu){
    if(!window.PARKING_DATA){ gotoView("parking"); return; }
    if(sido && window.PARKING_SIDO.indexOf(sido)>-1) dirSidoEl.value=sido; else dirSidoEl.value="";
    fillDirGungu(false);
    if(gungu) selectOrAdd(dirGunguEl, gungu);
    dirKwEl.value="";
    applyDir(true);
    gotoView("parking");
  }
  if(window.PARKING_DATA && window.PARKING_SIDO && window.PARKING_GUNGU){
    window.PARKING_GUNGU.forEach(function(g){ KNOWN_GUNGU[window.PARKING_SIDO[g[0]]+"|"+g[1]]=1; });
    var counts={};
    window.PARKING_DATA.forEach(function(r){
      var reg=recRegion(r), key=reg[0]+"|"+reg[1];
      counts[reg[0]]=(counts[reg[0]]||0)+1;
      if(!REGION_SEEN[key]){ REGION_SEEN[key]=1; REGION_PAIRS.push(reg); }
    });
    REGION_PAIRS.sort(function(a,b){
      var d=window.PARKING_SIDO.indexOf(a[0])-window.PARKING_SIDO.indexOf(b[0]);
      return d!==0? d : (a[1]<b[1]?-1:1);
    });
    window.PARKING_SIDO.forEach(function(s){
      var o=document.createElement("option"); o.value=s; o.textContent=s+" ("+(counts[s]||0).toLocaleString("ko-KR")+"곳)"; dirSidoEl.appendChild(o);
    });
    fillDirGungu(false);
    applyDir(true);
    dirSidoEl.addEventListener("change",function(){ fillDirGungu(false); applyDir(true); });
    dirGunguEl.addEventListener("change",function(){ applyDir(true); });
    dirSortEl.addEventListener("change",function(){ applyDir(true); });
    document.getElementById("dirSearch").addEventListener("click",function(){ applyDir(true); });
    dirKwEl.addEventListener("keydown",function(e){ if(e.key==="Enter"){ e.preventDefault(); applyDir(true); } });
    document.getElementById("dirReset").addEventListener("click",function(){
      dirSidoEl.value=""; fillDirGungu(false); dirGunguEl.value=""; dirKwEl.value=""; dirSortEl.value="region"; applyDir(true);
    });
    pgPrevEl.addEventListener("click",function(){ if(dirPage>1){ dirPage--; renderDir(); document.getElementById("parking").scrollIntoView({behavior:"instant",block:"start"}); } });
    pgNextEl.addEventListener("click",function(){ dirPage++; renderDir(); document.getElementById("parking").scrollIntoView({behavior:"instant",block:"start"}); });
    document.querySelectorAll("#regionBody .viewbtn").forEach(function(b){
      b.addEventListener("click",function(){ goDirectory(b.getAttribute("data-sido"),""); });
    });
  } else {
    dirCountEl.textContent="주차장 데이터를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.";
    pgInfoEl.textContent=""; pgPrevEl.disabled=true; pgNextEl.disabled=true;
  }

  /* ===== pharmacy directory (real data: /data.js) ===== */
  var phPage=1, phFiltered=[];
  var phSidoEl=document.getElementById("phSido"), phGunguEl=document.getElementById("phGungu"),
      phKwEl=document.getElementById("phKw"), phKindEl=document.getElementById("phKind"), phSortEl=document.getElementById("phSort"),
      phCountEl=document.getElementById("phCount"), phListEl=document.getElementById("phList"),
      phPgInfoEl=document.getElementById("phPgInfo"), phPgPrevEl=document.getElementById("phPgPrev"), phPgNextEl=document.getElementById("phPgNext");
  var PH_PAIRS=[];
  function phRegion(r){ var g=window.PHARM_GUNGU[r[2]]; return [window.PHARM_SIDO[g[0]], g[1]]; }
  function fillPhGungu(keep){
    var sido=phSidoEl.value, prev=keep?phGunguEl.value:"";
    phGunguEl.innerHTML='<option value="">전체</option>';
    var seen={};
    allRegionPairs().forEach(function(p){
      if(sido && p[0]!==sido) return;
      if(seen[p[1]]) return; seen[p[1]]=1;
      var o=document.createElement("option"); o.value=p[1]; o.textContent=p[1]; phGunguEl.appendChild(o);
    });
    if(prev && seen[prev]) phGunguEl.value=prev;
  }
  function fmtMin(m){ var h=Math.floor(m/60), mm=m%60; return (h<10?"0":"")+h+":"+(mm<10?"0":"")+mm; }
  function closeLabel(r){
    if(r[8]===2) return "24시간 운영";
    if(r[9]>1440) return "새벽 "+fmtMin(r[9]-1440)+"까지";
    return fmtMin(r[9])+"까지";
  }
  function pharmCard(r){
    var reg=phRegion(r);
    var badge = r[8]===2 ? '<span class="free">24시간</span>' : (r[8]===1 ? '<span class="badge-late">심야</span>' : '<span class="badge-night">야간</span>');
    var hours='<div class="hours">'+hourRow("평일",r[4])+hourRow("토요일",r[5])+hourRow("일요일",r[6])+hourRow("공휴일",r[7])+'</div>';
    var meta='<span>지역 <b>'+esc(reg[0])+' '+esc(reg[1])+'</b></span><span>데이터 기준일 <b>2026-11-23</b></span>';
    var links="";
    if(r[3]) links+='<a href="tel:'+esc(r[3].replace(/[^0-9+]/g,""))+'">전화 '+esc(r[3])+'</a>';
    links+=naverMap(r[0], r[1], r[10], r[11]);
    return '<article class="lot"><div class="lot-top"><h3>'+esc(r[0])+'</h3>'+badge+'<span class="close">'+esc(closeLabel(r))+'</span></div>'
      +'<p class="addr">'+esc(r[1])+'</p>'+hours
      +'<div class="lot-meta">'+meta+'</div><div class="lot-links">'+links+'</div></article>';
  }
  function applyPh(resetPage){
    if(resetPage) phPage=1;
    var sido=phSidoEl.value, gungu=phGunguEl.value, kw=phKwEl.value.trim(), kind=phKindEl.value, sort=phSortEl.value;
    var kwRegion = kw ? matchRegionKeyword(kw, window.PHARM_SIDO, PH_PAIRS) : null;
    phFiltered=window.PHARM_DATA.filter(function(r){
      var reg=phRegion(r);
      if(sido && reg[0]!==sido) return false;
      if(gungu && reg[1]!==gungu) return false;
      if(kind!=="" && r[8]!==parseInt(kind,10)) return false;
      if(kw){
        if(kwRegion){
          if(kwRegion.set){ if(!kwRegion.set[reg[0]+"|"+reg[1]]) return false; }
          else if(kwRegion.sido){ if(reg[0]!==kwRegion.sido) return false; if(kwRegion.rest && !kwTextMatch(r[0]+" "+r[1], kwRegion.rest)) return false; }
        }
        else if(!kwTextMatch(r[0]+" "+r[1], kw)) return false;
      }
      return true;
    });
    if(sort==="late"){ phFiltered.sort(function(a,b){ return b[9]-a[9]; }); }
    else if(sort==="name"){ phFiltered.sort(function(a,b){ return a[0]<b[0]?-1:(a[0]>b[0]?1:0); }); }
    renderPh();
  }
  function renderPh(){
    var total=phFiltered.length, pages=Math.max(1,Math.ceil(total/PAGE_SIZE));
    if(phPage>pages) phPage=pages;
    var start=(phPage-1)*PAGE_SIZE, slice=phFiltered.slice(start,start+PAGE_SIZE);
    phCountEl.innerHTML = total? ("총 <b>"+total.toLocaleString("ko-KR")+"</b>곳 중 "+(start+1)+"–"+Math.min(start+PAGE_SIZE,total)+"곳 표시") : "선택한 지역에 밤에 여는 약국이 없습니다. 다른 시·군·구를 골라 보세요.";
    phListEl.innerHTML = slice.length ? slice.map(pharmCard).join("") : "";
    phPgInfoEl.textContent = total? (phPage+" / "+pages+" 페이지") : "0 / 0 페이지";
    phPgPrevEl.disabled = phPage<=1;
    phPgNextEl.disabled = phPage>=pages;
  }
  function goPharmDirectory(sido,gungu){
    if(!window.PHARM_DATA){ gotoView("pharmacy"); return; }
    if(sido && window.PHARM_SIDO.indexOf(sido)>-1) phSidoEl.value=sido; else phSidoEl.value="";
    fillPhGungu(false);
    if(gungu) selectOrAdd(phGunguEl, gungu);
    phKwEl.value=""; phKindEl.value="";
    applyPh(true);
    gotoView("pharmacy");
  }
  if(window.PHARM_DATA && window.PHARM_SIDO && window.PHARM_GUNGU){
    var phCounts={};
    window.PHARM_GUNGU.forEach(function(g){ PH_PAIRS.push([window.PHARM_SIDO[g[0]], g[1]]); });
    window.PHARM_DATA.forEach(function(r){ var s=phRegion(r)[0]; phCounts[s]=(phCounts[s]||0)+1; });
    window.PHARM_SIDO.forEach(function(s){
      var o=document.createElement("option"); o.value=s; o.textContent=s+" ("+(phCounts[s]||0).toLocaleString("ko-KR")+"곳)"; phSidoEl.appendChild(o);
    });
    fillPhGungu(false);
    applyPh(true);
    phSidoEl.addEventListener("change",function(){ fillPhGungu(false); applyPh(true); });
    phGunguEl.addEventListener("change",function(){ applyPh(true); });
    phKindEl.addEventListener("change",function(){ applyPh(true); });
    phSortEl.addEventListener("change",function(){ applyPh(true); });
    document.getElementById("phSearch").addEventListener("click",function(){ applyPh(true); });
    phKwEl.addEventListener("keydown",function(e){ if(e.key==="Enter"){ e.preventDefault(); applyPh(true); } });
    document.getElementById("phReset").addEventListener("click",function(){
      phSidoEl.value=""; fillPhGungu(false); phGunguEl.value=""; phKwEl.value=""; phKindEl.value=""; phSortEl.value="region"; applyPh(true);
    });
    phPgPrevEl.addEventListener("click",function(){ if(phPage>1){ phPage--; renderPh(); document.getElementById("pharmacy").scrollIntoView({behavior:"instant",block:"start"}); } });
    phPgNextEl.addEventListener("click",function(){ phPage++; renderPh(); document.getElementById("pharmacy").scrollIntoView({behavior:"instant",block:"start"}); });
    document.querySelectorAll("#phRegionBody .viewbtn").forEach(function(b){
      b.addEventListener("click",function(){ goPharmDirectory(b.getAttribute("data-sido"),""); });
    });
  } else {
    phCountEl.textContent="약국 데이터를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.";
    phPgInfoEl.textContent=""; phPgPrevEl.disabled=true; phPgNextEl.disabled=true;
  }

  /* ===== dalbit directory (real data: /data.js) ===== */
  var dbPage=1, dbFiltered=[];
  var dbSidoEl=document.getElementById("dbSido"), dbGunguEl=document.getElementById("dbGungu"),
      dbKwEl=document.getElementById("dbKw"), dbKindEl=document.getElementById("dbKind"), dbSortEl=document.getElementById("dbSort"),
      dbCountEl=document.getElementById("dbCount"), dbListEl=document.getElementById("dbList"),
      dbPgInfoEl=document.getElementById("dbPgInfo"), dbPgPrevEl=document.getElementById("dbPgPrev"), dbPgNextEl=document.getElementById("dbPgNext");
  var DB_PAIRS=[];
  function dbRegion(r){ var g=window.DALBIT_GUNGU[r[2]]; return [window.DALBIT_SIDO[g[0]], g[1]]; }
  function fillDbGungu(keep){
    var sido=dbSidoEl.value, prev=keep?dbGunguEl.value:"";
    dbGunguEl.innerHTML='<option value="">전체</option>';
    var seen={};
    allRegionPairs().forEach(function(p){
      if(sido && p[0]!==sido) return;
      if(seen[p[1]]) return; seen[p[1]]=1;
      var o=document.createElement("option"); o.value=p[1]; o.textContent=p[1]; dbGunguEl.appendChild(o);
    });
    if(prev && seen[prev]) dbGunguEl.value=prev;
  }
  function dalbitCard(r){
    var reg=dbRegion(r);
    var badge = r[8]===1 ? '<span class="badge-late">취약지 *</span>' : '<span class="free">달빛어린이병원</span>';
    var top = r[4] ? '<span class="close">평일 '+esc(r[4])+'</span>' : '';
    var wd = r[4] ? r[4] : (r[11] || "");
    var hours='<div class="hours">'+hourRow("평일",wd)+hourRow("토요일",r[5])+hourRow("일요일",r[6])+hourRow("공휴일",r[7])+'</div>';
    var meta='<span>지역 <b>'+esc(reg[0])+' '+esc(reg[1])+'</b></span><span>E-Gen 명단 확인일 <b>2026-11-28</b></span>';
    var links="";
    if(r[3]) links+='<a href="tel:'+esc(r[3].replace(/[^0-9+]/g,""))+'">전화 '+esc(r[3])+'</a>';
    links+=naverMap(r[0], r[1], r[9], r[10]);
    return '<article class="lot"><div class="lot-top"><h3>'+esc(r[0])+'</h3>'+badge+top+'</div>'
      +'<p class="addr">'+esc(r[1])+'</p>'+hours
      +'<div class="lot-meta">'+meta+'</div><div class="lot-links">'+links+'</div></article>';
  }
  function applyDb(resetPage){
    if(resetPage) dbPage=1;
    var sido=dbSidoEl.value, gungu=dbGunguEl.value, kw=dbKwEl.value.trim(), kind=dbKindEl.value, sort=dbSortEl.value;
    var kwRegion = kw ? matchRegionKeyword(kw, window.DALBIT_SIDO, DB_PAIRS) : null;
    dbFiltered=window.DALBIT_DATA.filter(function(r){
      var reg=dbRegion(r);
      if(sido && reg[0]!==sido) return false;
      if(gungu && reg[1]!==gungu) return false;
      if(kind!=="" && r[8]!==parseInt(kind,10)) return false;
      if(kw){
        if(kwRegion){
          if(kwRegion.set){ if(!kwRegion.set[reg[0]+"|"+reg[1]]) return false; }
          else if(kwRegion.sido){ if(reg[0]!==kwRegion.sido) return false; if(kwRegion.rest && !kwTextMatch(r[0]+" "+r[1], kwRegion.rest)) return false; }
        }
        else if(!kwTextMatch(r[0]+" "+r[1], kw)) return false;
      }
      return true;
    });
    if(sort==="name"){ dbFiltered.sort(function(a,b){ return a[0]<b[0]?-1:(a[0]>b[0]?1:0); }); }
    renderDb();
  }
  function renderDb(){
    var total=dbFiltered.length, pages=Math.max(1,Math.ceil(total/PAGE_SIZE));
    if(dbPage>pages) dbPage=pages;
    var start=(dbPage-1)*PAGE_SIZE, slice=dbFiltered.slice(start,start+PAGE_SIZE);
    dbCountEl.innerHTML = total? ("총 <b>"+total.toLocaleString("ko-KR")+"</b>곳 중 "+(start+1)+"–"+Math.min(start+PAGE_SIZE,total)+"곳 표시") : "선택한 지역에 달빛어린이병원이 없습니다. 달빛어린이병원이 없는 시·군·구도 많으니 가까운 지역을 함께 확인해 보세요.";
    dbListEl.innerHTML = slice.length ? slice.map(dalbitCard).join("") : "";
    dbPgInfoEl.textContent = total? (dbPage+" / "+pages+" 페이지") : "0 / 0 페이지";
    dbPgPrevEl.disabled = dbPage<=1;
    dbPgNextEl.disabled = dbPage>=pages;
  }
  function goDalbitDirectory(sido,gungu){
    if(!window.DALBIT_DATA){ gotoView("dalbit"); return; }
    if(sido && window.DALBIT_SIDO.indexOf(sido)>-1) dbSidoEl.value=sido; else dbSidoEl.value="";
    fillDbGungu(false);
    if(gungu) selectOrAdd(dbGunguEl, gungu);
    dbKwEl.value=""; dbKindEl.value="";
    applyDb(true);
    gotoView("dalbit");
  }
  if(window.DALBIT_DATA && window.DALBIT_SIDO && window.DALBIT_GUNGU){
    var dbCounts={};
    window.DALBIT_GUNGU.forEach(function(g){ DB_PAIRS.push([window.DALBIT_SIDO[g[0]], g[1]]); });
    window.DALBIT_DATA.forEach(function(r){ var s=dbRegion(r)[0]; dbCounts[s]=(dbCounts[s]||0)+1; });
    window.DALBIT_SIDO.forEach(function(s){
      var o=document.createElement("option"); o.value=s; o.textContent=s+" ("+(dbCounts[s]||0).toLocaleString("ko-KR")+"곳)"; dbSidoEl.appendChild(o);
    });
    fillDbGungu(false);
    applyDb(true);
    dbSidoEl.addEventListener("change",function(){ fillDbGungu(false); applyDb(true); });
    dbGunguEl.addEventListener("change",function(){ applyDb(true); });
    dbKindEl.addEventListener("change",function(){ applyDb(true); });
    dbSortEl.addEventListener("change",function(){ applyDb(true); });
    document.getElementById("dbSearch").addEventListener("click",function(){ applyDb(true); });
    dbKwEl.addEventListener("keydown",function(e){ if(e.key==="Enter"){ e.preventDefault(); applyDb(true); } });
    document.getElementById("dbReset").addEventListener("click",function(){
      dbSidoEl.value=""; fillDbGungu(false); dbGunguEl.value=""; dbKwEl.value=""; dbKindEl.value=""; dbSortEl.value="region"; applyDb(true);
    });
    dbPgPrevEl.addEventListener("click",function(){ if(dbPage>1){ dbPage--; renderDb(); document.getElementById("dalbit").scrollIntoView({behavior:"instant",block:"start"}); } });
    dbPgNextEl.addEventListener("click",function(){ dbPage++; renderDb(); document.getElementById("dalbit").scrollIntoView({behavior:"instant",block:"start"}); });
    document.querySelectorAll("#dbRegionBody .viewbtn").forEach(function(b){
      b.addEventListener("click",function(){ goDalbitDirectory(b.getAttribute("data-sido"),""); });
    });
  } else {
    dbCountEl.textContent="달빛어린이병원 데이터를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.";
    dbPgInfoEl.textContent=""; dbPgPrevEl.disabled=true; dbPgNextEl.disabled=true;
  }

  /* ===== unified search (home search box) ===== */
  var srchQuery="", srchTab="parking", srchPage=1, srchItems=[];
  var SRCH_SIZE=10;
  var srchTitleEl=document.getElementById("srchTitle"), srchDescEl=document.getElementById("srchDesc"),
      srchTabsEl=document.getElementById("srchTabs"), srchCountEl=document.getElementById("srchCount"),
      srchListEl=document.getElementById("srchList"), srchInfoEl=document.getElementById("srchInfo"),
      srchPrevEl=document.getElementById("srchPrev"), srchNextEl=document.getElementById("srchNext");
  /* 지역은 타이핑 대신 시·도 → 시·군·구 선택으로도 좁힐 수 있다 */
  var srchSidoEl=document.getElementById("srchSido"), srchGunguEl=document.getElementById("srchGungu");
  var srchSido="", srchGungu="", srchRegionLike=false;
  function srchRegionOf(it){ return it.c==="parking" ? recRegion(it.r) : (it.c==="pharmacy" ? phRegion(it.r) : dbRegion(it.r)); }
  function fillSrchSido(){
    var seen={};
    [window.PARKING_SIDO, window.PHARM_SIDO, window.DALBIT_SIDO].forEach(function(arr){
      (arr||[]).forEach(function(s){
        if(seen[s]) return; seen[s]=1;
        var o=document.createElement("option"); o.value=s; o.textContent=s; srchSidoEl.appendChild(o);
      });
    });
  }
  function fillSrchGungu(){
    srchGunguEl.innerHTML='<option value="">전체</option>';
    var seen={};
    allRegionPairs().forEach(function(p){
      if(srchSido && p[0]!==srchSido) return;
      if(seen[p[1]]) return; seen[p[1]]=1;
      var o=document.createElement("option"); o.value=p[1]; o.textContent=p[1]; srchGunguEl.appendChild(o);
    });
    if(srchGungu && seen[srchGungu]) srchGunguEl.value=srchGungu; else srchGungu="";
  }
  var CAT_LABEL={ parking:"무료 공영주차장", pharmacy:"밤에 여는 약국", dalbit:"달빛어린이병원" };
  function kwFilterList(q, data, sidoList, pairs, regionOf, textOf){
    var kr = matchRegionKeyword(q, sidoList, pairs);
    return data.filter(function(r){
      if(kr){
        var reg=regionOf(r);
        if(kr.set) return !!kr.set[reg[0]+"|"+reg[1]];
        if(kr.sido) return reg[0]===kr.sido && (!kr.rest || kwTextMatch(textOf(r), kr.rest));
        return false;
      }
      return kwTextMatch(textOf(r), q);
    });
  }
  function buildSearch(q){
    srchItems=[];
    srchRegionLike=/(시|군|구|도)$/.test(q.split(/\s+/).pop());
    if(window.PARKING_DATA){
      kwFilterList(q, window.PARKING_DATA, window.PARKING_SIDO, REGION_PAIRS, recRegion, function(r){ return r[0]+" "+(r[1]||"")+" "+(r[2]||""); })
        .forEach(function(r){ srchItems.push({c:"parking", r:r}); });
    }
    if(window.PHARM_DATA){
      kwFilterList(q, window.PHARM_DATA, window.PHARM_SIDO, PH_PAIRS, phRegion, function(r){ return r[0]+" "+r[1]; })
        .forEach(function(r){ srchItems.push({c:"pharmacy", r:r}); });
    }
    if(window.DALBIT_DATA){
      kwFilterList(q, window.DALBIT_DATA, window.DALBIT_SIDO, DB_PAIRS, dbRegion, function(r){ return r[0]+" "+r[1]; })
        .forEach(function(r){ srchItems.push({c:"dalbit", r:r}); });
    }
  }
  function cardOf(item){
    if(item.c==="parking") return parkingCard(item.r);
    if(item.c==="pharmacy") return pharmCard(item.r);
    return dalbitCard(item.r);
  }
  function renderSearch(){
    if(!srchQuery){
      srchTitleEl.textContent="검색 결과";
      srchDescEl.textContent="검색 결과는 카테고리 탭별로 나뉘어, 한 번에 한 카테고리씩 보여줍니다.";
      srchTabsEl.innerHTML=""; srchListEl.innerHTML="";
      srchCountEl.textContent="위 검색창에 지역이나 시설 이름을 입력하세요.";
      srchInfoEl.textContent=""; srchPrevEl.disabled=true; srchNextEl.disabled=true;
      return;
    }
    srchTitleEl.textContent="“"+srchQuery+"” 검색 결과";
    var visItems=srchItems.filter(function(it){
      if(!srchSido && !srchGungu) return true;
      var reg=srchRegionOf(it);
      if(srchSido && reg[0]!==srchSido) return false;
      if(srchGungu && reg[1]!==srchGungu) return false;
      return true;
    });
    var counts={ parking:0, pharmacy:0, dalbit:0 };
    visItems.forEach(function(it){ counts[it.c]++; });
    srchDescEl.textContent = !srchItems.length
      ? "검색 결과가 없습니다. 지역 이름(예: 분당, 해운대구)이나 시설 이름으로 다시 검색해 보세요."
      : (!visItems.length
        ? "선택한 지역에서는 검색 결과가 없습니다. 지역 선택을 바꾸거나 초기화해 보세요."
        : "무료 공영주차장 "+counts.parking.toLocaleString("ko-KR")+"곳 · 밤에 여는 약국 "+counts.pharmacy.toLocaleString("ko-KR")+"곳 · 달빛어린이병원 "+counts.dalbit.toLocaleString("ko-KR")+"곳이 검색됐습니다.");
    var tabs=[["parking","주차장"],["pharmacy","약국"],["dalbit","달빛어린이병원"]];
    srchTabsEl.innerHTML=tabs.map(function(t){
      return '<button type="button" class="stab'+(srchTab===t[0]?" on":"")+'" data-tab="'+t[0]+'" role="tab" aria-selected="'+(srchTab===t[0])+'">'+t[1]+'<span class="n">'+counts[t[0]].toLocaleString("ko-KR")+'</span></button>';
    }).join("");
    srchTabsEl.querySelectorAll(".stab").forEach(function(b){
      b.addEventListener("click",function(){ srchTab=b.getAttribute("data-tab"); srchPage=1; renderSearch(); });
    });
    var filtered = visItems.filter(function(it){ return it.c===srchTab; });
    var total=filtered.length, pages=Math.max(1,Math.ceil(total/SRCH_SIZE));
    if(srchPage>pages) srchPage=pages;
    var start=(srchPage-1)*SRCH_SIZE, slice=filtered.slice(start,start+SRCH_SIZE);
    srchCountEl.innerHTML = total? ("총 <b>"+total.toLocaleString("ko-KR")+"</b>곳 중 "+(start+1)+"–"+Math.min(start+SRCH_SIZE,total)+"곳 표시") : ((srchTab==="parking" && srchRegionLike) ? "총 <b>0</b>건 — 이 지역에는 무료 공영주차장이 없습니다." : "이 카테고리에는 검색 결과가 없습니다. 위 탭에서 다른 카테고리를 확인해 보세요.");
    srchListEl.innerHTML = slice.map(function(it){
      return '<div><p class="srch-label">'+CAT_LABEL[it.c]+'</p>'+cardOf(it)+'</div>';
    }).join("");
    srchInfoEl.textContent = total? (srchPage+" / "+pages+" 페이지") : "0 / 0 페이지";
    srchPrevEl.disabled = srchPage<=1;
    srchNextEl.disabled = srchPage>=pages;
  }
  function runSearch(q){
    q=(q||"").trim();
    if(!q) return;
    srchQuery=q; srchPage=1;
    document.getElementById("gq2").value=q;
    srchSido=""; srchGungu=""; srchSidoEl.value=""; fillSrchGungu();
    buildSearch(q);
    /* 결과는 카테고리별로 나눠서, 한 번에 한 카테고리만 보여준다 (기본: 결과가 있는 첫 카테고리) */
    srchTab="parking";
    ["parking","pharmacy","dalbit"].some(function(c){
      if(srchItems.some(function(it){ return it.c===c; })){ srchTab=c; return true; }
      return false;
    });
    renderSearch();
    gotoView("search");
  }
  document.getElementById("gform").addEventListener("submit",function(e){ e.preventDefault(); runSearch(document.getElementById("gq").value); });
  document.getElementById("gform2").addEventListener("submit",function(e){ e.preventDefault(); runSearch(document.getElementById("gq2").value); });
  srchPrevEl.addEventListener("click",function(){ if(srchPage>1){ srchPage--; renderSearch(); document.getElementById("searchView").scrollIntoView({behavior:"instant",block:"start"}); } });
  srchNextEl.addEventListener("click",function(){ srchPage++; renderSearch(); document.getElementById("searchView").scrollIntoView({behavior:"instant",block:"start"}); });
  srchSidoEl.addEventListener("change",function(){ srchSido=srchSidoEl.value; srchGungu=""; fillSrchGungu(); srchPage=1; renderSearch(); });
  srchGunguEl.addEventListener("change",function(){ srchGungu=srchGunguEl.value; srchPage=1; renderSearch(); });
  document.getElementById("srchRegionReset").addEventListener("click",function(){ srchSido=""; srchGungu=""; srchSidoEl.value=""; fillSrchGungu(); srchPage=1; renderSearch(); });
  fillSrchSido(); fillSrchGungu();
  /* 세 카테고리 데이터가 모두 준비된 뒤, 각 목록의 시·군·구 드롭다운도 통합 목록으로 다시 채운다 */
  fillDirGungu(true); fillPhGungu(true); fillDbGungu(true);

  /* initial route: 정적 페이지(/parking/seoul/jung/ 등)는 경로에서 지역을 읽어 바로 그 지역 목록을 그린다 */
  function pathSegs(){
    var out=location.pathname.replace(/\/+$/,"").split("/").filter(function(x){return x;});
    return out.map(function(x){ try{ return decodeURIComponent(x); }catch(e){ return x; } });
  }
  function applyPathRoute(){
    /* 정적 페이지는 <body data-page="parking" data-sido="..." data-gungu="..."> 로 자기 지역을 알려 준다 */
    var b=document.body, cat=b?b.getAttribute("data-page"):null;
    var sido=b?(b.getAttribute("data-sido")||""):"";
    var gungu=b?(b.getAttribute("data-gungu")||""):"";
    if(cat!=="parking" && cat!=="pharmacy" && cat!=="dalbit"){
      var s=pathSegs();
      cat=(s.length && (s[0]==="parking"||s[0]==="pharmacy"||s[0]==="dalbit")) ? s[0] : "";
      sido=""; gungu="";
    }
    if(!cat) return false;
    var SIDO={parking:window.PARKING_SIDO,pharmacy:window.PHARM_SIDO,dalbit:window.DALBIT_SIDO}[cat];
    if(sido && SIDO && SIDO.indexOf(sido)===-1) sido="";
    if(cat==="parking") goDirectory(sido,gungu);
    else if(cat==="pharmacy") goPharmDirectory(sido,gungu);
    else goDalbitDirectory(sido,gungu);
    return true;
  }
  renderSearch();
  if(!applyPathRoute()) showView(currentRoute());
})();
