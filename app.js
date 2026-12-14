const $ = (s) => document.querySelector(s);
const state = { seeds: [], list: [], cur: null, tab: "onb", live: null };

const fmt = (n) => n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(0) + "K" : "" + (n || 0);
const money = (n) => "$" + fmt(n);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Normalize pipeline live.json shape to seed shape; keep est_* + rank extras.
const norm = (x) => x.est_dl_mo != null ? { trackId: x.trackId, trackName: x.name, sellerName: x.seller,
  primaryGenreName: x.genre, price: x.price || 0, averageUserRating: x.rating || 0,
  userRatingCount: x.rating_count || 0, rank: x.rank, chart: x.chart, rc_velocity: x.rc_velocity,
  est_rev_mo: x.est_rev_mo, est_dl_mo: x.est_dl_mo, updated_ts: x.updated_ts, _est: true,
  screenshots: x.screenshots || [], keywords: x.keywords || [], description: x.description || "" } : x;
const est = (a) => a._est ? { rev: a.est_rev_mo, dl: a.est_dl_mo } : demoEstimate(a);
const estTag = (a) => a._est ? "est." : "demo";

function setStatus(html) { $("#status").innerHTML = html; }
function statusLine(n, src) { return `${n} app(s) · ${src}`; }

function sortList(list) {
  const k = $("#sort").value;
  const key = { rev: a => est(a).rev, dl: a => est(a).dl, rating: a => a.averageUserRating || 0,
    vel: a => a.rc_velocity == null ? -1 : a.rc_velocity }[k];
  return [...list].sort((a, b) => key(b) - key(a));
}

function render(deal) {
  // deal: rows were just loaded, searched, filtered or re-sorted, so they
  // rise into rank order once. Selecting a row re-renders without it.
  $("#rows").classList.toggle("deal", deal === true);
  const genre = $("#genre").value;
  const list = sortList(state.list.filter(a => !genre || a.primaryGenreName === genre));
  $("#rows").innerHTML = list.map(a => {
    const e = est(a);
    const rk = a.rank ? `<span class="rank">#${a.rank}</span> ` : "";
    const vel = a.rc_velocity > 0 ? " ▲" : "";
    return `<tr data-id="${a.trackId}"${state.cur && state.cur.trackId === a.trackId ? ' class="sel"' : ""}>` +
      `<td>${rk}<b>${esc(a.trackName)}</b><br><span class="mut">${esc(a.sellerName)}</span></td>` +
      `<td>${esc(a.primaryGenreName)}</td><td>${money(e.rev)}/mo <span class="mut">${estTag(a)}</span></td>` +
      `<td>${fmt(e.dl)}/mo${vel}</td>` +
      `<td>${a.averageUserRating ? "★ " + a.averageUserRating.toFixed(1) : "—"}</td></tr>`;
  }).join("") || `<tr><td colspan="5"><div class="empty">No apps match. Try a different search or clear the genre filter.</div></td></tr>`;
  document.querySelectorAll("tr[data-id]").forEach(tr => tr.onclick = () => show(+tr.dataset.id));
}

function refreshGenres() {
  const sel = $("#genre"), cur = sel.value;
  const genres = [...new Set(state.list.map(a => a.primaryGenreName).filter(Boolean))].sort();
  sel.innerHTML = `<option value="">All genres</option>` + genres.map(g => `<option${g === cur ? " selected" : ""}>${esc(g)}</option>`).join("");
}

