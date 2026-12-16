// @ts-nocheck
/* Scoping and feasibility results: ported from the HTML preview. Plot, sample and site figures come from
   /api/analytics/scoping/ (filtered by the global scope); DBH lists, Shannon index, metadata completeness,
   weekly module counts and feasibility costs are generated dummy data until those fields are collected. */
import { card, esc, fmt, mean, sum } from "./kit";

export function scopingHTML(DATA) {
const D0 = DATA;
const PLOTS = D0.plots, SAMPLES = D0.samples, SITES = D0.sites, PROV = D0.provinces;
const INTV = Object.entries(D0.interventions || {}).map(([site, ha]) => ({ site, ha }));
const DEP = ["0–10", "10–20", "20–30"];
const FP = () => PLOTS;
const ph = () => "";
const V = {};


const SCC=['#1f9d63','#2f7fb0','#f2a516','#e4572e','#7a4fd0','#17a2b8','#e0558a','#8a9a2b'];
const TRC={Degraded:'#e4572e',Restoring:'#f2a516',Intact:'#1f9d63'};
const srng=(s=>()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296})(20261215);
const srn=(a,b)=>a+srng()*(b-a);
const nf=(v,d=0)=>v==null||isNaN(v)?'—':fmt(v,d);
// --- dummy data that is not already in the platform tables ---
const DBH=PLOTS.map(p=>{const n={Degraded:6,Restoring:14,Intact:24}[p.tr];return Array.from({length:Math.round(n*srn(.6,1.4))},()=>+Math.min(140,5+(-Math.log(1-srng()))*({Degraded:9,Restoring:13,Intact:21}[p.tr])).toFixed(1))});
const SHAN=PLOTS.map(p=>+({Degraded:1.6,Restoring:2.2,Intact:2.8}[p.tr]*srn(.82,1.18)).toFixed(2));
const META=['Device ID','Enumerator','Start/end time','GPS point','Altitude','GPS accuracy','4 cardinal photos','Province & site'];
const METAP={};PROV.forEach(p=>{METAP[p.id]=META.map((m,i)=>Math.min(100,Math.round([99,98,100,97,72,95,84,99][i]*srn(.93,1.03))))});
const RULES0=[['GPS accuracy < 10 m',.86,.08],['DBH within 5–300 cm',.95,.03],['Barcode format RS-#####',.97,.01],['Consent recorded (POPIA)',.92,.05],['Four cardinal photos',.84,.1],['Required fields complete',.9,.07],['Plot ID matches register',.88,.06]];
const WEEKS=Array.from({length:12},(_,i)=>{const d=new Date(2026,8,21+i*7);return d.toISOString().slice(5,10)});
const WMOD={Biomass:[],Biodiversity:[],'Soil carbon':[]};WEEKS.forEach((w,i)=>{const base=6+i*1.6;WMOD.Biomass.push(Math.round(base*srn(.8,1.2)));WMOD.Biodiversity.push(Math.round(base*.85*srn(.8,1.2)));WMOD['Soil carbon'].push(Math.round(base*.7*srn(.8,1.2)))});
const STDS0=[['CCB','Climate, Community & Biodiversity','#17a2b8'],['VCS','Verra VCS (VM0047)','#2f7fb0'],['Gold Standard','Gold Standard A/R','#f2a516'],['Plan Vivo','Plan Vivo','#7a4fd0']];
const REQ0=['Additionality','Baseline','Leakage','Permanence & buffer','Monitoring plan','Uncertainty','Community & safeguards','Biodiversity co-benefits','Tenure & carbon rights'];
const READY0={'CCB':[70,78,64,72,80,66,92,90,74],'VCS':[84,88,76,82,86,80,70,58,74],'Gold Standard':[78,80,70,76,82,74,86,72,70],'Plan Vivo':[66,72,60,64,78,58,94,80,68]};
const FEAS=Object.fromEntries(SITES.map(s=>[s.id,{area:srn(200,1500),cpha:srn(4,14),bonus:srn(0,20)}]));
const noop=0;const LIGHT=v=>v>=80?['Met','#1f9d63']:v>=65?['Partial','#f2a516']:['Gap','#e4572e'];

