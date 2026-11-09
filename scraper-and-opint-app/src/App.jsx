import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  "https://mrlltcvcmokkcaigglhr.supabase.co",
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1ybGx0Y3ZjbW9ra2NhaWdnbGhyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI3MjQ4MDUsImV4cCI6MjA4ODMwMDgwNX0.AI_AKk_2RW8IPiz4igZ_QMiiwK-Ros6-sQD20IsxgLE"
);

const GLOBAL_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;500;600;700&family=Sora:wght@300;400;500;600;700&display=swap');
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #f5f4f0; font-family: 'Sora', sans-serif; }
  ::-webkit-scrollbar { width: 3px; }
  ::-webkit-scrollbar-thumb { background: #ccc; border-radius: 3px; }
  input, select, button { font-family: 'Sora', sans-serif; }
  select { appearance: none; -webkit-appearance: none; }
  @keyframes fadeUp { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }
  @keyframes fadeIn { from { opacity:0; } to { opacity:1; } }
  .fade-up { animation: fadeUp 0.4s ease both; }
  .fade-in { animation: fadeIn 0.3s ease both; }
  .row-hover:hover { background: #f9f8f5 !important; }
  .btn-hover:hover { opacity: 0.88; }
  .nav-link:hover { color: #111 !important; }
  .mapboxgl-popup-content { font-family: 'Sora', sans-serif !important; padding: 12px 14px !important; border-radius: 6px !important; font-size: 12px !important; max-width: 220px !important; }
  .mapboxgl-popup-tip { display: none; }
`;

const CAT = {
  medical:       { label:"Medical Clinic",      color:"#1558a8", light:"#ebf2fb", icon:"🏥" },
  dental:        { label:"Dental",              color:"#5c35b0", light:"#f0ebfb", icon:"🦷" },
  restaurant:    { label:"Restaurant",          color:"#b83c10", light:"#fdf0ec", icon:"🍽️" },
  salon:         { label:"Salon & Beauty",      color:"#a81560", light:"#fdeef6", icon:"💅" },
  fitness:       { label:"Fitness & Wellness",  color:"#0a6640", light:"#eaf6f0", icon:"💪" },
  childcare:     { label:"Childcare",           color:"#9a3d08", light:"#fdf4ec", icon:"🧒" },
  pharmacy:      { label:"Pharmacy",            color:"#0a5e7a", light:"#e8f5fa", icon:"💊" },
  veterinary:    { label:"Veterinary",          color:"#3a6018", light:"#eef5e8", icon:"🐾" },
  entertainment: { label:"Entertainment & Bar", color:"#7a225c", light:"#f8edf5", icon:"🎵" },
  auto:          { label:"Auto & Automotive",   color:"#374151", light:"#f3f4f6", icon:"🚗" },
  financial:     { label:"Financial Services",  color:"#1e3a5f", light:"#e8eef6", icon:"🏦" },
  hotel:         { label:"Hotel & Hospitality", color:"#744210", light:"#fdf6ec", icon:"🏨" },
  industrial:    { label:"Industrial & Warehouse",color:"#52525b",light:"#f4f4f5",icon:"🏭" },
  legal:         { label:"Legal & Professional",color:"#1f2937", light:"#f1f2f4", icon:"⚖️" },
  retail:        { label:"Retail",              color:"#555",    light:"#f5f5f5", icon:"🏪" },
  office:        { label:"Office",              color:"#334155", light:"#eef2f6", icon:"🏢" },
  education:     { label:"Education",           color:"#1d4ed8", light:"#ebf1fd", icon:"🎓" },
  worship:       { label:"Place of Worship",    color:"#6b4f1d", light:"#f7f1e6", icon:"🕍" },
  other:         { label:"Other",               color:"#6b7280", light:"#f3f4f6", icon:"📍" },
};

function normalisePermit(p) {
  const stage = p.stage || ((p.status || "").toLowerCase().includes("licen") ? "issued" : "applied");
  const status = ["issued","building","completed"].includes(stage) ? "licenced" : "pending";
  return {
    id:      p.id,
    city:    p.city,
    address: p.address,
    hood:    p.neighbourhood || "",
    lat:     parseFloat(p.lat) || null,
    lng:     parseFloat(p.lng) || null,
    desc:    p.description || "",
    applied: p.application_date || null,  // null if no application date
    issued:  p.issued_date,
    licence: p.licence_date,
    status,
    cat:     p.category || "retail",
    signal:  p.signal || 50,
    stage,
    reasons: Array.isArray(p.signal_reasons) ? p.signal_reasons : [],
    currentUse:  p.current_use || "",
    proposedUse: p.proposed_use || "",
    changeOfUse: !!p.change_of_use,
    cost:    p.est_cost || null,
    sqft:    p.sqft || 0,
    locked:  false,
  };
}

function usePermits() {
  const [permits, setPermits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(null);
  const [lastSync,setLastSync]= useState(null);

  useEffect(() => {
    let channel;
    async function load() {
      setLoading(true);
      try {
        let all = [];
        let from = 0;
        while(true) {
          const { data, error } = await supabase
            .from("permits")
            .select("id,city,address,neighbourhood,lat,lng,description,application_date,issued_date,licence_date,status,stage,category,signal,signal_reasons,sqft,current_use,proposed_use,change_of_use,est_cost")
            .order("signal", { ascending: false })
            .range(from, from + 999);
          if (error) throw error;
          if (!data || data.length === 0) break;
          all = [...all, ...data];
          if (data.length < 1000) break;
          from += 1000;
          if (from >= 25000) break;
        }
        setPermits(all.map(normalisePermit));
        setLastSync(new Date());
      } catch (e) {
        setError(e.message);
      }
      setLoading(false);
    }
    load();
    channel = supabase.channel("permits-changes")
      .on("postgres_changes", { event: "*", schema: "public", table: "permits" }, (payload) => {
        if (payload.eventType === "INSERT") setPermits(prev => [normalisePermit(payload.new), ...prev]);
        if (payload.eventType === "UPDATE") setPermits(prev => prev.map(p => p.id === payload.new.id ? normalisePermit(payload.new) : p));
        setLastSync(new Date());
      }).subscribe();
    return () => { if (channel) supabase.removeChannel(channel); };
  }, []);

  return { permits, loading, error, lastSync };
}

const CITIES = ["All Cities","Toronto"];
const days = (d1,d2) => d1&&d2 ? Math.round((new Date(d2)-new Date(d1))/86400000) : null;
const fmt = d => { if(!d) return "—"; try { const [y,m,dd]=d.split("-"); return `${["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][+m-1]} ${+dd}, ${y}`; } catch { return d; } };
const GTA_MEDIAN = 87;

function Pill({label, color, light}){
  return <span style={{display:"inline-block",fontSize:10,fontWeight:600,color,background:light,padding:"2px 8px",borderRadius:3,whiteSpace:"nowrap"}}>{label}</span>;
}

function SignalBar({v}){
  const color = v>=85?"#0a6640":v>=65?"#9a3d08":"#b83c10";
  return (
    <div style={{display:"flex",alignItems:"center",gap:7}}>
      <div style={{width:52,height:3,background:"#e5e4de",borderRadius:2,overflow:"hidden"}}>
        <div style={{width:`${v}%`,height:"100%",background:color,borderRadius:2}}/>
      </div>
      <span style={{fontSize:11,fontFamily:"'Courier New',monospace",color,fontWeight:700,minWidth:20}}>{v}</span>
    </div>
  );
}

// ─── INTERACTIVE LEAFLET MAP ─────────────────────────────────────────────────
function InteractiveMap({ permits, selectedId, onSelect }) {
  const mapRef = useRef(null);
  const mapInstance = useRef(null);
  const markersRef = useRef([]);
  const [ready, setReady] = useState(false);

  const CITY_CENTERS = {
    "Toronto":   [43.670, -79.380],
    "Vancouver": [49.246, -123.116],
    "Calgary":   [51.044, -114.071],
    "Edmonton":  [53.546, -113.491],
    "Winnipeg":  [49.895, -97.138],
    "Ottawa":    [45.421, -75.697],
    "Saskatoon": [52.133, -106.669],
    "Kitchener": [43.450, -80.493],
  };

  // Load Leaflet scripts once
  useEffect(() => {
    if (window.L) { setReady(true); return; }
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
    document.head.appendChild(link);
    const script = document.createElement("script");
    script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    script.onload = () => setReady(true);
    document.head.appendChild(script);
  }, []);

  // Init map once Leaflet is ready
  useEffect(() => {
    if (!ready || mapInstance.current) return;
    const map = window.L.map(mapRef.current, { center: [43.70, -79.40], zoom: 11, zoomControl: true });
    window.L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
      attribution: "© OpenStreetMap © CARTO", maxZoom: 19
    }).addTo(map);
    mapInstance.current = map;
    window._leafletMap = map;
  }, [ready]);

  // Update markers when permits change
  useEffect(() => {
    if (!ready || !mapInstance.current) return;
    const map = mapInstance.current;

    // Clear old markers
    markersRef.current.forEach(m => map.removeLayer(m));
    markersRef.current = [];

    // Count permits per city for those without coords
    const cityCount = {};
    permits.forEach(p => {
      if (!p.lat || !p.lng) cityCount[p.city] = (cityCount[p.city]||0)+1;
    });

    // Add city bubble markers for permits without coords
    Object.entries(cityCount).forEach(([city, count]) => {
      const center = CITY_CENTERS[city];
      if (!center) return;
      const marker = window.L.circleMarker(center, {
        radius: Math.min(8 + Math.sqrt(count) * 2, 30),
        fillColor: "#1558a8", fillOpacity: 0.15,
        color: "#1558a8", weight: 2, opacity: 0.4
      }).addTo(map);
      marker.bindTooltip(`<b>${city}</b><br>${count} permits`, { direction:"top" });
      markersRef.current.push(marker);
    });

    // Add individual dots for permits with coords
    const withCoords = permits.filter(p => p.lat && p.lng);
    // Limit to 2000 for performance
    withCoords.slice(0, 2000).forEach(p => {
      const color = p.status === "licenced" ? "#0a6640" : "#9a3d08";
      const isSelected = p.id === selectedId;
      const marker = window.L.circleMarker([p.lat, p.lng], {
        radius: isSelected ? 9 : 6,
        fillColor: color, fillOpacity: 0.85,
        color: "#fff", weight: isSelected ? 3 : 1.5,
      }).addTo(map);
      marker.bindTooltip(
        `<b>${p.address}</b><br>${p.city}<br>${p.status === "licenced" ? "✓ Licenced" : "⏳ Pending"} · Signal ${p.signal}`,
        { direction: "top", offset: [0, -4] }
      );
      marker.on("click", () => {
        onSelect(p.id);
        mapInstance.current.flyTo([p.lat, p.lng], 16, {animate:true, duration:0.8});
      });
      markersRef.current.push(marker);
    });
  }, [permits, selectedId, ready]);

  return (
    <div style={{position:"relative",borderRadius:6,overflow:"hidden",border:"1px solid #e5e3da"}}>
      <div style={{position:"absolute",top:10,left:14,fontSize:9,fontFamily:"'Courier New',monospace",color:"#555",letterSpacing:2,zIndex:1000,background:"rgba(255,255,255,0.92)",padding:"4px 8px",borderRadius:4}}>
        CANADA PERMIT MAP · {permits.length} SIGNALS
      </div>
      <div ref={mapRef} style={{width:"100%",height:440}}/>
      <div style={{position:"absolute",bottom:24,right:12,background:"rgba(255,255,255,0.95)",border:"1px solid #e5e3da",borderRadius:4,padding:"6px 12px",display:"flex",gap:12,zIndex:1000}}>
        <span style={{display:"flex",alignItems:"center",gap:5,fontSize:10,color:"#666"}}>
          <span style={{width:10,height:10,borderRadius:"50%",background:"#0a6640",display:"inline-block"}}/>Licenced
        </span>
        <span style={{display:"flex",alignItems:"center",gap:5,fontSize:10,color:"#666"}}>
          <span style={{width:10,height:10,borderRadius:"50%",background:"#9a3d08",display:"inline-block"}}/>Pending
        </span>
      </div>
    </div>
  );
}

// ─── LOGIN PAGE ───────────────────────────────────────────────────────────────
function LoginPage({ onLogin, onGoTo }){
  const [mode,setMode]=useState("login");
  const [email,setEmail]=useState("");
  const [pass,setPass]=useState("");
  const [name,setName]=useState("");
  const [err,setErr]=useState("");
  const [info,setInfo]=useState("");
  const [loading,setLoading]=useState(false);

  const inputStyle={width:"100%",padding:"11px 14px",border:"1px solid #e0ddd4",borderRadius:5,fontSize:13,color:"#222",background:"#fff",outline:"none"};

  const handleAuth=async()=>{
    setErr(""); setInfo("");
    if(!email||(!pass&&mode!=="magic")){setErr("Please fill in all fields.");return;}
    setLoading(true);
    try {
      if(mode==="signup"){
        const {data,error}=await supabase.auth.signUp({email,password:pass,options:{data:{full_name:name}}});
        if(error) throw error;
        if(data.user&&!data.session){ setMode("verify"); setInfo("Check your email for a confirmation link."); }
        else if(data.session) onLogin({email,name,plan:"free",session:data.session});
      } else if(mode==="magic"){
        const {error}=await supabase.auth.signInWithOtp({email,options:{emailRedirectTo:window.location.href}});
        if(error) throw error;
        setInfo(`Magic link sent to ${email}`);
      } else {
        const {data,error}=await supabase.auth.signInWithPassword({email,password:pass});
        if(error) throw error;
        const meta=data.user?.user_metadata;
        onLogin({email,name:meta?.full_name||email.split("@")[0],plan:"free",session:data.session});
      }
    } catch(e){ setErr(e.message||"Something went wrong."); }
    setLoading(false);
  };

  const handleGoogle=async()=>{
    const {error}=await supabase.auth.signInWithOAuth({provider:"google",options:{redirectTo:window.location.href}});
    if(error) setErr(error.message);
  };

  return (
    <div style={{minHeight:"100vh",background:"#f5f4f0",display:"flex",fontFamily:"Sora"}}>
      <div style={{flex:1,background:"#111",display:"flex",flexDirection:"column",justifyContent:"space-between",padding:"48px 56px",minHeight:"100vh"}}>
        <div style={{fontSize:13,fontFamily:"'Courier New',monospace",color:"#555",letterSpacing:3}}>OPINT</div>
        <div className="fade-up">
          <div style={{fontSize:42,fontFamily:"'Playfair Display',serif",color:"#f5f4f0",lineHeight:1.2,fontWeight:600,marginBottom:24}}>
            See what's opening<br/>before anyone else.
          </div>
          <div style={{fontSize:15,color:"#666",lineHeight:1.7,maxWidth:400}}>
            Ontario Permit Intelligence aggregates building permits across Canada — turning raw municipal data into early commercial signals.
          </div>
        </div>
        <div style={{fontSize:11,color:"#333",fontFamily:"'Courier New',monospace",letterSpacing:1}}>© 2024 OPINT</div>
      </div>
      <div style={{width:480,display:"flex",alignItems:"center",justifyContent:"center",padding:"48px 56px",background:"#f5f4f0"}}>
        <div style={{width:"100%"}} className="fade-up">
          <div style={{fontSize:24,fontFamily:"'Playfair Display',serif",color:"#111",marginBottom:6,fontWeight:600}}>
            {mode==="login"?"Welcome back":mode==="magic"?"Sign in with email":"Create account"}
          </div>
          <div style={{fontSize:13,color:"#aaa",marginBottom:28}}>
            {mode==="login"?"Sign in to your account":mode==="magic"?"We'll send a magic link":"Start exploring permit data"}
          </div>
          {mode!=="magic"&&(
            <>
              <button onClick={handleGoogle} className="btn-hover" style={{width:"100%",padding:"11px 14px",borderRadius:5,border:"1px solid #e0ddd4",background:"#fff",color:"#333",fontSize:13,fontWeight:600,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:10,marginBottom:14}}>
                <svg width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.2l6.8-6.8C35.8 2.2 30.2 0 24 0 14.8 0 6.9 5.4 3 13.3l7.9 6.1C12.7 13.2 17.9 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4 6.9-10 6.9-17z"/><path fill="#FBBC05" d="M10.9 28.6A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.6L2.4 13.3A23.9 23.9 0 0 0 0 24c0 3.8.9 7.4 2.4 10.6l8.5-6z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.2-8.4 2.2-6.1 0-11.3-3.7-13.1-9l-7.9 6.1C6.9 42.6 14.8 48 24 48z"/></svg>
                Continue with Google
              </button>
              <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:14}}>
                <div style={{flex:1,height:1,background:"#e5e3da"}}/><span style={{fontSize:11,color:"#ccc"}}>or</span><div style={{flex:1,height:1,background:"#e5e3da"}}/>
              </div>
            </>
          )}
          <div style={{display:"flex",flexDirection:"column",gap:13}}>
            {mode==="signup"&&<div><label style={{fontSize:11,color:"#888",fontWeight:600,letterSpacing:0.5,display:"block",marginBottom:5}}>FULL NAME</label><input value={name} onChange={e=>setName(e.target.value)} placeholder="Jane Smith" style={inputStyle}/></div>}
            <div><label style={{fontSize:11,color:"#888",fontWeight:600,letterSpacing:0.5,display:"block",marginBottom:5}}>EMAIL</label><input value={email} onChange={e=>setEmail(e.target.value)} placeholder="jane@company.com" type="email" style={inputStyle}/></div>
            {mode!=="magic"&&<div><label style={{fontSize:11,color:"#888",fontWeight:600,letterSpacing:0.5,display:"block",marginBottom:5}}>PASSWORD</label><input value={pass} onChange={e=>setPass(e.target.value)} placeholder="••••••••" type="password" style={inputStyle} onKeyDown={e=>e.key==="Enter"&&handleAuth()}/></div>}
            {err&&<div style={{fontSize:12,color:"#b83c10",background:"#fdf0ec",padding:"9px 12px",borderRadius:4}}>{err}</div>}
            {info&&<div style={{fontSize:12,color:"#0a6640",background:"#eaf6f0",padding:"9px 12px",borderRadius:4}}>{info}</div>}
            <button onClick={handleAuth} disabled={loading} className="btn-hover" style={{width:"100%",padding:"12px",borderRadius:5,border:"none",cursor:"pointer",background:"#111",color:"#fff",fontSize:13,fontWeight:600}}>
              {loading?"Please wait...":mode==="login"?"Sign in →":mode==="magic"?"Send magic link →":"Create account →"}
            </button>
            {mode!=="signup"&&<div style={{textAlign:"center"}}><span style={{fontSize:12,color:"#1558a8",cursor:"pointer",fontWeight:600}} onClick={()=>{setMode(mode==="magic"?"login":"magic");setErr("");setInfo("");}}>
              {mode==="login"?"Sign in with magic link instead":"Sign in with password instead"}
            </span></div>}
            <div style={{textAlign:"center",fontSize:12,color:"#aaa"}}>
              {mode==="login"||mode==="magic"?<>Don't have an account? <span style={{color:"#1558a8",cursor:"pointer",fontWeight:600}} onClick={()=>{setMode("signup");setErr("");}}>Sign up free</span></>:<>Already have an account? <span style={{color:"#1558a8",cursor:"pointer",fontWeight:600}} onClick={()=>{setMode("login");setErr("");}}>Sign in</span></>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── DASHBOARD ────────────────────────────────────────────────────────────────
function Dashboard({ user, onGoTo, onLogout }){
  const [city,setCity]=useState("All Cities");
  const [cat,setCat]=useState("all");
  const [stage,setStage]=useState("all");
  const [minSig,setMinSig]=useState(0);
  const [kw,setKw]=useState("");
  const [selId,setSelId]=useState(null);
  const [sort,setSort]=useState("date");
  const [sortDir,setSortDir]=useState("desc");
  const [page,setPage]=useState(0);
  const PAGE_SIZE=300;

  const { permits, loading, error, lastSync } = usePermits();

  const filtered=useMemo(()=>{
    let r=permits.filter(p=>{
      if(city!=="All Cities"&&p.city!==city)return false;
      if(cat!=="all"&&p.cat!==cat)return false;
      if(stage!=="all"&&p.status!==stage)return false;
      if(p.signal<minSig)return false;
      if(kw&&![p.desc,p.address,p.city,p.hood].join(" ").toLowerCase().includes(kw.toLowerCase()))return false;
      return true;
    });
    if(sort==="signal")r=[...r].sort((a,b)=>sortDir==="desc"?b.signal-a.signal:a.signal-b.signal);
    else if(sort==="date")r=[...r].sort((a,b)=>sortDir==="desc"?new Date(b.issued)-new Date(a.issued):new Date(a.issued)-new Date(b.issued));
    else if(sort==="applied")r=[...r].sort((a,b)=>sortDir==="desc"?new Date(b.applied)-new Date(a.applied):new Date(a.applied)-new Date(b.applied));
    else if(sort==="speed")r=[...r].sort((a,b)=>(days(a.issued,a.licence)||999)-(days(b.issued,b.licence)||999));
    else if(sort==="city")r=[...r].sort((a,b)=>a.city.localeCompare(b.city));
    else if(sort==="status")r=[...r].sort((a,b)=>a.status.localeCompare(b.status));
    else if(sort==="cat")r=[...r].sort((a,b)=>a.cat.localeCompare(b.cat));
    return r;
  },[permits,city,cat,stage,minSig,kw,sort]);
  useEffect(()=>setPage(0),[city,cat,stage,minSig,kw,sort]);

  const stats=useMemo(()=>{
    const lic=filtered.filter(p=>p.status==="licenced");
    const avgD=lic.length?lic.reduce((a,p)=>a+(days(p.issued,p.licence)||0),0)/lic.length:0;
    return{total:filtered.length,licenced:lic.length,pending:filtered.length-lic.length,avgDays:Math.round(avgD)};
  },[filtered]);

  const sel=permits.find(p=>p.id===selId);
  const selC=sel?CAT[sel.cat]||CAT.retail:null;
  const filtersOn=city!=="All Cities"||cat!=="all"||stage!=="all"||minSig>0||kw;
  const inputS={fontSize:12,border:"1px solid #e0ddd4",borderRadius:4,padding:"6px 11px",color:"#333",background:"#fff",outline:"none"};
  const chipBtn=(active,onClick,label)=>(
    <button onClick={onClick} style={{fontSize:11,padding:"5px 12px",borderRadius:4,border:"1px solid",cursor:"pointer",fontWeight:500,background:active?"#111":"#fff",color:active?"#fff":"#666",borderColor:active?"#111":"#e0ddd4"}}>{label}</button>
  );
  const StatBox=({label,value,sub,accent})=>(
    <div style={{background:"#fff",border:"1px solid #e5e3da",borderLeft:`3px solid ${accent}`,borderRadius:5,padding:"16px 20px"}}>
      <div style={{fontSize:24,fontWeight:600,color:"#111",fontFamily:"'Playfair Display',serif",lineHeight:1}}>{value}</div>
      <div style={{fontSize:12,color:"#555",marginTop:4,fontWeight:500}}>{label}</div>
      {sub&&<div style={{fontSize:11,color:"#aaa",marginTop:2}}>{sub}</div>}
    </div>
  );

  const exportCSV=()=>{
    const rows=[["ID","City","Address","Category","Status","Signal","Issued","Description"],...filtered.map(p=>[p.id,p.city,p.address,p.cat,p.status,p.signal,p.issued,p.desc.replace(/,/g," ")])];
    const q=v=>`"${String(v??"").replace(/"/g,'""')}"`;
    const csv=rows.map(r=>r.map(q).join(",")).join("\n");
    const a=document.createElement("a");
    a.href="data:text/csv;charset=utf-8,"+encodeURIComponent(csv);
    a.download="opint-permits.csv";
    a.click();
  };

  return (
    <div style={{minHeight:"100vh",background:"#f5f4f0",fontFamily:"Sora"}}>
      <header style={{background:"#fff",borderBottom:"1px solid #e5e3da",padding:"0 28px",position:"sticky",top:0,zIndex:50}}>
        <div style={{maxWidth:1380,margin:"0 auto",display:"flex",alignItems:"center",justifyContent:"space-between",height:52}}>
          <div style={{display:"flex",alignItems:"center",gap:16}}>
            <span style={{fontSize:13,fontFamily:"'Courier New',monospace",color:"#111",letterSpacing:2}}>OPINT</span>
            <span style={{fontSize:10,color:"#ccc",fontFamily:"'Courier New',monospace",letterSpacing:1.5,borderLeft:"1px solid #e5e3da",paddingLeft:14}}>CANADA PERMIT INTELLIGENCE</span>
            <span style={{fontSize:11,color:"#888",cursor:"pointer",marginLeft:8}} onClick={()=>onGoTo("cities")}>Cities →</span>
          </div>
          <div style={{display:"flex",alignItems:"center",gap:16}}>
            {lastSync&&<span style={{fontSize:10,color:"#bbb",fontFamily:"'Courier New',monospace"}}>synced {lastSync.toLocaleTimeString()}</span>}
            <div style={{display:"flex",alignItems:"center",gap:8}}>
              <div style={{width:28,height:28,borderRadius:"50%",background:"#111",display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,color:"#fff",fontWeight:700}}>
                {(user?.name||"U")[0].toUpperCase()}
              </div>
              <div style={{fontSize:11,fontWeight:600,color:"#333"}}>{user?.name||"User"}</div>
            </div>
            <button onClick={onLogout} style={{fontSize:11,color:"#ccc",background:"none",border:"none",cursor:"pointer"}}>Sign out</button>
          </div>
        </div>
      </header>

      <div style={{maxWidth:1380,margin:"0 auto",padding:"20px 28px",display:"flex",flexDirection:"column",gap:18}}>
        <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:10}}>
          <StatBox label="Permits shown" value={stats.total} sub={filtersOn?`filtered from ${permits.length} total`:"All Canadian cities"} accent="#bbb"/>
          <StatBox label="Licenced & open" value={stats.licenced} sub="Business confirmed open" accent="#0a6640"/>
          <StatBox label="Permit stage only" value={stats.pending} sub="Awaiting licence" accent="#9a3d08"/>
          <StatBox label="Avg. days to licence" value={stats.avgDays?stats.avgDays+"d":"—"} sub={`GTA median: ${GTA_MEDIAN}d`} accent="#1558a8"/>
        </div>

        <div style={{background:"#fff",border:"1px solid #e5e3da",borderRadius:5,padding:"11px 16px",display:"flex",gap:9,flexWrap:"wrap",alignItems:"center"}}>
          <span style={{fontSize:9,fontFamily:"'Courier New',monospace",color:"#ccc",letterSpacing:1.5}}>FILTER</span>
          <select value={city} onChange={e=>setCity(e.target.value)} style={inputS}>{CITIES.map(c=><option key={c}>{c}</option>)}</select>
          <select value={cat} onChange={e=>setCat(e.target.value)} style={inputS}>
            <option value="all">All Categories</option>
            {Object.entries(CAT).map(([k,v])=><option key={k} value={k}>{v.icon} {v.label}</option>)}
          </select>
          {chipBtn(stage==="all",()=>setStage("all"),"All stages")}
          {chipBtn(stage==="pending",()=>setStage("pending"),"Pending")}
          {chipBtn(stage==="licenced",()=>setStage("licenced"),"Licenced")}
          <div style={{display:"flex",alignItems:"center",gap:7}}>
            <span style={{fontSize:11,color:"#ccc",whiteSpace:"nowrap"}}>Min signal</span>
            <input type="range" min={0} max={90} step={5} value={minSig} onChange={e=>setMinSig(+e.target.value)} style={{width:64,accentColor:"#111",cursor:"pointer"}}/>
            <span style={{fontSize:11,fontFamily:"'Courier New',monospace",color:"#333",minWidth:20}}>{minSig}</span>
          </div>
          <input value={kw} onChange={e=>setKw(e.target.value)} placeholder="Search address, keyword..." style={{...inputS,minWidth:185}}/>
          {filtersOn&&<button onClick={()=>{setCity("All Cities");setCat("all");setStage("all");setMinSig(0);setKw("");}} style={{fontSize:11,color:"#b83c10",background:"none",border:"none",cursor:"pointer",fontWeight:600}}>✕ Clear</button>}
          <button onClick={exportCSV} style={{marginLeft:"auto",fontSize:11,color:"#1558a8",background:"#ebf2fb",border:"none",padding:"5px 12px",borderRadius:4,cursor:"pointer",fontWeight:600}}>↓ Export CSV</button>
        </div>

        <div style={{display:"grid",gridTemplateColumns:"1fr 352px",gap:14,alignItems:"start"}}>
          <div style={{display:"flex",flexDirection:"column",gap:12}}>
            <InteractiveMap permits={filtered} selectedId={selId} onSelect={id=>setSelId(selId===id?null:id)}/>

            <div style={{background:"#fff",border:"1px solid #e5e3da",borderRadius:5,overflow:"hidden"}}>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"9px 16px",borderBottom:"1px solid #f0ede5",background:"#fafaf8"}}>
                <span style={{fontSize:9,fontFamily:"'Courier New',monospace",color:"#aaa",letterSpacing:1.5}}>{Math.min(filtered.length,300)} of {filtered.length} PERMITS</span>
                <div style={{display:"flex",gap:4,alignItems:"center"}}>
                  <span style={{fontSize:10,color:"#ccc",marginRight:2}}>Sort:</span>
                  {[["signal","Signal"],["date","Date"],["speed","Fastest"],["city","City"],["status","Status"],["cat","Category"]].map(([k,l])=>(
                    <button key={k} onClick={()=>{if(sort===k){setSortDir(d=>d==="desc"?"asc":"desc");}else{setSort(k);setSortDir("asc");}}} style={{fontSize:10,padding:"3px 9px",borderRadius:3,border:"1px solid",cursor:"pointer",fontWeight:500,background:sort===k?"#111":"#fff",color:sort===k?"#fff":"#888",borderColor:sort===k?"#111":"#e5e3da"}}>{l}</button>
                  ))}
                </div>
              </div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 115px 90px 90px 85px 80px",padding:"6px 16px",borderBottom:"1px solid #f5f3ed",background:"#fafaf8"}}>
                {[["Address",""],["Category","cat"],["Applied ↕","applied"],["Issued","date"],["Stage","status"],["Signal","signal"]].map(([h,k])=>(
                  <span key={h} style={{fontSize:9,fontFamily:"'Courier New',monospace",color:k&&sort===k?"#111":"#bbb",letterSpacing:0.8,cursor:k?"pointer":"default"}} onClick={()=>k&&(sort===k?setSortDir(d=>d==="desc"?"asc":"desc"):setSort(k))}>{h.toUpperCase()}{k&&sort===k?(sortDir==="desc"?" ↓":" ↑"):""}</span>
                ))}
              </div>
              <div style={{maxHeight:420,overflowY:"auto"}}>
                {loading&&<div style={{padding:40,textAlign:"center",fontSize:13,color:"#bbb"}}>Loading permits...</div>}
                {error&&<div style={{padding:24,textAlign:"center",fontSize:12,color:"#b83c10",background:"#fdf0ec",margin:12,borderRadius:4}}>⚠️ {error}</div>}
                {!loading&&!error&&filtered.length===0&&<div style={{padding:40,textAlign:"center",fontSize:13,color:"#ccc"}}>No permits match your filters.</div>}
                {filtered.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE).map(p=>{
                  const c=CAT[p.cat]||CAT.retail;
                  const active=selId===p.id;
                  return (
                    <div key={p.id} className="row-hover" onClick={()=>{
  const newId=selId===p.id?null:p.id;
  setSelId(newId);
  if(newId&&p.lat&&p.lng&&window._leafletMap){
    window._leafletMap.flyTo([p.lat,p.lng],16,{animate:true,duration:0.8});
  }
}} style={{
                      display:"grid",gridTemplateColumns:"1fr 115px 90px 90px 85px 80px",
                      padding:"9px 16px",borderBottom:"1px solid #f5f3ed",cursor:"pointer",
                      background:active?"#f2eefb":"#fff",transition:"background 0.1s"
                    }}>
                      <div>
                        <div style={{fontSize:13,fontWeight:500,color:"#111",marginBottom:1}}>{p.address}</div>
                        <div style={{fontSize:10,color:"#bbb"}}>{p.city}{p.hood?` · ${p.hood}`:""}</div>
                      </div>
                      <div style={{display:"flex",alignItems:"center"}}><Pill label={c.label} color={c.color} light={c.light}/></div>
                      <div style={{display:"flex",alignItems:"center",fontSize:10,color:"#999"}}>{fmt(p.applied||p.issued)}</div>
                      <div style={{display:"flex",alignItems:"center",fontSize:11,color:p.status==="licenced"?"#0a6640":p.issued?"#666":"#ccc"}}>{p.status==="licenced"&&p.issued ? fmt(p.issued) : p.issued ? fmt(p.issued) : "Pending"}</div>
                      <div style={{display:"flex",alignItems:"center"}}>
                        <span style={{fontSize:10,fontWeight:600,padding:"2px 7px",borderRadius:3,color:p.status==="licenced"?"#0a6640":"#9a3d08",background:p.status==="licenced"?"#eaf6f0":"#fdf4ec"}}>
                          {p.status==="licenced"?"Licenced":"Pending"}
                        </span>
                      </div>
                      <div style={{display:"flex",alignItems:"center"}}><SignalBar v={p.signal}/></div>
                    </div>
                  );
                })}
              </div>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"10px 16px",borderTop:"1px solid #f0ede5"}}>
                <span style={{fontSize:11,color:"#aaa"}}>Showing {page*PAGE_SIZE+1}–{Math.min((page+1)*PAGE_SIZE,filtered.length)} of {filtered.length}</span>
                <div style={{display:"flex",gap:6,alignItems:"center"}}>
                  <button onClick={()=>setPage(p=>Math.max(0,p-1))} disabled={page===0} style={{fontSize:11,padding:"4px 12px",borderRadius:4,border:"1px solid #e0ddd4",cursor:page===0?"default":"pointer",background:"#fff",color:page===0?"#ccc":"#333"}}>← Prev</button>
                  <span style={{fontSize:11,color:"#888"}}>Page {page+1}/{Math.ceil(filtered.length/PAGE_SIZE)||1}</span>
                  <button onClick={()=>setPage(p=>p+1)} disabled={(page+1)*PAGE_SIZE>=filtered.length} style={{fontSize:11,padding:"4px 12px",borderRadius:4,border:"1px solid #e0ddd4",cursor:(page+1)*PAGE_SIZE>=filtered.length?"default":"pointer",background:"#fff",color:(page+1)*PAGE_SIZE>=filtered.length?"#ccc":"#333"}}>Next →</button>
                </div>
              </div>
            </div>
          </div>

          <div style={{position:"sticky",top:62,display:"flex",flexDirection:"column",gap:12}}>
            {sel?(
              <div key={sel.id} className="fade-in" style={{background:"#fff",border:"1px solid #e5e3da",borderRadius:5,overflow:"hidden"}}>
                <div style={{padding:"14px 18px",borderBottom:"1px solid #f0ede5",display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
                  <div>
                    <Pill label={selC?.label} color={selC?.color} light={selC?.light}/>
                    <div style={{fontSize:15,fontFamily:"'Playfair Display',serif",color:"#111",marginTop:8,lineHeight:1.3}}>{sel.address}</div>
                    <div style={{fontSize:11,color:"#bbb",marginTop:3}}>{sel.city}{sel.hood?` · ${sel.hood}`:""}</div>
                  </div>
                  <button onClick={()=>setSelId(null)} style={{background:"none",border:"none",cursor:"pointer",color:"#ccc",fontSize:18,lineHeight:1,flexShrink:0}}>×</button>
                </div>
                <div style={{padding:"12px 18px",borderBottom:"1px solid #f0ede5",background:"#fafaf8"}}>
                  <div style={{fontSize:9,fontFamily:"'Courier New',monospace",color:"#ccc",letterSpacing:1.5,marginBottom:6}}>PERMIT DESCRIPTION</div>
                  <div style={{fontSize:12,color:"#444",lineHeight:1.65}}>{sel.desc||"No description available."}</div>
                </div>
                {(sel.changeOfUse||sel.reasons.length>0)&&(
                <div style={{padding:"12px 18px",borderBottom:"1px solid #f0ede5"}}>
                  <div style={{fontSize:9,fontFamily:"'Courier New',monospace",color:"#999",letterSpacing:1.5,marginBottom:6}}>WHY IT'S A LEAD</div>
                  {sel.changeOfUse&&<div style={{fontSize:12,color:"#111",fontWeight:600,marginBottom:6}}>{sel.currentUse||"Unknown"} → {sel.proposedUse}</div>}
                  <ul style={{margin:0,paddingLeft:16,fontSize:12,color:"#444",lineHeight:1.6}}>{sel.reasons.map(r=><li key={r}>{r}</li>)}</ul>
                </div>)}
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",borderBottom:"1px solid #f0ede5"}}>
                  {[["PERMIT ID",sel.id],["AREA",sel.sqft>0?sel.sqft.toLocaleString()+" ft²":"—"],["PERMIT ISSUED",fmt(sel.issued)],["LICENCE DATE",sel.licence?fmt(sel.licence):"Pending"]].map(([k,v],i)=>(
                    <div key={k} style={{padding:"10px 18px",borderBottom:i<2?"1px solid #f0ede5":"none",borderRight:i%2===0?"1px solid #f0ede5":"none"}}>
                      <div style={{fontSize:9,fontFamily:"'Courier New',monospace",color:"#ccc",letterSpacing:1,marginBottom:3}}>{k}</div>
                      <div style={{fontSize:12,color:"#222",fontWeight:500}}>{v}</div>
                    </div>
                  ))}
                </div>
                <div style={{padding:"12px 18px",borderBottom:"1px solid #f0ede5"}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:7}}>
                    <span style={{fontSize:9,fontFamily:"'Courier New',monospace",color:"#ccc",letterSpacing:1.5}}>SIGNAL SCORE</span>
                    <span style={{fontSize:12,fontFamily:"'Courier New',monospace",fontWeight:700,color:sel.signal>=85?"#0a6640":sel.signal>=65?"#9a3d08":"#b83c10"}}>{sel.signal}/100</span>
                  </div>
                  <div style={{height:4,background:"#f0ede5",borderRadius:2,overflow:"hidden"}}>
                    <div style={{width:`${sel.signal}%`,height:"100%",borderRadius:2,background:sel.signal>=85?"#0a6640":sel.signal>=65?"#9a3d08":"#b83c10"}}/>
                  </div>
                </div>
                <div style={{padding:"12px 18px"}}>
                  {sel.status==="licenced"?(
                    <div style={{background:"#eaf6f0",border:"1px solid #b2e5ca",borderRadius:4,padding:"10px 14px"}}>
                      <div style={{fontSize:12,color:"#0a6640",fontWeight:600}}>✓ Confirmed open</div>
                      <div style={{fontSize:11,color:"#2d8a5a",marginTop:3}}>{sel.licence&&sel.issued?`Licenced in ${days(sel.issued,sel.licence)} days — ${days(sel.issued,sel.licence)<GTA_MEDIAN?"faster than":"on par with"} GTA median`:sel.licence?"Licenced":""}</div>
                    </div>
                  ):(
                    <div style={{background:"#fdf4ec",border:"1px solid #f5c28a",borderRadius:4,padding:"10px 14px"}}>
                      <div style={{fontSize:12,color:"#9a3d08",fontWeight:600}}>⏳ Permit issued — awaiting business licence</div>
                      <div style={{fontSize:11,color:"#b45309",marginTop:3}}>{(sel.applied||sel.issued) && <span>Applied {Math.round((new Date()-new Date(sel.applied||sel.issued))/86400000)} days ago</span>}</div>
                    </div>
                  )}
                </div>
              </div>
            ):(
              <div style={{background:"#fff",border:"1px solid #e5e3da",borderRadius:5,padding:"36px 24px",textAlign:"center"}}>
                <div style={{fontSize:11,color:"#ccc"}}>Click a permit to inspect details</div>
              </div>
            )}

            <div style={{background:"#fff",border:"1px solid #e5e3da",borderRadius:5,padding:"14px 16px"}}>
              <div style={{fontSize:9,fontFamily:"'Courier New',monospace",color:"#bbb",letterSpacing:1.5,marginBottom:12}}>CATEGORY BREAKDOWN</div>
              {Object.entries(CAT).map(([k,v])=>{
                const n=filtered.filter(p=>p.cat===k).length;
                if(!n)return null;
                const pct=Math.round((n/filtered.length)*100);
                const active=cat===k;
                return (
                  <div key={k} style={{marginBottom:9,cursor:"pointer"}} onClick={()=>setCat(active?"all":k)}>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:3}}>
                      <span style={{fontSize:11,color:active?"#111":"#666",fontWeight:active?600:400}}>{v.icon} {v.label}</span>
                      <div style={{display:"flex",gap:8,alignItems:"center"}}>
                        <span style={{fontSize:10,fontFamily:"'Courier New',monospace",color:"#ccc"}}>{pct}%</span>
                        <span style={{fontSize:11,fontFamily:"'Courier New',monospace",color:active?v.color:"#aaa",fontWeight:600,minWidth:16,textAlign:"right"}}>{n}</span>
                      </div>
                    </div>
                    <div style={{height:2,background:"#f0ede5",borderRadius:2}}>
                      <div style={{width:`${pct}%`,height:"100%",background:active?v.color:"#d5d0c8",borderRadius:2,transition:"all 0.25s"}}/>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}


// ─── CITIES PAGE ─────────────────────────────────────────────────────────────
function CitiesPage({ onGoTo }){
  const CITIES_DATA = [
    { name:"Toronto", status:"live", count:"~1000", url:"https://www.toronto.ca/city-government/data-research-maps/open-data/open-data-catalogue/#74f1fb93-be24-42e7-b6d0-1a5d5e6b0ee0", notes:"Building permits via CKAN API" },
    { name:"Vancouver", status:"live", count:"~1000", url:"https://opendata.vancouver.ca/explore/dataset/issued-building-permits/", notes:"Issued building permits via Explore API" },
    { name:"Calgary", status:"live", count:"~1000", url:"https://data.calgary.ca/Business-and-Economic-Activity/Building-Permits/c2es-76ed", notes:"Building permits via Socrata" },
    { name:"Edmonton", status:"partial", count:"~0", url:"https://data.edmonton.ca/Urban-Planning-Economy/Development-Permits/9h4r-amyd", notes:"API returning errors — search directly", search:"https://www.edmonton.ca/business_economy/licences_permits/building-permit-applications" },
    { name:"Winnipeg", status:"live", count:"~1000", url:"https://data.winnipeg.ca/Permits-Planning-and-Development/Permits/it4w-cpf4", notes:"Permits via Socrata" },
    { name:"Ottawa", status:"down", count:"0", url:"https://ottawa.ca/en/building-and-renovating/building-permits", notes:"API unavailable — search directly", search:"https://ottawa.ca/en/building-and-renovating/building-permits/check-permit-status" },
    { name:"Saskatoon", status:"down", count:"0", url:"https://opendata.saskatoon.ca/", notes:"Domain not resolving — search directly", search:"https://www.saskatoon.ca/services-residents/building-permits-inspections" },
    { name:"Kitchener", status:"down", count:"0", url:"https://www.kitchener.ca/en/business-development/building-permits.aspx", notes:"API unavailable — search directly", search:"https://www.kitchener.ca/en/business-development/building-permits.aspx" },
    { name:"Mississauga", status:"manual", count:"0", url:"https://www.mississauga.ca/city-of-mississauga-services/city-hall/open-data/", notes:"No permit API available", search:"https://www.mississauga.ca/city-of-mississauga-services/building/online-permit-lookup/" },
    { name:"Brampton", status:"manual", count:"0", url:"https://www.brampton.ca/EN/City-Hall/OpenGov/Open-Data-Catalogue/Pages/Welcome.aspx", notes:"No permit API available", search:"https://www.brampton.ca/EN/residents/Building-Permits/Pages/Apply-for-a-Building-Permit.aspx" },
    { name:"Ajax", status:"manual", count:"0", url:"https://www.ajax.ca/en/inside-ajax/open-data.aspx", notes:"No permit API available", search:"https://www.ajax.ca/en/build-and-invest/permits.aspx" },
    { name:"Pickering", status:"manual", count:"0", url:"https://www.pickering.ca/en/city-hall/opendata.aspx", notes:"No permit API available", search:"https://www.pickering.ca/en/build-invest/permits.aspx" },
  ];

  const statusColor = { live:"#0a6640", partial:"#9a3d08", down:"#b83c10", manual:"#555" };
  const statusLabel = { live:"✅ Live", partial:"⚠️ Partial", down:"❌ Down", manual:"📋 Manual" };

  return (
    <div style={{minHeight:"100vh",background:"#f5f4f0",fontFamily:"Sora"}}>
      <header style={{background:"#fff",borderBottom:"1px solid #e5e3da",padding:"0 28px",position:"sticky",top:0,zIndex:50}}>
        <div style={{maxWidth:1100,margin:"0 auto",display:"flex",alignItems:"center",justifyContent:"space-between",height:52}}>
          <div style={{display:"flex",alignItems:"center",gap:16}}>
            <span style={{fontSize:13,fontFamily:"'Courier New',monospace",color:"#111",letterSpacing:2,cursor:"pointer"}} onClick={()=>onGoTo("dashboard")}>OPINT</span>
            <span style={{fontSize:10,color:"#ccc",fontFamily:"'Courier New',monospace",letterSpacing:1.5,borderLeft:"1px solid #e5e3da",paddingLeft:14}}>CITY COVERAGE</span>
          </div>
          <button onClick={()=>onGoTo("dashboard")} style={{fontSize:11,color:"#888",background:"none",border:"none",cursor:"pointer"}}>← Back to dashboard</button>
        </div>
      </header>

      <div style={{maxWidth:1100,margin:"0 auto",padding:"40px 28px"}}>
        <div style={{marginBottom:32}}>
          <div style={{fontSize:11,fontFamily:"'Courier New',monospace",color:"#aaa",letterSpacing:3,marginBottom:12}}>DATA COVERAGE</div>
          <div style={{fontSize:32,fontFamily:"'Playfair Display',serif",color:"#111",fontWeight:600,marginBottom:8}}>Canadian Cities</div>
          <div style={{fontSize:14,color:"#888"}}>Live data sources and direct permit search links for each city we track.</div>
        </div>

        <div style={{display:"flex",flexDirection:"column",gap:10}}>
          {CITIES_DATA.map(city=>(
            <div key={city.name} style={{background:"#fff",border:"1px solid #e5e3da",borderRadius:6,padding:"16px 20px",display:"flex",alignItems:"center",justifyContent:"space-between",gap:16,flexWrap:"wrap"}}>
              <div style={{display:"flex",alignItems:"center",gap:16}}>
                <div style={{width:100}}>
                  <div style={{fontSize:14,fontWeight:600,color:"#111"}}>{city.name}</div>
                  <div style={{fontSize:10,color:"#aaa",marginTop:2}}>{city.count} permits</div>
                </div>
                <span style={{fontSize:11,fontWeight:600,color:statusColor[city.status],background:statusColor[city.status]+"15",padding:"3px 10px",borderRadius:20}}>{statusLabel[city.status]}</span>
                <div style={{fontSize:12,color:"#888"}}>{city.notes}</div>
              </div>
              <div style={{display:"flex",gap:8}}>
                {city.search&&(
                  <a href={city.search} target="_blank" rel="noopener noreferrer" style={{fontSize:11,fontWeight:600,color:"#1558a8",background:"#ebf2fb",border:"none",padding:"6px 14px",borderRadius:4,cursor:"pointer",textDecoration:"none"}}>
                    Search Permits →
                  </a>
                )}
                <a href={city.url} target="_blank" rel="noopener noreferrer" style={{fontSize:11,color:"#888",background:"#f5f4f0",border:"none",padding:"6px 14px",borderRadius:4,cursor:"pointer",textDecoration:"none"}}>
                  Open Data
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── APP SHELL ────────────────────────────────────────────────────────────────
export default function App(){
  const [page,setPage]=useState("login");
  const [user,setUser]=useState(null);
  const [authLoading,setAuthLoading]=useState(true);

  useEffect(()=>{
    supabase.auth.getSession().then(({data:{session}})=>{
      if(session){
        const meta=session.user?.user_metadata;
        setUser({email:session.user.email,name:meta?.full_name||meta?.name||session.user.email?.split("@")[0],plan:"free",session});
        setPage("dashboard");
      }
      setAuthLoading(false);
    });
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==="SIGNED_IN"&&session){
        const meta=session.user?.user_metadata;
        setUser({email:session.user.email,name:meta?.full_name||meta?.name||session.user.email?.split("@")[0],plan:"free",session});
        setPage("dashboard");
      }
      if(event==="SIGNED_OUT"){ setUser(null); setPage("login"); }
    });
    return ()=>subscription.unsubscribe();
  },[]);

  const handleLogout=async()=>{ await supabase.auth.signOut(); setUser(null); setPage("login"); };

  if(authLoading) return (
    <div style={{minHeight:"100vh",background:"#f5f4f0",display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"Sora"}}>
      <div style={{textAlign:"center"}}>
        <div style={{fontSize:13,fontFamily:"'Courier New',monospace",color:"#555",letterSpacing:3,marginBottom:16}}>OPINT</div>
        <div style={{fontSize:12,color:"#bbb"}}>Loading...</div>
      </div>
    </div>
  );

  return (
    <>
      <style>{GLOBAL_CSS}</style>
      {page==="login"    && <LoginPage onLogin={u=>{setUser(u);setPage("dashboard");}} onGoTo={goTo}/>}
      {page==="cities"   && <CitiesPage  onGoTo={goTo}/> }
      {page==="dashboard"&& <Dashboard user={user} onLogout={handleLogout}/>}
    </>
  );
}
