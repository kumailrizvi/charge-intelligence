(() => {
  'use strict';
  // Fully local, read-only research and per-account browser pipeline.
  // No API calls, scraping, cloud writes or autonomous outreach.
  const host = document.getElementById('viewIntelligence');
  if (!host) return;
  const $ = id => host.querySelector('#' + id);
  const node = (tag, cls, value) => {
    const x = document.createElement(tag);
    if (cls) x.className = cls;
    if (value !== undefined) x.textContent = String(value);
    return x;
  };
  const safeUrl = u => {
    try { const x = new URL(u); return x.protocol === 'https:' ? x.href : ''; }
    catch { return ''; }
  };
  const rawField = (raw, ...keys) => {
    const from = raw?.properties && typeof raw.properties === 'object'
      ? {...raw.properties, ...raw} : raw || {};
    for (const key of keys) {
      const value = from[key];
      if ((typeof value === 'string' || typeof value === 'number') && String(value).trim())
        return String(value).trim().slice(0, 220);
    }
    return '';
  };
  const categories = [
    ['all','All opportunities'],['commercial','Commercial permits'],
    ['tender','Government tenders'],['solar','Solar signals'],
    ['residential','Residential construction'],
    ['franchise','Franchise / new openings'],
    ['property','Property / development signals']
  ];
  const propertyRE = /\b(development|redevelopment|demolition|new building|new construction|land use|mixed.use|multi.unit|apartment|condo|min[io]?ums?|site plan|subdivision)\b/i;
  const franchiseRE = /\b(new tenant|tenant fit.out|tenant improvement|change of use|new store|franchise|new restaurant|new retail|new coffee shop|opening)\b/i;
  const commercialRE = /\b(commercial|retail|restaurant|warehouse|office|industrial|fitness|medical|dental|tenant|business|store|shopping)\b/i;
  const residentialRE = /\b(residential|dwelling|single.family|semi.detached|townhouse|townhome|duplex|triplex|fourplex|condominium|apartment|basement suite)\b/i;
  const disqualifyResidentialRE = /\b(funeral home|retail|restaurant|warehouse|industrial|commercial|office|hotel|clinic|tenant fit.out|shopping)\b/i;
  const solarRE = /\b(solar|photovoltaic|pv panel|rooftop pv|solar array)\b/i;
  const possibleSolarRE = /\b(roof replacement|reroof|re.roof|electrical service upgrade|panel upgrade)\b/i;
  const mode = item => {
    if (item.kind === 'tender') return ['tender'];
    const t = [item.title,item.description,item.permitType].join(' ');
    const classes = [];
    if (commercialRE.test(t)) classes.push('commercial');
    if (solarRE.test(t) || possibleSolarRE.test(t)) classes.push('solar');
    if (residentialRE.test(t) && !disqualifyResidentialRE.test(t)) classes.push('residential');
    if (franchiseRE.test(t)) classes.push('franchise');
    if (propertyRE.test(t)) classes.push('property');
    return classes.length ? classes : ['commercial'];
  };
  const contact = raw => ({
    company:rawField(raw,'contractor_company','contractor_business_name','builder_company','applicant_company','applicant_organization','applicant_business_name'),
    email:rawField(raw,'contractor_business_email','business_email'),
    phone:rawField(raw,'contractor_business_phone','business_phone'),
    website:rawField(raw,'contractor_website','business_website')
  });
  const sourceInfo = (raw, item) => {
    const source = safeUrl(item.url);
    if (!source) return {href:'',quality:'missing'};
    // Explicit dataset URLs are not record-detail links.
    const isDataset = /\b(dataset|datasets|open.data|opendata|catalogue)\b/i.test(new URL(source).pathname);
    return {href:source,quality:isDataset?'dataset':'recorded'};
  };
  let records = [];
  let lastToken = '';
  let selectedId = '';
  let activeUid = '';
  let authVersion = 0;
  let filters = {category:'all',city:'',query:'',stage:'all',sort:'relevant',freshness:'90'};
  const DAY = 86400000;
  const validDate = value => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(value)) return 0;
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) && timestamp <= Date.now() + DAY ? timestamp : 0;
  };
  const cutoff = days => Date.now() - Number(days) * DAY;
  const closedTender = item => item.kind === 'tender' && (
    item.closingDate && validDate(item.closingDate) && validDate(item.closingDate) < Date.now()
    || /\b(closed|cancelled|canceled|awarded|expired)\b/i.test(item.status || '')
  );
  const freshnessText = item => {
    if (closedTender(item)) return 'Closed tender';
    if (!item.date) return 'Date unverified';
    const days = Math.max(0,Math.floor((Date.now()-item.date)/DAY));
    if (days <= 30) return 'Last 30 days';
    if (days <= 90) return '31–90 days old';
    return days + ' days old';
  };
  const pipelineKey = () => activeUid ? 'chrge.pipeline.local.v1:' + activeUid : '';
  const pipeline = () => {
    try { const v = JSON.parse(localStorage.getItem(pipelineKey()) || '{}');
      return activeUid && v && !Array.isArray(v) && typeof v === 'object' ? v : {};
    } catch { return {}; }
  };
  const setPipeline = (id, stage, notes) => {
    if (!activeUid) throw new Error('Sign in to save lead progress.');
    const all = pipeline();
    if (!stage || stage === 'none') delete all[id];
    else all[id] = {stage,notes:String(notes||'').slice(0,2000),updatedAt:new Date().toISOString()};
    const entries = Object.entries(all).slice(-700);
    localStorage.setItem(pipelineKey(), JSON.stringify(Object.fromEntries(entries)));
  };
  async function syncAuth() {
    const ticket = ++authVersion;
    const auth = window.chrgeSupabase?.auth;
    let uid = '';
    if (auth && typeof auth.getSession === 'function') {
      try {const result = await auth.getSession(); uid = result?.data?.session?.user?.id || '';} catch {}
    }
    if (ticket !== authVersion) return;
    activeUid = uid;
    render();
  }
  function refresh(force=false) {
    const engine = window.chrgeOpportunityIntelligence;
    if (!engine) return 0;
    const candidates = engine.candidates();
    // Permit sources can be refreshed asynchronously; rebuild after notification.
    const key = candidates.length + ':' + (candidates[0]?.id || '') + ':' + (candidates.at(-1)?.id || '');
    if (!force && key === lastToken) { render(); return records.length; }
    const seen = new Set(), next = [];
    for (const raw of candidates) {
      const item = engine.normalize(raw, raw.kind || 'permit');
      if (!item) continue;
      // The original tender snapshot uses p=published and c=closing.
      // Do not confuse these with the permit's compact date fields.
      if (item.kind === 'tender') {
        item.publishedDate = item.publishedDate || raw.p || '';
        item.closingDate = item.closingDate || raw.c || '';
        item.status = item.status || raw.status || '';
        item.city = item.city || (Array.isArray(raw.r) ? raw.r.join(', ') : '');
      }
      const identifier = item.kind + ':' + (item.id || [item.city,item.address,item.description].join(':'));
      if (seen.has(identifier)) continue;
      seen.add(identifier);
      const s = sourceInfo(raw,item);
      const text = [item.title,item.description,item.city,item.address,item.permitType].join(' ').toLowerCase();
      const date = validDate(item.kind === 'tender'
        ? item.publishedDate : (item.issuedDate || item.appliedDate));
      next.push({...item,key:identifier,types:mode(item),contact:contact(raw),source:s,date,searchText:text});
    }
    records = next;
    lastToken = key;
    render();
    return records.length;
  }
  const stageNames = {new:'New',research:'Researching',contacted:'Contacted',meeting:'Meeting',won:'Won',lost:'Lost'};
  const viewState = () => {
    const q = filters.query.toLowerCase().split(/\s+/).filter(Boolean).slice(0,12);
    let subset = records.filter(i => {
      if (closedTender(i)) return false;
      if (filters.freshness !== 'all' && (!i.date || i.date < cutoff(filters.freshness))) return false;
      if (filters.category !== 'all' && !i.types.includes(filters.category)) return false;
      if (filters.city && !i.city.toLowerCase().includes(filters.city.toLowerCase())) return false;
      if (q.length && !q.every(term => i.searchText.includes(term))) return false;
      if (filters.stage !== 'all' && (pipeline()[i.key]?.stage || 'none') !== filters.stage) return false;
      return true;
    });
    // Only a record's direct text and dates contribute to relevance; never AI conjecture.
    const score = x => {
      const terms = q.filter(Boolean);
      return terms.reduce((s,w) => s + (x.description.toLowerCase().includes(w)?4:0) + (x.title.toLowerCase().includes(w)?3:0),0);
    };
    if (filters.sort === 'old') subset.sort((a,b) => a.date-b.date);
    else if (filters.sort === 'az') subset.sort((a,b) => (a.title||a.description).localeCompare(b.title||b.description));
    else if (filters.sort === 'relevant') subset.sort((a,b) => score(b)-score(a) || b.date-a.date);
    else subset.sort((a,b) => b.date-a.date);
    return subset;
  };
  function render() {
    if (!host.isConnected) return;
    const filtered = viewState();
    const counts = node('div','chi-metrics');
    const metrics = [
      ['Recent records (90 days)',records.filter(i => i.date && i.date >= cutoff(90) && !closedTender(i)).length.toLocaleString()],
      ['Matching results',filtered.length.toLocaleString()],
      ['With source links',filtered.filter(i=>i.source.href).length.toLocaleString()],
      ['Source-listed companies',filtered.filter(i=>i.contact.company).length.toLocaleString()]
    ];
    for (const [label,value] of metrics) {const card=node('div','chi-metric');card.append(node('small','',label),node('strong','',value));counts.append(card);}
    $('chiMetrics').replaceChildren(counts);
    const list = $('chiList');list.replaceChildren();
    $('chiSummary').textContent = 'Showing '+Math.min(filtered.length,60)+' of '+filtered.length+' matches · '+
      (filters.freshness==='all'?'Historical records included':'Last '+filters.freshness+' days only')+
      ' · '+(activeUid?'Local pipeline':'Sign in for local pipeline');
    const freshest = records.reduce((n,i)=>!closedTender(i)?Math.max(n,i.date):n,0);
    const outdated = !freshest || freshest < cutoff(14);
    $('chiFreshnessNote').textContent = outdated
      ? 'DATA WARNING: The newest dated record is '+(freshest?new Date(freshest).toLocaleDateString():'unknown')+
        '. This does NOT mean the source was refreshed recently. The live backend must ingest newer municipal permits and tenders.'
      : 'Newest recorded event date: '+new Date(freshest).toLocaleDateString()+
        '. Record date is not proof of a fresh source sync. Confirm on the official source.';
    $('chiFreshnessNote').className = outdated?'chi-freshness chi-freshness-warning':'chi-freshness';
    for (const item of filtered.slice(0,60)) {
      const card = node('article','chi-card');
      const main = node('div','chi-card-main');
      const tags = node('div','chi-tags');
      tags.append(node('span','chi-tag',item.kind==='tender'?'Tender':'Permit'));
      tags.append(node('span','chi-tag subtle',item.types.filter(t=>t!=='commercial')[0]||'Commercial'));
      tags.append(node('span','chi-tag chi-age',freshnessText(item)));
      const title = node('h3','',item.description||item.title||'Opportunity');
      const meta = node('p','chi-meta',[item.city||'City unavailable',item.address,item.appliedDate||item.issuedDate||item.publishedDate||'Date unavailable'].filter(Boolean).join(' · '));
      const provenance = node('p','chi-evidence',item.source.quality==='recorded'?'Recorded source link available':item.source.quality==='dataset'?'Dataset-level link only':'No direct source link in record');
      main.append(tags,title,meta,provenance);
      const actions=node('div','chi-actions');
      const btn=node('button','chi-button chi-secondary','Review lead');btn.type='button';btn.addEventListener('click',()=>openLead(item));actions.append(btn);
      if (item.source.href) {const a=node('a','chi-link','Open '+(item.source.quality==='dataset'?'dataset':'recorded source'));a.href=item.source.href;a.target='_blank';a.rel='noopener noreferrer';actions.append(a);}
      card.append(main,actions);list.append(card);
    }
    if (!filtered.length) list.append(node('p','chi-empty','No matching opportunities in the loaded records. Try another city or keyword.'));
    $('chiExport').disabled = !filtered.length;
    if (selectedId) { const item=records.find(r=>r.key===selectedId); if (item) showDetail(item); }
  }
  function field(panel, label, value) {
    if (!value) return;
    const wrap=node('div','chi-field');wrap.append(node('span','',label),node('p','',value));panel.append(wrap);
  }
  function openLead(item) {selectedId=item.key;showDetail(item);$('chiDetail').hidden=false;$('chiDetail').scrollIntoView({behavior:'smooth',block:'nearest'});}
  function showDetail(item) {
    const box=$('chiDetailBody');box.replaceChildren();
    const facts=node('div','chi-detail-grid');
    field(facts,'Reference',item.id||'Not recorded');
    field(facts,'Municipality',item.city||'Not recorded');
    field(facts,'Address',item.address||'Not recorded');
    field(facts,'Status',item.status||'Not recorded');
    field(facts,'Freshness',freshnessText(item));
    if (item.kind==='tender') field(facts,'Tender closing date',item.closingDate||'Not recorded');
    field(facts,'Application / issue date',item.appliedDate||item.issuedDate||'Not recorded');
    field(facts,'Project value (as recorded)',item.projectValue||'Not recorded');
    field(facts,'Work description',item.description||item.title);
    field(facts,'Public applicant / contractor company',item.contact.company||'Not listed in the record');
    field(facts,'Public business email',item.contact.email||'Not listed in the record');
    field(facts,'Public business phone',item.contact.phone||'Not listed in the record');
    const rule = item.types.includes('solar') ? (solarRE.test(item.searchText)?'Solar mentioned in record':'Potential roof/electrical work, solar not confirmed'):
      item.types.includes('residential')?'Residential terms present; land use not independently verified':
      item.types.includes('franchise')?'Possible tenant opening; no franchise affiliation confirmed':
      item.types.includes('property')?'Development-related terms; ownership and project feasibility not verified':
      'Listed because record matches selected keyword/category; not independently qualified';
    field(facts,'CHRGE assessment (inference)',rule);
    field(facts,'Source status',item.source.quality==='dataset'?'A dataset link is available, not a direct permit detail link':item.source.quality==='recorded'?'Source link recorded; not independently validated':'No direct source URL is present');
    box.append(facts);
    const row=node('div','chi-detail-actions');
    if (item.source.href) {const a=node('a','chi-button chi-secondary','Open '+(item.source.quality==='dataset'?'dataset':'recorded source'));a.href=item.source.href;a.target='_blank';a.rel='noopener noreferrer';row.append(a);}
    else if (item.id) {const a=node('a','chi-button chi-secondary','Web search by permit ID (not official)');a.href='https://www.google.com/search?q='+encodeURIComponent([item.city,'permit',item.id].join(' '));a.target='_blank';a.rel='noopener noreferrer';row.append(a);}
    const google = node('a','chi-button chi-secondary','Find public business details');google.href='https://www.google.com/search?q='+encodeURIComponent([item.contact.company || item.address,item.city,'contractor business contact'].filter(Boolean).join(' '));google.target='_blank';google.rel='noopener noreferrer';row.append(google);
    box.append(row);
    const saved = pipeline()[item.key] || {};
    const stage=$('chiStage'),notes=$('chiNotes');stage.value=saved.stage||'none';notes.value=saved.notes||'';
    $('chiSave').disabled = !activeUid;
    $('chiSaveState').textContent = activeUid?'Pipeline notes stay on this device for this signed-in account.':'Sign in to save pipeline progress; no data is sent to a server.';
  }
  function exportCsv() {
    const headings=['kind','reference','city','address','description','date','status','source_url','source_type','company','pipeline_stage'];
    const esc = value => {
      let s=String(value??'').replace(/[\r\n]+/g,' ').slice(0,400);
      if (/^[\s]*[=+\-@]/.test(s)) s="'"+s;
      return '"'+s.replace(/"/g,'""')+'"';
    };
    const data = viewState().slice(0,5000).map(i=>[
      i.kind,i.id,i.city,i.address,i.description||i.title,i.date?new Date(i.date).toISOString().slice(0,10):'',i.status,i.source.href,i.source.quality,i.contact.company,pipeline()[i.key]?.stage||''
    ]);
    const csv='\ufeff'+[headings,...data].map(row=>row.map(esc).join(',')).join('\r\n');
    const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});
    const url=URL.createObjectURL(blob);
    const a=node('a');a.href=url;a.download='chrge-opportunities.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  function init() {
    host.innerHTML=`<div class="chi-header"><div><span class="chi-eyebrow">CHRGE · RESEARCH WORKSPACE</span><h2>Opportunity Intelligence</h2><p>Explore permits, tenders, solar, residential, franchise and development signals. All insights are grounded in available records, not generated facts.</p></div><div class="chi-label">LOCAL RESEARCH PREVIEW</div></div><p id="chiFreshnessNote" class="chi-freshness" role="status"></p><div id="chiMetrics"></div><div class="chi-filters"><label>Industry / signal<select id="chiCategory"></select></label><label>City<input id="chiCity" type="search" placeholder="e.g. Toronto" autocomplete="off"></label><label>Keywords<input id="chiQuery" type="search" placeholder="e.g. dental clinic" autocomplete="off"></label><label>Record age<select id="chiFreshness"><option value="30">Last 30 days</option><option value="90" selected>Last 90 days</option><option value="180">Last 180 days</option><option value="all">Include older records</option></select></label><label>Sort by<select id="chiSort"><option value="relevant">Most relevant / recent</option><option value="new">Newest first</option><option value="old">Oldest first</option><option value="az">A–Z</option></select></label><label>Pipeline stage<select id="chiFilterStage"><option value="all">All stages</option><option value="none">Not yet tracked</option><option value="new">New</option><option value="research">Researching</option><option value="contacted">Contacted</option><option value="meeting">Meeting</option><option value="won">Won</option><option value="lost">Lost</option></select></label></div><div class="chi-toolbar"><p id="chiSummary" role="status"></p><button class="chi-button chi-secondary" type="button" id="chiExport">Export filtered CSV</button></div><div id="chiList"></div><section id="chiDetail" class="chi-detail" hidden><div class="chi-detail-head"><h3>Opportunity review</h3><button type="button" id="chiClose" aria-label="Close opportunity review">Close</button></div><div id="chiDetailBody"></div><div class="chi-pipeline"><h4>Local sales pipeline</h4><label>Stage<select id="chiStage"><option value="none">Not tracked</option><option value="new">New</option><option value="research">Researching</option><option value="contacted">Contacted</option><option value="meeting">Meeting</option><option value="won">Won</option><option value="lost">Lost</option></select></label><label>Notes<textarea id="chiNotes" maxlength="2000" rows="3" placeholder="Research notes, next action, follow-up"></textarea></label><div class="chi-detail-actions"><button class="chi-button" type="button" id="chiSave">Save lead progress</button><span id="chiSaveState" role="status"></span></div></div></section><p class="chi-footnote">No automatic lead enrichment, messaging, permit verification, valuation or AI provider calls are active. Source links and contact fields may be incomplete; always verify before contacting a business.</p>`;
    const select=$('chiCategory');
    for (const [key,name] of categories) {const o=node('option','',name);o.value=key;select.append(o);}
    for (const [id,key,evt] of [['chiCategory','category','change'],['chiCity','city','input'],['chiQuery','query','input'],['chiSort','sort','change'],['chiFreshness','freshness','change'],['chiFilterStage','stage','change']]) {
      $(id).addEventListener(evt,()=>{filters[key]=$(id).value;render();});
    }
    $('chiExport').addEventListener('click',exportCsv);
    $('chiClose').addEventListener('click',()=>{selectedId='';$('chiDetail').hidden=true;});
    $('chiSave').addEventListener('click',()=>{
      try {setPipeline(selectedId,$('chiStage').value,$('chiNotes').value);$('chiSaveState').textContent='Saved locally for this account.';render();}
      catch (error) {$('chiSaveState').textContent=error.message||'Unable to save.';}
    });
    document.addEventListener('chrge:permits-updated',()=>refresh(true));
    window.addEventListener('chrge:tender-status',()=>refresh(true));
    window.addEventListener('chrge:saved-changed',()=>{ if (!host.hidden) render(); });
    window.addEventListener('hashchange',()=>{if (location.hash==='#intelligence') {syncAuth();refresh(true);}});
    window.chrgeIntelligenceHub=Object.freeze({refresh,records:()=>records.slice(),mode:'local-read-only',cloudWritesEnabled:false,freshness:'record-date-filtered'});
    syncAuth();refresh(true);
  }
  if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();
