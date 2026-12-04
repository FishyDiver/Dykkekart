/* SeaHunter service worker (v161): faster reopening, and the map keeps working with poor coverage.
   - The app itself (index.html, config.js, ddm.json): always fetched fresh when online, so a new upload shows straight away.
     The saved copy is only used if the network fails or takes more than 4 seconds.
   - Map libraries and fonts: saved once and reused (their addresses contain the version).
   - Map tiles from open map services: saved as they are seen (up to about 4000), reused for 30 days.
     Esri satellite pictures are not saved here (their terms); the browser's normal cache still applies.
   - Crew data (Supabase), weather, tide and all other live data: never saved here, always live.
   - Parts of ddm.pack (byte ranges) go straight to the network. */
const V="sh-v163",APP=V+"-app",LIB=V+"-lib",TILE="sh-tiles-1",TILE_MAX=4000,TILE_AGE=30*864e5;
const LIB_HOSTS=["cdn.jsdelivr.net","cdnjs.cloudflare.com","fonts.googleapis.com","fonts.gstatic.com"];
const TILE_HOSTS=["cache.kartverket.no","tiles.emodnet-bathymetry.eu","ows.emodnet-bathymetry.eu","wms.geonorge.no","julkinen.traficom.fi","gis.charttools.noaa.gov","tiles.openseamap.org","tiles.openfreemap.org","gibs.earthdata.nasa.gov","gis.fiskeridir.no","kart.miljodirektoratet.no","geo.ngu.no"];
self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k!==APP&&k!==LIB&&k!==TILE)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener("fetch",e=>{const q=e.request;if(q.method!=="GET"||q.headers.has("range"))return;
  let u;try{u=new URL(q.url)}catch(_){return}
  if(u.origin===location.origin){const f=u.pathname.split("/").pop();
    if(q.mode==="navigate"||f===""||f==="index.html"||f==="config.js"||f==="ddm.json")return e.respondWith(fresh(q));
    return}
  if(LIB_HOSTS.includes(u.hostname))return e.respondWith(u.pathname.includes("supabase-js")?swr(q,LIB):keep(q,LIB));
  if(TILE_HOSTS.includes(u.hostname))return e.respondWith(tile(q))});
/* network first; the saved copy if offline or slow */
async function fresh(q){const c=await caches.open(APP),k=q.mode==="navigate"?new URL("index.html",location).href:q.url;
  /* "no-cache": always ask the server whether there is a newer file (GitHub lets browsers reuse it for 10 minutes otherwise) */
  const net=fetch(q.mode==="navigate"?q.url:q,{cache:"no-cache",credentials:"same-origin"}).then(r=>{if(r.ok)c.put(k,r.clone()).catch(()=>{});return r});
  const slow=new Promise(res=>setTimeout(res,4000,null));
  try{const r=await Promise.race([net,slow]);if(r)return r}catch(_){}
  const hit=await c.match(k);if(hit)return hit;return net}
async function keep(q,name){const c=await caches.open(name),hit=await c.match(q);if(hit)return hit;const r=await fetch(q);if(r.ok||r.type==="opaque")c.put(q,r.clone()).catch(()=>{});return r}
async function swr(q,name){const c=await caches.open(name),hit=await c.match(q);const net=fetch(q).then(r=>{if(r.ok)c.put(q,r.clone()).catch(()=>{});return r}).catch(()=>null);
  if(hit){e_wait(net);return hit}const r=await net;return r||Response.error()}
function e_wait(p){p.catch(()=>{})}
/* tiles: only saved when the server allows it to be read (no "opaque" copies, they take far too much room) */
let trimT=null;const NOCORS=new Set();
async function tile(q){const host=new URL(q.url).hostname;if(NOCORS.has(host))return fetch(q);const c=await caches.open(TILE),hit=await c.match(q.url);
  if(hit){const at=+(hit.headers.get("sw-at")||0);if(Date.now()-at<TILE_AGE)return hit}
  try{const r=await fetch(q.url,{mode:"cors",credentials:"omit"});
    if(r.ok&&r.type!=="opaque"){const b=await r.blob(),h=new Headers(r.headers);h.set("sw-at",String(Date.now()));
      c.put(q.url,new Response(b,{status:200,headers:h})).catch(()=>{});clearTimeout(trimT);trimT=setTimeout(trim,15000);return new Response(b,{status:200,headers:r.headers})}
    if(hit)return hit;return r}
  catch(_){if(hit)return hit;if(navigator.onLine!==false)NOCORS.add(host);try{return await fetch(q)}catch(e2){return Response.error()}}}
async function trim(){const c=await caches.open(TILE),ks=await c.keys();if(ks.length<=TILE_MAX)return;for(const k of ks.slice(0,ks.length-TILE_MAX))await c.delete(k)}