// --- chart helpers (SVG strings) ---
const legend=items=>`<div class="lg">${items.map(([l,c])=>`<span><i style="background:${c}"></i>${esc(l)}</span>`).join('')}</div>`;
function donut(parts,{size=200,centre='',sub=''}={}){const tot=sum(parts.map(p=>p.v))||1;let a=-Math.PI/2,g='';const R0=size/2-6,r0=R0*.62,c=size/2;
 parts.forEach(p=>{const da=p.v/tot*2*Math.PI;if(da<=0)return;const a2=a+da,L=da>Math.PI?1:0;const P=(r,t)=>`${(c+r*Math.cos(t)).toFixed(1)},${(c+r*Math.sin(t)).toFixed(1)}`;
  g+=`<path d="M${P(R0,a)}A${R0},${R0} 0 ${L} 1 ${P(R0,a2-.0001)}L${P(r0,a2-.0001)}A${r0},${r0} 0 ${L} 0 ${P(r0,a)}Z" fill="${p.c}" stroke="var(--pn)" stroke-width="2"><title>${esc(p.l)}: ${p.v} (${Math.round(p.v/tot*100)}%)</title></path>`;a=a2});
 return`<div class="dn"><svg viewBox="0 0 ${size} ${size}" width="${size}" role="img" aria-label="${esc(parts.map(p=>p.l+' '+p.v).join(', '))}">${g}<text x="${c}" y="${c-2}" text-anchor="middle" class="dnv">${centre}</text><text x="${c}" y="${c+18}" text-anchor="middle" class="ax">${sub}</text></svg>${legend(parts.map(p=>[`${p.l} · ${p.v} (${Math.round(p.v/tot*100)}%)`,p.c]))}</div>`}
function gbars(groups,series,{u='',h=240,d=0}={}){const W=600,L=44,B=40,T=26;const mx=Math.max(...groups.flatMap(g=>series.map(s=>g.v[s[0]]||0)))*1.1||1;const gw=(W-L-10)/groups.length,bw=Math.min(26,(gw-14)/series.length);let g='';
 for(let i=0;i<=4;i++){const y=T+(h-T-B)*(1-i/4);g+=`<line x1="${L}" x2="${W-6}" y1="${y}" y2="${y}" stroke="var(--ln)"/><text x="${L-6}" y="${y+4}" class="ax" text-anchor="end">${fmt(mx*i/4,0)}</text>`}
 groups.forEach((gr,i)=>{const x0=L+gw*i+(gw-bw*series.length)/2;series.forEach(([k,c],j)=>{const v=gr.v[k]||0,bh=(h-T-B)*v/mx;g+=`<rect x="${(x0+j*bw).toFixed(1)}" y="${(h-B-bh).toFixed(1)}" width="${(bw-2).toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${c}"><title>${esc(gr.l)} · ${esc(k)}: ${fmt(v,d)} ${u}</title></rect>`});
  g+=`<text x="${(L+gw*i+gw/2).toFixed(0)}" y="${h-B+16}" class="ax" text-anchor="middle">${esc(gr.l.length>16?gr.l.slice(0,15)+'…':gr.l)}</text>`});
 return`<svg viewBox="0 0 ${W} ${h}" class="ch" role="img" aria-label="Grouped bar chart">${g}<text x="6" y="10" class="ax">${u}</text></svg>${legend(series)}`}