async function doSearch(q) {
  q = (q ?? $("#q").value).trim();
  if (!q) {
    state.list = state.seeds; refreshGenres(); render(true);
    setStatus(statusLine(state.seeds.length, state.live || "seed demo"));
    return;
  }
  setStatus(`<span class="spin"></span>Searching live App Store + local data...`);
  let live = [], offline = false;
  try {
    const r = await fetch("https://itunes.apple.com/search?term=" + encodeURIComponent(q) + "&entity=software&limit=12");
    if (!r.ok) throw new Error("http " + r.status);
    const j = await r.json();
    live = (j.results || []).map(x => ({ trackId: x.trackId, trackName: x.trackName, sellerName: x.sellerName, primaryGenreName: x.primaryGenreName, price: x.price || 0, averageUserRating: x.averageUserRating || 0, userRatingCount: x.userRatingCount || 0, releaseDate: x.releaseDate }));
  } catch { offline = true; }
  const ql = q.toLowerCase();
  const base = state.seeds.filter(a => (a.trackName + " " + a.sellerName + " " + a.primaryGenreName).toLowerCase().includes(ql));
  const seen = new Set(), merged = [];
  for (const a of [...live, ...base]) if (!seen.has(a.trackId)) { seen.add(a.trackId); merged.push(a); }
  state.list = merged;
  refreshGenres(); render(true);
  if (offline) setStatus(`Live search unreachable — ${statusLine(merged.length, state.live || "seed demo")}.`);
  else if (!merged.length) setStatus(`No results for “${esc(q)}”. Try another term.`);
  else setStatus(statusLine(merged.length, `live App Store + ${state.live || "seed demo"}`));
}

async function show(id) {
  $("#detail").innerHTML = `<div class="card"><span class="spin"></span>Loading app…</div>`;
  let a = state.list.find(x => x.trackId === id) || state.seeds.find(x => x.trackId === id);
  if (!a) {
    try {
      const r = await fetch("https://itunes.apple.com/lookup?id=" + id);
      const j = await r.json(); const x = j.results[0];
      a = { trackId: x.trackId, trackName: x.trackName, sellerName: x.sellerName, primaryGenreName: x.primaryGenreName, price: x.price || 0, averageUserRating: x.averageUserRating || 0, userRatingCount: x.userRatingCount || 0, releaseDate: x.releaseDate };
    } catch {
      $("#detail").innerHTML = `<div class="card empty">Couldn't load this app. You're likely offline — try again.</div>`;
      return;
    }
  }
  state.cur = a;
  const e = est(a), tag = estTag(a);
  const rankLine = a.rank ? ` · #${a.rank} ${esc(a.chart || "")}` : "";
  const velLine = a.rc_velocity > 0 ? ` · ▲${a.rc_velocity}/day ratings` : "";
  $("#detail").innerHTML = `<div class="card"><h2>${esc(a.trackName)}</h2>
    <p class="mut">${esc(a.sellerName)} · ${esc(a.primaryGenreName)} · ${a.price ? "$" + a.price : "Free"} · ★ ${(a.averageUserRating || 0).toFixed(1)} (${fmt(a.userRatingCount || 0)} ratings)${rankLine}${velLine}</p>
    <div class="warn">${a._est ? "Pipeline estimate (rank+velocity v1) — directional, not exact." : "Demo estimate — not real data. Formula: ratings × rating × price factor."}</div>
    <div class="grid"><div class="card"><b>Revenue (${tag})</b><br>${money(e.rev)}/mo</div><div class="card"><b>Downloads (${tag})</b><br>${fmt(e.dl)}/mo</div></div>
    <div class="tabs">${["ads", "viral", "kw", "onb"].map(t => `<button data-t="${t}"${t === state.tab ? ' class="on"' : ""}>${{ ads: "Ads", viral: "Viral", kw: "Keywords", onb: "Onboarding" }[t]}</button>`).join("")}</div>
    <div id="tab"></div></div>`;
  document.querySelectorAll(".tabs button").forEach(b => b.onclick = () => {
    state.tab = b.dataset.t;
    document.querySelectorAll(".tabs button").forEach(x => x.classList.toggle("on", x === b));
    renderTab();
  });
  renderTab();
  render();
  const p = new URLSearchParams(location.search);
  p.set("id", String(id));
  history.replaceState(null, "", "?" + p.toString());
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  $("#detail").scrollIntoView({ behavior: calm ? "auto" : "smooth" });
}

