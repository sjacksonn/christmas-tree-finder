// Returns the map city nearest to the visitor, using Cloudflare's IP location.
const C={ldn:[51.505,-0.115],man:[53.47,-2.25],liv:[53.41,-2.93],edi:[55.94,-3.20],nyc:[40.725,-73.975],la:[34.07,-118.33],chi:[41.92,-87.68]};
const rad=d=>d*Math.PI/180;
function km(a,b){const dLat=rad(b[0]-a[0]),dLon=rad(b[1]-a[1]);const h=Math.sin(dLat/2)**2+Math.cos(rad(a[0]))*Math.cos(rad(b[0]))*Math.sin(dLon/2)**2;return 12742*Math.asin(Math.sqrt(h))}
export function onRequestGet({request}){
  const cf=request.cf||{},lat=parseFloat(cf.latitude),lon=parseFloat(cf.longitude);
  let city=null;
  if(isFinite(lat)&&isFinite(lon)){let best=1e9;for(const k in C){const d=km([lat,lon],C[k]);if(d<best){best=d;city=k}}}
  else if(cf.country==="US")city="nyc";else if(cf.country)city="ldn";
  return new Response(JSON.stringify({city}),{headers:{"content-type":"application/json","cache-control":"private, no-store"}});
}