function hstack(rows,cats,{pct=true}={}){return`<div class="hs">${rows.map(r=>{const t=sum(cats.map(c=>r.v[c[0]]||0))||1;return`<div class="hsr"><span class="hsl">${esc(r.l)}</span><span class="hsb">${cats.map(([k,c])=>{const w=(r.v[k]||0)/t*100;return w>0?`<i style="width:${w}%;background:${c}" title="${esc(r.l)} · ${esc(k)}: ${Math.round(w)}%">${w>=9?Math.round(w)+'%':''}</i>`:''}).join('')}</span></div>`}).join('')}</div>${legend(cats)}`}
function stackcols(labels,series,{h=230,u=''}={}){const W=600,L=40,B=34,T=26;const tot=labels.map((_,i)=>sum(series.map(s=>s[2][i])));const mx=Math.max(...tot)*1.1||1;const cw=(W-L-8)/labels.length;let g='';
 for(let i=0;i<=4;i++){const y=T+(h-T-B)*(1-i/4);g+=`<line x1="${L}" x2="${W-6}" y1="${y}" y2="${y}" stroke="var(--ln)"/><text x="${L-6}" y="${y+4}" class="ax" text-anchor="end">${fmt(mx*i/4,0)}</text>`}
 labels.forEach((l,i)=>{let y=h-B;series.forEach(([k,c,vals])=>{const bh=(h-T-B)*vals[i]/mx;y-=bh;g+=`<rect x="${(L+cw*i+3).toFixed(1)}" y="${y.toFixed(1)}" width="${(cw-6).toFixed(1)}" height="${bh.toFixed(1)}" fill="${c}"><title>Week of ${l} · ${esc(k)}: ${vals[i]}</title></rect>`});if(i%2===0)g+=`<text x="${(L+cw*i+cw/2).toFixed(0)}" y="${h-B+15}" class="ax" text-anchor="middle">${l}</text>`});
 return`<svg viewBox="0 0 ${W} ${h}" class="ch" role="img" aria-label="Stacked columns">${g}<text x="6" y="10" class="ax">${u}</text></svg>${legend(series.map(s=>[s[0],s[1]]))}`}
function lines(xs,series,{h=230,ux='',uy='',xmax}={}){const W=600,L=44,B=36,T=26;const X=xmax||Math.max(...xs);const mx=Math.max(...series.flatMap(s=>s[2]))*1.1||1;const px=x=>L+(W-L-12)*x/X,py=y=>h-B-(h-T-B)*y/mx;let g='';
 for(let i=0;i<=4;i++){const y=T+(h-T-B)*(1-i/4);g+=`<line x1="${L}" x2="${W-6}" y1="${y}" y2="${y}" stroke="var(--ln)"/><text x="${L-6}" y="${y+4}" class="ax" text-anchor="end">${fmt(mx*i/4,0)}</text>`}
 [0,.25,.5,.75,1].forEach(f=>g+=`<text x="${px(X*f).toFixed(0)}" y="${h-B+16}" class="ax" text-anchor="middle">${fmt(X*f,0)}</text>`);
 series.forEach(([k,c,vals])=>{g+=`<path d="M${vals.map((v,i)=>`${px(xs[i]).toFixed(1)},${py(v).toFixed(1)}`).join('L')}" fill="none" stroke="${c}" stroke-width="3" stroke-linejoin="round"/><circle cx="${px(xs[xs.length-1]).toFixed(1)}" cy="${py(vals[vals.length-1]).toFixed(1)}" r="4.5" fill="${c}"><title>${esc(k)}: ${fmt(vals[vals.length-1],0)} ${uy}</title></circle>`});
 return`<svg viewBox="0 0 ${W} ${h}" class="ch" role="img" aria-label="Line chart">${g}<text x="6" y="10" class="ax">${uy}</text><text x="${W-8}" y="${h-4}" class="ax" text-anchor="end">${ux}</text></svg>${legend(series.map(s=>[s[0],s[1]]))}`}
function scatter(pts,{h=260,ux='',uy='',bubble=false}={}){const W=600,L=46,B=38,T=26;const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y);const xr=(Math.max(...xs)-Math.min(...xs))||1;const x0=Math.max(0,Math.min(...xs)-(bubble?xr*.06:0)),x1=Math.max(...xs)+(bubble?xr*.08:0),y0=Math.min(0,Math.min(...ys)),y1=Math.max(...ys)*(bubble?1.12:1.08);const px=x=>L+(W-L-14)*(x-x0)/((x1-x0)||1),py=y=>h-B-(h-T-B)*(y-y0)/((y1-y0)||1);const smax=Math.max(...pts.map(p=>p.s||1));let g='';
 for(let i=0;i<=4;i++){const y=T+(h-T-B)*(1-i/4);g+=`<line x1="${L}" x2="${W-6}" y1="${y}" y2="${y}" stroke="var(--ln)"/><text x="${L-6}" y="${y+4}" class="ax" text-anchor="end">${fmt(y0+(y1-y0)*i/4,y1<5?1:0)}</text>`}
 [0,.25,.5,.75,1].forEach(f=>g+=`<text x="${px(x0+(x1-x0)*f).toFixed(0)}" y="${h-B+16}" class="ax" text-anchor="middle">${fmt(x0+(x1-x0)*f,x1<5?2:0)}</text>`);
 pts.forEach(p=>{const r=bubble?6+18*Math.sqrt((p.s||1)/smax):4.5;g+=`<circle cx="${px(p.x).toFixed(1)}" cy="${py(p.y).toFixed(1)}" r="${r.toFixed(1)}" fill="${p.c}" fill-opacity="${bubble?.55:.8}" stroke="${p.c}"><title>${esc(p.t)}</title></circle>`;if(bubble&&p.lab)g+=`<text x="${px(p.x).toFixed(1)}" y="${(py(p.y)+3).toFixed(1)}" class="bl2" text-anchor="middle">${esc(p.lab)}</text>`});
 return`<svg viewBox="0 0 ${W} ${h}" class="ch" role="img" aria-label="Scatter chart">${g}<text x="6" y="10" class="ax">${uy}</text><text x="${W-8}" y="${h-4}" class="ax" text-anchor="end">${ux}</text></svg>`}