function renderTab() {
  const a = state.cur; if (!a) return;
  const t = state.tab;
  if (t === "ads") $("#tab").innerHTML = `<div class="empty">No ad library data. Production source: Meta Ad Library (token required).</div>`;
  if (t === "viral") $("#tab").innerHTML = `<div class="empty">No videos tracked. Production source: YouTube Data API.</div>`;
  if (t === "kw") {
    const kws = a.keywords || [];
    $("#tab").innerHTML = kws.length
      ? `<p class="mut">From title/genre. Not ranked search volume.</p><div class="card">${kws.map(esc).join(", ")}</div>`
      : `<div class="empty">No keywords for this app.</div>`;
  }
  if (t === "onb") {
    const shots = (a.screenshots || []).filter(u => String(u).startsWith("https://"));
    $("#tab").innerHTML = shots.length
      ? `<p class="mut">App Store screenshots (Apple lookup).</p>` + shots.map(u => `<img class="shot" src="${esc(u)}" alt="">`).join("")
      : `<div class="empty">No screenshots in lookup.</div>`;
  }
}

async function load() {
  let live = null;
  try {
    const r = await fetch("data/live.json");
    if (r.ok) { const j = await r.json(); if (j.length) live = j.map(norm); }
  } catch { /* no pipeline data yet */ }
  try {
    const r = await fetch("seed.json");
    state.seeds = live || (r.ok ? await r.json() : []);
  } catch { state.seeds = live || []; }
  if (!state.seeds.length) setStatus(`Couldn't load data — serve over http (python3 -m http.server).`);
  else {
    const newest = Math.max(...state.seeds.map(a => a.updated_ts || 0));
    state.live = live ? `Live pipeline data · updated ${Math.max(0, Math.round((Date.now() / 1000 - newest) / 3600))}h ago` : "seed demo";
    setStatus(statusLine(state.seeds.length, state.live));
  }
  state.list = state.seeds;
  refreshGenres(); render(true);
  const p = new URLSearchParams(location.search);
  const q = p.get("q");
  const id = p.get("id");
  if (q) { $("#q").value = q; await doSearch(q); }
  if (id) show(+id);
}

$("#go").onclick = () => doSearch();
$("#q").addEventListener("keydown", e => { if (e.key === "Enter") doSearch(); });
$("#genre").onchange = () => render(true);
$("#sort").onchange = () => render(true);
load();

