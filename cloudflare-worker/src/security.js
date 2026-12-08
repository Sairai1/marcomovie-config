// Public CMS endpoints only. URL() canonicalizes decimal/hex IPv4 literals.
export function isPublicHttpsEndpoint(value) {
  try {
    const u=new URL(value);
    if(u.protocol!=="https:"||u.username||u.password||u.port||u.hash)return false;
    const host=u.hostname.toLowerCase().replace(/\.$/,"");
    if(!host||host.length>253||!host.includes(".")||host.includes(":")||
       host.startsWith("[")||!/^([a-z0-9-]+\.)+[a-z0-9-]+$/.test(host))return false;
    if(host.split(".").some(label=>!label||label.startsWith("-")||label.endsWith("-")))return false;
    if(/\.(?:localhost|local|internal|test|invalid|example|onion|home|lan|arpa)$/.test(host))return false;
    if(host==="raw.githubusercontent.com"||host==="localhost")return false;
    // Do not allow literal IPv4 (including alternate representations) as CMS hosts.
    if(/^\d+\.\d+\.\d+\.\d+$/.test(host))return false;
    if(/^\d+$/.test(host.split(".").at(-1)))return false;
    return true;
  }catch{return false;}
}

// Rate limit expensive CMS calls before fetching remote catalogues.
// A Cloudflare binding is preferred: its counters are shared across isolates
// in the same Cloudflare location. No client-controlled headers are trusted.
export async function allowRequest(request,env,kind){
  const limiter=env?.CMS_RATE_LIMITER;
  if(!limiter||typeof limiter.limit!=="function")return true;
  const ip=request.headers.get("CF-Connecting-IP")||"unknown";
  // Distinct budgets for details and searches; avoid blocking playback after
  // several ordinary searches from one mobile connection.
  const key=ip+"|"+kind;
  const result=await limiter.limit({key});
  return result.success===true;
}