function radar(axes,series,{size=400}={}){const VW=size+220,c=size/2,cx=VW/2,Rr=size/2-40,n=axes.length;const P=(i,f)=>{const a=-Math.PI/2+i*2*Math.PI/n;return[cx+Rr*f*Math.cos(a),c+Rr*f*Math.sin(a)]};let g='';
 [.25,.5,.75,1].forEach(f=>g+=`<polygon points="${axes.map((_,i)=>P(i,f).map(v=>v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="var(--ln)"/>`);
 axes.forEach((a,i)=>{const[x,y]=P(i,1),[tx,ty]=P(i,1.17);g+=`<line x1="${cx}" y1="${c}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--ln)"/><text x="${tx.toFixed(0)}" y="${ty.toFixed(0)}" class="ax" text-anchor="${Math.abs(tx-cx)<8?'middle':tx>cx?'start':'end'}">${esc(a)}</text>`});
 series.forEach(([k,col,vals])=>{g+=`<polygon points="${vals.map((v,i)=>P(i,v/100).map(x=>x.toFixed(1)).join(',')).join(' ')}" fill="${col}" fill-opacity=".14" stroke="${col}" stroke-width="2.5"><title>${esc(k)}</title></polygon>`;vals.forEach((v,i)=>{const[x,y]=P(i,v/100);g+=`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="${col}"><title>${esc(k)} · ${esc(axes[i])}: ${v}%</title></circle>`})});
 return`<svg viewBox="0 0 ${VW} ${size}" class="ch rd" role="img" aria-label="Radar chart of readiness by requirement">${g}</svg>${legend(series.map(s=>[s[0],s[1]]))}`}