;(() => {
  'use strict'
  const cfg = {"id": "chartspur", "target": ".hero .rank-study", "replace": true, "control": "skyline"}
  if (!window.matchMedia || !window.ResizeObserver || !window.IntersectionObserver) return
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  if (navigator.connection?.saveData) return
  const {PI, cos, sin, abs, min, max, pow, exp, sqrt, floor} = Math
  const tau = 2*PI, fract = v => v-floor(v), hash = i => fract(sin(123.456*i+56.78)*13758.124)
  const sat = v => max(0,min(1,v)), smooth = v => (v=sat(v),v*v*(3-2*v))
  const mix = (a,b,f) => a+(b-a)*f
  function mount(el) {
    const host = cfg.inside ? el : el.parentElement
    if (!host || host.querySelector('[data-kinetic="'+cfg.id+'"]')) return
    const canvas = document.createElement('canvas')
    const c = canvas.getContext('2d')
    if (!c) return
    const {style} = canvas
    canvas.dataset.kinetic = cfg.id
    canvas.setAttribute('aria-hidden','true')
    if (getComputedStyle(host).position === 'static') host.style.position='relative'
    Object.assign(style,{position:'absolute',display:'block',pointerEvents:'none',margin:'0',maxWidth:'none',maxHeight:'none',zIndex:cfg.z||'1'})
    host.append(canvas)
    let w=0,h=0,mouseX=0,mouseY=0,mx=0,my=0,elapsed=0,old=0,frame=0,visible=false,paused=false
    const stop = new AbortController(), opt = {signal:stop.signal,passive:true}
    const button = cfg.control && document.createElement('button')
    const link = cfg.link && document.querySelector(cfg.link)
    const duration = button || link ? Infinity : 4.85
    const visibility=el.style.visibility
    function ink(fill,stroke,width=1) {
      if (fill) { c.fillStyle=fill; c.fill() }
      if (stroke) { c.strokeStyle=stroke; c.lineWidth=width; c.stroke() }
    }
    function dot(x,y,r,color,ry=r,rot=0) {
      c.beginPath(); c.ellipse(x,y,max(0,r),max(0,ry),rot,0,tau); ink(color)
    }
    function path(points,stroke,width=1,fill=null) {
      c.beginPath()
      for (const p of points) c.lineTo(p[0],p[1])
      if (fill) c.closePath()
      ink(fill,stroke,width)
    }
    function grad(x,y,X,Y,...colors) {
      const g=c.createLinearGradient(x,y,X,Y)
      colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color))
      return g
    }
    function glow(x,y,r,color) {
      const g=c.createRadialGradient(x,y,0,x,y,r)
      g.addColorStop(0,color); g.addColorStop(1,color.slice(0,7)+'00')
      dot(x,y,r,g)
    }
    function spark(x,y,r,color) {
      c.save(); c.translate(x,y)
      path([[0,-r],[r*.13,-r*.12],[r*.75,0],[r*.13,r*.12],[0,r],[-r*.13,r*.12],[-r*.75,0],[-r*.13,-r*.12]],null,1,color)
      c.restore()
    }
    function paint(t) {
      c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0)
      c.clearRect(0,0,w,h)
      c.save()
      c.lineCap='round'; c.lineJoin='round'
      // A rolling isometric skyline. No axes or prices from the real chart.
      c.translate(w*.51,h*.56); c.scale(min(w,h)/215,min(w,h)/215)
      const top=[]
      for(let j=4;j>=0;j--) for(let i=0;i<9;i++){
        const x=i*15+j*12-84,y=70-i*4-j*10
        const p=.62*i-.93*j-t*2.55+2*mx
        const H=(28+9*i+20*sin(p)+8*cos(p*.7))*(.89-.07*j)
        const a=[x,y-H],b=[x+13,y-H-3.5],d=[x-9,y-H-6.5],e=[x+4,y-H-10]
        const pulse=cos(p)>.77
        path([a,b,[x+13,y-3.5],[x,y]],null,1,grad(x,y-H,x,y,pulse?'#58ffd2':'#11cfa2','#057566','#043a39'))
        path([a,d,[x-9,y-6.5],[x,y]],null,1,'#076053')
        path([d,e,b,a],'#172f28',.5,pulse?'#edffbb':'#7cfed4')
        if(j===0) top.push([x+3,y-H-12])
      }
      path(top,'#ddffac',1.5)
      const n=fract(t*.3)*7.999, i=floor(n), x=mix(top[i][0],top[i+1][0],fract(n)),y=mix(top[i][1],top[i+1][1],fract(n))
      glow(x,y,22,'#92ffbeb0');dot(x,y,3,'#fff')
      c.restore()
    }
    function tick(now) {
      frame=0
      if (!visible || paused || document.hidden || reduced.matches || !canvas.isConnected || !w || !h) return
      if (!old || now-old>=1000/36) {
        elapsed=min(duration,elapsed+(old?min(65,now-old)/1000:0))
        old=now
        mx=mix(mx,mouseX,.12); my=mix(my,mouseY,.12)
        paint(elapsed)
      }
      if (elapsed<duration) frame=requestAnimationFrame(tick)
    }
    function wake() {
      if (frame) cancelAnimationFrame(frame)
      frame=old=0
      if (visible && !paused && !document.hidden && !reduced.matches && elapsed<duration) frame=requestAnimationFrame(tick)
    }
    function layout() {
      const a=el.getBoundingClientRect(), b=host.getBoundingClientRect()
      let x=a.left-b.left-host.clientLeft,y=a.top-b.top-host.clientTop
      w=a.width;h=a.height
      const phone=innerWidth<760

      const off=reduced.matches || w<2 || h<2
      if (button) button.style.display=off?'none':'grid'
      style.display=off?'none':'block'
      if (off) { if (cfg.replace) el.style.visibility=visibility; wake(); return }
      style.left=x+'px'; style.top=y+'px'; style.width=w+'px'; style.height=h+'px'
      const dpr=min(devicePixelRatio||1,2,sqrt(1600000/(w*h)))
      canvas.width=Math.round(w*dpr); canvas.height=Math.round(h*dpr)
      paint(elapsed)
      if (cfg.replace) el.style.visibility='hidden'
      if (button) {
        button.style.left=(x+w-37)+'px'; button.style.top=(y+h-37)+'px'
      }
      wake()
    }
    if (button) {
      button.type='button'
      Object.assign(button.style,{position:'absolute',placeItems:'center',zIndex:'4',width:'32px',minWidth:'32px',height:'32px',minHeight:'32px',borderRadius:'50%',padding:'0',margin:'0',border:'1px solid #aaa6',background:'#131518c9',color:'#fff',font:'bold 12px/1 system-ui',letterSpacing:'0',cursor:'pointer',pointerEvents:'auto'})
      function label() {
        button.textContent=paused?'▶':'Ⅱ'
        button.title=(paused?'Play ':'Pause ')+cfg.control
        button.setAttribute('aria-label',button.title)
      }
      label()
      button.addEventListener('click',()=>{paused=!paused;label();wake()},opt)
      host.append(button)
    }
    if (link) {
      const follow=()=>{ paused=link.getAttribute('aria-pressed')==='true'; wake() }
      link.addEventListener('click',()=>requestAnimationFrame(follow),opt)
      follow()
    }
    function replay() {
      if (!button && !link && !reduced.matches && elapsed>=duration) { elapsed=0; wake() }
    }
    host.addEventListener('pointerenter',replay,opt)
    host.addEventListener('pointerdown',replay,opt)
    window.addEventListener('pointermove',e=>{
      if (!visible || paused || reduced.matches || elapsed>=duration) return
      const a=canvas.getBoundingClientRect()
      mouseX=sat((e.clientX-a.left)/w)*2-1; mouseY=sat((e.clientY-a.top)/h)*2-1
    },opt)

    const io=new IntersectionObserver(entries=>{visible=entries[entries.length-1].isIntersecting;wake()})
    const ro=new ResizeObserver(layout)
    io.observe(canvas); ro.observe(host); if(host!==el) ro.observe(el)
    window.addEventListener('resize',layout,opt)
    window.addEventListener('load',layout,opt)
    document.addEventListener('visibilitychange',wake,opt)
    reduced.addEventListener('change',layout,opt)
    layout()
    return () => {
      stop.abort(); io.disconnect();ro.disconnect();cancelAnimationFrame(frame)
      canvas.remove(); if(button) button.remove()
      if(cfg.replace) el.style.visibility=visibility
    }
  }
  let current, unmount
  function find() {
    const target=document.querySelector(cfg.target)
    if (target===current && (!current || current.isConnected && document.querySelector('[data-kinetic="'+cfg.id+'"]'))) return
    if (unmount) unmount()
    current=target; unmount=target && mount(target)
  }
  function init() {
    find()
    if (cfg.dynamic) new MutationObserver(()=>{if (!current?.isConnected || !document.querySelector('[data-kinetic="'+cfg.id+'"]')) find()}).observe(document.body,{childList:true,subtree:true})
  }
  if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',init,{once:true})
  else init()
})()