function heat(rows,cols,val,colour,{fmtv=v=>v}={}){return`<div class="scroll"><table class="hm"><thead><tr><th></th>${cols.map(c=>`<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r,i)=>`<tr><th>${esc(r)}</th>${cols.map((c,j)=>{const v=val(i,j);const[bg,fg]=colour(v);return`<td style="background:${bg};color:${fg}" title="${esc(r)} · ${esc(c)}: ${fmtv(v)}">${fmtv(v)}</td>`}).join('')}</tr>`).join('')}</tbody></table></div>`}
function ring(v,c,l){const r=42,C=2*Math.PI*r;return`<div class="rg"><svg viewBox="0 0 110 110" width="110" role="img" aria-label="${esc(l)} ${v}%"><circle cx="55" cy="55" r="${r}" fill="none" stroke="var(--ln)" stroke-width="11"/><circle cx="55" cy="55" r="${r}" fill="none" stroke="${c}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${(C*v/100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 55 55)"/><text x="55" y="61" text-anchor="middle" class="rgv">${v}%</text></svg><b>${esc(l)}</b><span>${LIGHT(v)[0]==='Met'?'Ready to validate':LIGHT(v)[0]==='Partial'?'Gaps to close':'Not ready'}</span></div>`}
const ckpis=items=>`<div class="ck">${items.map(([l,v,s,c])=>`<div style="--kc:${c}"><b>${v}</b><span>${esc(l)}</span>${s?`<small>${esc(s)}</small>`:''}</div>`).join('')}</div>`;
const sect=(n,t,sub)=>`<div class="scsec"><span>${n}</span><div><h2>${esc(t)}</h2><p>${esc(sub)}</p></div></div>`;


const RULES = D0.rules && D0.rules.length ? D0.rules.map(([l, p]) => [l, p, Math.round((1 - p) * 0.4 * 1000) / 1000]) : RULES0;
const STDS = D0.standards ? D0.standards.standards.map((x) => [x.key, x.name, x.colour]) : STDS0;
const REQ = D0.standards ? D0.standards.requirements : REQ0;
const READY = D0.standards ? Object.fromEntries(D0.standards.standards.map((x) => [x.key, x.values])) : READY0;
V['analytics-scoping']=()=>{const ps=FP();if(!ps.length)return ph('Scoping and feasibility results','')+'<p class="empty">No plots for this filter.</p>';
 const ix=ps.map(p=>PLOTS.indexOf(p));const gpsOk=ps.filter(p=>p.gps<10).length;const meta=mean(PROV.filter(p=>ps.some(x=>x.prov===p.id)).flatMap(p=>METAP[p.id]));
 const valid=mean(RULES.map(r=>r[1]))*100;const biomes=[...new Set(ps.map(p=>p.biome))];
 // A. capture
 const gcls=[['< 3 m',p=>p.gps<3,'#1f9d63'],['3–5 m',p=>p.gps>=3&&p.gps<5,'#17a2b8'],['5–10 m',p=>p.gps>=5&&p.gps<10,'#f2a516'],['≥ 10 m (re-measure)',p=>p.gps>=10,'#e4572e']].map(([l,f,c])=>({l,v:ps.filter(f).length,c}));
 const provs=PROV.filter(p=>ps.some(x=>x.prov===p.id));
 const A=sect('1','Digital data capture','ReLISA Collect / KoboToolbox forms capture metadata, log GPS and validate every survey on the device and again on the server.')+
  ckpis([['Surveys captured',D0.surveys||ps.length,'digital, no paper','#2f7fb0'],['Metadata complete',nf(meta,0)+'%','8 automatic fields','#17a2b8'],['GPS within 10 m',Math.round(gpsOk/ps.length*100)+'%',`${ps.length-gpsOk} to re-measure`,'#1f9d63'],['Validation pass rate',nf(valid,0)+'%','7 rules','#7a4fd0'],['Median survey time','46 min','start to end time','#f2a516']])+
  `<div class="sg2">${card('GPS accuracy at plot centre',donut(gcls,{centre:Math.round(gpsOk/ps.length*100)+'%',sub:'within 10 m'}),'VCS needs better than 10 m; worse fixes are blocked at approval.')}${card('Validation results by rule',hstack(RULES.map(([l,p,w])=>({l,v:{Pass:p,Warning:w,Fail:1-p-w}})),[['Pass','#1f9d63'],['Warning','#f2a516'],['Fail','#e4572e']]),'Share of surveys passing each automatic check.')}</div>`+
  `<div class="sg2">${card('Surveys received per week, by module',stackcols(WEEKS,[['Biomass','#1f9d63',WMOD.Biomass],['Biodiversity','#7a4fd0',WMOD.Biodiversity],['Soil carbon','#a0522d',WMOD['Soil carbon']]],{u:'surveys'}),'Last 12 weeks.')}${card('Automatic metadata completeness by province',heat(META,provs.map(p=>p.n),(i,j)=>METAP[provs[j].id][i],v=>v>=95?['#1f9d63','#fff']:v>=85?['#8fd19e','#123b25']:v>=75?['#f2c75c','#3d2a00']:['#e4572e','#fff'],{fmtv:v=>v+'%'}),'Altitude is the field most often missing.')}</div>`;
 // B. modules
 const agb=biomes.map(b=>({l:b,v:Object.fromEntries(['Degraded','Restoring','Intact'].map(t=>[t,mean(ps.filter(p=>p.biome===b&&p.tr===t).map(p=>p.agb))||0]))}));
 const bins=[5,10,15,20,30,40,60,80,140];const dbhAll=t=>ix.filter(i=>PLOTS[i].tr===t).flatMap(i=>DBH[i]);
 const dcls=bins.slice(0,-1).map((b,k)=>({l:`${b}–${bins[k+1]}`,v:Object.fromEntries(['Degraded','Restoring','Intact'].map(t=>[t,dbhAll(t).filter(d=>d>=b&&d<bins[k+1]).length]))}));
 const acc=t=>{const P=ps.filter(p=>p.tr===t);const pool=Math.max(...P.map(p=>p.rich),1)*1.9;return Array.from({length:11},(_,k)=>Math.round(pool*(1-Math.exp(-k/3.2))))};
 const soc=['Degraded','Restoring','Intact'].map(t=>{const S=SAMPLES.filter(s=>s.stock!=null&&ps.some(p=>p.id===s.plot&&p.tr===t));return{l:t,v:Object.fromEntries(DEP.map(d=>[d+' cm',mean(S.filter(s=>s.depth===d).map(s=>s.stock))||0]))}});
 const depC={'0–10 cm':'#5b3a1e','10–20 cm':'#a0522d','20–30 cm':'#d9a066'};
 const sp=SAMPLES.filter(s=>s.socp!=null&&ps.some(p=>p.id===s.plot)).slice(0,260).map(s=>({x:s.bd,y:s.socp,c:depC[s.depth+' cm'],t:`${s.id} · ${s.depth} cm · SOC ${s.socp}% · BD ${s.bd}`}));
 const B=sect('2','Modular results','Each survey switches on the modules it needs: biomass inventory, biodiversity assessment and soil carbon sampling.')+
  ckpis([['Trees measured',fmt(sum(ix.map(i=>DBH[i].length))),'DBH ≥ 5 cm','#1f9d63'],['Mean AGB, restoring',nf(mean(ps.filter(p=>p.tr==='Restoring').map(p=>p.agb)),1)+' t/ha','dry matter','#8a9a2b'],['Species recorded',fmt(Math.round(sum(ps.map(p=>p.rich))*.31)),'native, all transects','#7a4fd0'],['Mean Shannon H′',nf(mean(ix.map(i=>SHAN[i])),2),'per plot','#e0558a'],['Soil samples analysed',SAMPLES.filter(s=>s.stock!=null&&ps.some(p=>p.id===s.plot)).length,'3 depths per plot','#a0522d']])+
  `<h3 class="modh" style="--mc:#1f9d63">Biomass inventory</h3><div class="sg2">${card('Above-ground biomass by biome and treatment',gbars(agb,[['Degraded',TRC.Degraded],['Restoring',TRC.Restoring],['Intact',TRC.Intact]],{u:'t DM/ha',d:1}),'Biome-specific allometry from DBH and height.')}${card('Stem diameter (DBH) classes',gbars(dcls,[['Degraded',TRC.Degraded],['Restoring',TRC.Restoring],['Intact',TRC.Intact]],{u:'stems'}),'Restoring plots show many small stems: recruitment is under way.')}</div>`+
  `<h3 class="modh" style="--mc:#7a4fd0">Biodiversity assessment</h3><div class="sg2">${card('Species accumulation by number of transects',lines([0,1,2,3,4,5,6,7,8,9,10],[['Degraded',TRC.Degraded,acc('Degraded')],['Restoring',TRC.Restoring,acc('Restoring')],['Intact',TRC.Intact,acc('Intact')]],{ux:'transects',uy:'species'}),'Curves still rising on restoring land: more transects would add species.')}${card('Diversity per plot',gbars(['Degraded','Restoring','Intact'].map(t=>({l:t,v:{'Richness (species)':mean(ps.filter(p=>p.tr===t).map(p=>p.rich)),'Shannon H′ × 10':mean(ix.filter(i=>PLOTS[i].tr===t).map(i=>SHAN[i]))*10,'Acoustic complexity ÷ 10':mean(ps.filter(p=>p.tr===t).map(p=>p.aci))/10}})),[['Richness (species)','#7a4fd0'],['Shannon H′ × 10','#e0558a'],['Acoustic complexity ÷ 10','#17a2b8']],{d:1}),'Three indices scaled to share one axis.')}</div>`+
  `<h3 class="modh" style="--mc:#a0522d">Soil carbon sampling</h3><div class="sg2">${card('Soil organic carbon stock by depth',gbars(soc,Object.entries(depC),{u:'tC/ha',d:1}),'Equivalent soil mass basis, 0–30 cm in three increments.')}${card('SOC % against bulk density',scatter(sp,{ux:'bulk density g/cm³',uy:'SOC %'})+legend(Object.entries(depC)),'Each dot is one lab sample, coloured by depth.')}</div>`;
 // C. standards
 const overall=STDS.map(([k,,c])=>[k,c,Math.round(mean(READY[k]))]);
 const C=sect('3','Carbon standard compliance','Readiness against CCB, VCS, Gold Standard and Plan Vivo requirements, from the evidence already in the platform.')+
  `<div class="rgs">${overall.map(([k,c,v])=>ring(v,c,k)).join('')}</div>`+
  `<div class="sg2">${card('Readiness by requirement',radar(REQ,STDS.map(([k,,c])=>[k,c,READY[k]])),'Percentage of each requirement area with evidence in place.')}${card('Requirement checklist',heat(REQ,STDS.map(s=>s[0]),(i,j)=>READY[STDS[j][0]][i],v=>{const[,c]=LIGHT(v);return[c,v>=65&&v<80?'#3d2a00':'#fff']},{fmtv:v=>v+'%'})+legend([['Met (80 %+)','#1f9d63'],['Partial (65–79 %)','#f2a516'],['Gap (below 65 %)','#e4572e']]),'Share of each requirement with evidence in place.')}</div>`+
  card('Largest gaps to close before validation',`<div class="gaps">${STDS.flatMap(([k,,c])=>REQ.map((r,i)=>({k,c,r,v:READY[k][i]}))).sort((a,b)=>a.v-b.v).slice(0,6).map(g=>`<div style="--gc:${g.c}"><b>${esc(g.k)}</b><span>${esc(g.r)}</span><em>${g.v}%</em></div>`).join('')}</div>`);
 // D. feasibility
 const sites=SITES.filter(s=>ps.some(p=>p.site===s.id));const bc={};biomes.forEach((b,i)=>bc[b]=SCC[i%SCC.length]);
 const fe=sites.map(s=>{const P=ps.filter(p=>p.site===s.id);const gain=(mean(P.filter(p=>p.tr==='Intact').map(p=>p.tco2))||0)-(mean(P.filter(p=>p.tr==='Degraded').map(p=>p.tco2))||0);const F=FEAS[s.id];const area=sum(INTV.filter(v=>v.site===s.id).map(v=>v.ha))||F.area;const cost=area*F.cpha;const score=Math.round(Math.min(100,Math.max(5,gain/4+mean(P.map(p=>p.gps<10?100:60))/5+F.bonus)));return{s,gain,area,cost,score}});
 const D=sect('4','Feasibility','Where restoration is worth doing: carbon gap between degraded and intact land, area available and cost.')+
  `<div class="sg2">${card('Carbon gap, restorable area and cost by site',scatter(fe.map(f=>({x:f.area,y:f.gain,s:f.cost,c:bc[f.s.biome],lab:f.s.id,t:`${f.s.id} ${f.s.name} · ${f.s.biome} · gap ${fmt(f.gain,0)} tCO₂e/ha · ${fmt(f.area,0)} ha · cost R${fmt(f.cost/1000,1)} m`})),{ux:'restorable area (ha)',uy:'carbon gap tCO₂e/ha',bubble:true,h:300})+legend(biomes.map(b=>[b,bc[b]])),'Bubble size: estimated cost. Top-right sites give the most carbon over the most land.')}${card('Site feasibility scores',`<div class="fs">${fe.sort((a,b)=>b.score-a.score).map(f=>{const[t,c]=f.score>=70?['Go','#1f9d63']:f.score>=50?['Conditional','#f2a516']:['Not yet','#e4572e'];return`<div class="fsr"><span>${f.s.id} ${esc(f.s.name)}</span><span class="fsb"><i style="width:${f.score}%;background:${c}"></i></span><b>${f.score}</b><em style="background:${c}">${t}</em></div>`}).join('')}</div>`,'Score combines carbon gap, data quality and cost per hectare.')}</div>`;
 return ph('Scoping and feasibility results','Expected analytical results for the scoping and feasibility assessments: digital capture quality, module results and carbon standard readiness.')+`<p class="dummy" style="display:inline-block;margin:-6px 0 14px">All figures on this page are dummy data</p>`+A+B+C+D};

return V['analytics-scoping']();
}
