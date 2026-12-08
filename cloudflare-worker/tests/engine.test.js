import test from "node:test";
import assert from "node:assert/strict";
import {normalize,safeSite,expandTerms,parseCms,mergeResults,encodeId,decodeId,search,details,loadData} from "../src/engine.js";
import worker from "../src/index.js";

const film={id:"cult001",title_cn:"鐵男",title_en:"Tetsuo: The Iron Man",title_ja:"鉄男",aliases:["Tetsuo"]};
const aliases=new Map([["鐵男",["鐵男","Tetsuo: The Iron Man","鉄男"]]]);
const canonical=new Map([["鐵男","cult001"],["tetsuotheironman","cult001"]]);
const site=(key)=>({key,type:1,name:"测试-"+key,api:"https://"+key+".example.org/api.php/provide/vod/",searchable:1,quickSearch:1});
const sources=[site("first"),site("second"),site("third")];
const ok=payload=>new Response(JSON.stringify(payload),{headers:{"Content-Type":"application/json"}});

test("Unicode title normalization",()=>{
 assert.equal(normalize("Tetsuo: The Iron Man"),"tetsuotheironman");
 assert.equal(normalize("鉄 男"),"鉄男");
});
test("Restrict CMS to public HTTPS hosts",()=>{
 assert.equal(safeSite(sources[0]),true);
 assert.equal(safeSite({...sources[0],api:"http://first.example.org"}),false);
 assert.equal(safeSite({...sources[0],api:"https://127.0.0.1/"}),false);
 assert.equal(safeSite({...sources[0],api:"https://localhost/"}),false);
 assert.equal(safeSite({...sources[0],key:"marco_search"}),false);
});
test("Known film expands to other languages, unknown query is not blocked",()=>{
 assert.deepEqual(expandTerms("鐵男",aliases),["鐵男","Tetsuo: The Iron Man","鉄男"]);
 assert.deepEqual(expandTerms("全新冷門片",aliases),["全新冷門片"]);
});
test("CMS JSON and XML list parsing",()=>{
 assert.equal(parseCms(JSON.stringify({list:[{vod_id:12,vod_name:"鐵男"}]})).length,1);
 assert.equal(parseCms('<?xml version="1.0"?><rss><list><video><id>11</id><name>鐵男</name></video></list></rss>')[0].vod_id,"11");
 assert.deepEqual(parseCms("garbage"),[]);
});
test("Encoded Worker IDs support Unicode and reject arbitrary inputs",()=>{
 const id=encodeId([{k:"first",id:"铁男_01"}]);
 assert.deepEqual(decodeId(id),[{k:"first",id:"铁男_01"}]);
 assert.deepEqual(decodeId("msw1_fake"),[]);
});
test("Merge duplicates by canonical alias and year",()=>{
 const data=mergeResults([
 {site:sources[0],item:{vod_id:"1",vod_name:"鐵男",vod_year:"1989"}},
 {site:sources[1],item:{vod_id:"2",vod_name:"Tetsuo: The Iron Man",vod_year:"1989"}}
 ],"鐵男",canonical);
 assert.equal(data.length,1);
 assert.equal(decodeId(data[0].vod_id).length,2);
});
test("Search executes live CMS lookups and reports source pages",async()=>{
 let calls=0;
 const fetcher=async(url)=>{
  ++calls;
  const host=new URL(url).hostname;
  const id=host.split(".")[0];
  return ok({list:[{vod_id:id,vod_name:"鐵男",vod_year:"1989"}]});
 };
 const data={sites:sources,aliases,canonical};
 const result=await search("鐵男",1,data,{fetcher,limit:2,concurrency:2});
 assert.equal(result.pagecount,2);
 assert.equal(result.sourceCount,2);
 assert.equal(result.list.length,1);
 assert.equal(decodeId(result.list[0].vod_id).length,2);
 const page2=await search("鐵男",2,data,{fetcher,limit:2,concurrency:1});
 assert.equal(page2.sourceCount,1);
 assert.equal(page2.list.length,1);
 assert.equal(calls,3);
});
test("Standard CMS fallback attempts ac=videolist if ac=detail returned empty",async()=>{
 let calls=0;
 const fetcher=async (url,opts)=>{
  assert.equal(opts.redirect,"manual");
  ++calls;
  return ok({list:new URL(url).searchParams.get("ac")==="videolist"?
    [{vod_id:"123",vod_name:"未知新电影"}]:[]});
 };
 const found=await search("未知新电影",1,{sites:sources.slice(0,1),
  aliases:new Map(),canonical:new Map()},{fetcher,limit:1});
 assert.equal(calls,2);
 assert.equal(found.list.length,1);
});
test("Detail loads original playback URL without proxying media",async()=>{
 const id=encodeId([{k:"first",id:"alpha"}]);
 const fetcher=async()=>ok({list:[{vod_id:"alpha",vod_name:"鐵男",vod_play_from:"本人媒体",
    vod_play_url:"正片$https://first.example.org/video.mp4"}]});
 const found=await details(id,{sites:sources},fetcher);
 assert.equal(found.length,1);
 assert.match(found[0].vod_play_url,/first.example.org\/video.mp4/);
});
test("Load config removes circular self-source",async()=>{
 const config={sites:[site("first"),{...site("second"),key:"marco_search"}]};
 const mock=async (url,opts)=>{assert.equal(opts.redirect,"manual");return ok(url.endsWith("all.json")?config:{films:[film]});};
 const data=await loadData(mock,{noCache:true,configUrl:"https://example.org/all.json",
   catalogUrl:"https://example.org/cult.json"});
 assert.equal(data.sites.length,1);
 assert(data.aliases.has("鐵男"));
});
test("Worker router recognizes ac=detail&wd as a search request",async()=>{
 const original=globalThis.fetch;
 const config={sites:[site("first")]};
 globalThis.fetch=async url=>{
  if(String(url).endsWith("/all.json"))return ok(config);
  if(String(url).endsWith("/cult-films.json"))return ok({films:[film]});
  if(String(url).includes("first.example.org"))return ok({list:[{vod_id:1,vod_name:"鐵男"}]});
  throw new Error("unexpected request "+String(url));
 };
 try {
  const response=await worker.fetch(new Request("https://unit.test/api.php/provide/vod/?ac=detail&wd=%E9%90%B5%E7%94%B7"),{
   SEARCH_SOURCES:"1",SEARCH_CONCURRENCY:"1"
  });
  assert.equal(response.status,200);
  const result=await response.json();
  assert.equal(result.list.length,1);
 }finally{globalThis.fetch=original;}
});
test("Worker health requires no configured CMS or network",async()=>{
 const r=await worker.fetch(new Request("https://unit.test/health"),{});
 assert.equal(r.status,200);
 assert.equal((await r.json()).ok,true);
});

test("Reject CMS home feeds that ignore search terms",async()=>{
 const source=site("first");
 let count=0;
 const mock=async(url)=>{
   count++;
   if(new URL(url).searchParams.get("ac")==="detail")
     return ok({list:[{vod_id:1,vod_name:"NBA比赛"},{vod_id:2,vod_name:"新闻联播"}]});
   return ok({list:[{vod_id:3,vod_name:"豚鼠：血肉之花"}]});
 };
 const {cmsSearch}=await import("../src/engine.js");
 const result=await cmsSearch(source,["血肉之花"],mock);
 assert.equal(count,2);
 assert.deepEqual(result.items.map(x=>x.vod_name),["豚鼠：血肉之花"]);
});
test("Reject unrelated results even when both CMS strategies return a feed",async()=>{
 const {cmsSearch}=await import("../src/engine.js");
 const mock=async()=>ok({list:[{vod_id:1,vod_name:"篮球赛"},{vod_id:2,vod_name:"电视剧第二季"}]});
 const r=await cmsSearch(site("first"),["恶魔实验"],mock);
 assert.equal(r.items.length,0);
 assert.equal(r.status,"ignored_keyword");
});
test("Series title lookup uses Japanese film variants and excludes unrelated guinea pigs",async()=>{
 const {cmsSearch}=await import("../src/engine.js");
 const terms=expandTerms("豚鼠",new Map());
 assert.deepEqual(terms,["豚鼠","Guinea Pig","ギニーピッグ"]);
 let count=0;
 const mock=async (url)=>{
   count++;
   const wd=new URL(url).searchParams.get("wd");
   if(wd==="豚鼠")return ok({list:[
     {vod_id:10,vod_name:"豚鼠特攻队"},
     {vod_id:11,vod_name:"美国豚鼠3"},
     {vod_id:12,vod_name:"豚鼠：血肉之花"},
     {vod_id:13,vod_name:"豚鼠系列之6：圣母机器人[电影解说]"}
   ]});
   return ok({list:[{vod_id:20,vod_name:"Guinea Pig: Devil's Experiment"}]});
 };
 const found=await cmsSearch(site("first"),terms,mock);
 assert.equal(count,2);
 assert.deepEqual(found.items.map(x=>x.vod_id),["12","20"]);
});
test("Search results omit full upstream content and raw playback data",()=>{
 const docs=mergeResults([{
   site:sources[0],item:{vod_id:"1",vod_name:"恶魔实验",vod_content:"HUGE",
     vod_play_url:"mp4$https://example.org",vod_down_url:"mp4$https://example.org"}
 }],"恶魔实验",new Map());
 assert.equal(docs.length,1);
 assert.equal(docs[0].vod_content,undefined);
 assert.equal(docs[0].vod_play_url,undefined);
 assert.equal(docs[0].vod_down_url,undefined);
});

test("Original Japanese six-film searches reject American Guinea Pig and compilation releases",async()=>{
 const {cmsSearch}=await import("../src/engine.js");
 const payload={list:[
  {vod_id:1,vod_name:"美国豚鼠",vod_sub:"血肉之花"},
  {vod_id:2,vod_name:"豚鼠：血肉之花"},
  {vod_id:3,vod_name:"豚鼠系列之惨杀特别篇"},
  {vod_id:4,vod_name:"豚鼠特攻队"}
 ]};
 const mock=async()=>ok(payload);
 const film=await cmsSearch(site("first"),["血肉之花"],mock);
 assert.deepEqual(film.items.map(x=>x.vod_id),["2"]);
 const series=await cmsSearch(site("first"),expandTerms("豚鼠",new Map()),mock);
 assert.deepEqual(series.items.map(x=>x.vod_id),["2"]);
});


test("Discovery sources perform live Wikidata, Apple and TVmaze queries (no API key)",async()=>{
 const {discoverSearch}=await import("../src/discovery.js");
 const mock=async url=>{
   const u=new URL(url);
   if(u.hostname==="www.wikidata.org")return ok({search:[
     {id:"Q100",label:"Guinea Pig: Devil's Experiment",description:"1985 Japanese horror film"},
     {id:"Q101",label:"guinea pig",description:"species of rodent"}]});
   if(u.hostname==="itunes.apple.com")return ok({resultCount:1,results:[
     {trackId:10001,trackName:"Guinea Pig: Devil's Experiment",kind:"feature-movie",wrapperType:"track",
       releaseDate:"1985-01-01",trackViewUrl:"https://itunes.apple.com/movie/id10001"}]});
   if(u.hostname==="api.tvmaze.com")return ok([{show:{
     id:123,name:"Guinea Pig: The Show",premiered:"2009-01-01",
     url:"https://www.tvmaze.com/shows/123",summary:"<p>TV series</p>"}}]);
   throw new Error("Unexpected "+url);
 };
 const aliases=new Map([["恶魔实验",["恶魔实验","Guinea Pig: Devil's Experiment","ギニーピッグ 悪魔の実験"]]]);
 const r=await discoverSearch("恶魔实验",{aliases},{fetcher:mock});
 assert.equal(r.engines,6);
 assert.equal(r.diagnostics.length,6);
 assert(r.list.some(x=>x.vod_name==="Guinea Pig: Devil's Experiment"));
 assert(!r.list.some(x=>x.vod_name==="guinea pig"));
 for(const item of r.list){
   assert.equal(item.vod_play_url,"");
   assert.match(item.vod_remarks,/非播放源/);
 }
});
test("Metadata detail never fabricates video playback",async()=>{
 const {discoverDetail}=await import("../src/discovery.js");
 const mock=async()=>ok({entities:{Q100:{labels:{en:{value:"Guinea Pig: Devil's Experiment"}},
   descriptions:{en:{value:"1985 Japanese horror film"}}}}});
 const data=await discoverDetail("md1_wd_Q100",mock);
 assert.equal(data[0].vod_name,"Guinea Pig: Devil's Experiment");
 assert.equal(data[0].vod_play_url,"");
 assert.match(data[0].vod_content,/wikidata.org\/wiki\/Q100/);
 const bad=await discoverDetail("md1_wd_Q100%2F..",mock);
 assert.equal(bad.length,0);
});
test("Shard and discovery adapters are excluded to avoid recursive CMS calls",()=>{
 assert.equal(safeSite({...site("first"),key:"marco_search_1"}),false);
 assert.equal(safeSite({...site("first"),key:"marco_discover"}),false);
 assert.equal(safeSite({...site("first"),key:"marco_archive"}),false);
 assert.equal(safeSite({...site("first"),key:"marco_pansou"}),false);
 assert.equal(safeSite({...site("first"),key:"marco_watchmode"}),false);
});
test("Three CMS shard routes accept the same MacCMS search parameters",async()=>{
 const mock=globalThis.fetch;
 const called=[];
 globalThis.fetch=async url=>{
   const u=new URL(url);called.push(u.toString());
   if(u.pathname.endsWith("all.json"))return ok({sites:[site("first")]});
   if(u.pathname.endsWith("cult-films.json"))return ok({films:[]});
   if(u.hostname==="first.example.org")return ok({list:[{vod_id:1,vod_name:"银河"}]});
   throw new Error("unexpected "+url);
 };
 try{
   for(const shard of [1,2,3]){
     const r=await worker.fetch(new Request("https://unit.test/api.php/provide/vod/shard/"+shard+"/?ac=detail&wd=银河"));
     assert.equal(r.status,200);
     const d=await r.json();
     assert.equal(d.search_info.search_shard,shard);
     assert.equal(d.pagecount,1);
   }
 }finally{globalThis.fetch=mock;}
});
test("Independent discovery engine has TVBox-compatible home and search",async()=>{
 const r=await worker.fetch(new Request("https://unit.test/api.php/discover/vod/?ac=list"));
 assert.equal(r.status,200);
 assert.match((await r.json()).msg,/非内置播放|无内置播放/);
});


test("Internet Archive movie search is a genuinely independent provider and never fabricates playback",async()=>{
 const {archiveSearch,archiveDetail}=await import("../src/external-engines.js");
 let requests=0;
 const mocked=async (url)=>{
   ++requests;
   const u=new URL(url);
   if(u.pathname==="/advancedsearch.php"){
     assert.equal(u.hostname,"archive.org");
     assert.match(u.searchParams.get("q"),/mediatype:movies/);
     return ok({response:{docs:[
       {identifier:"night-of-the-living-dead-1968",title:"Night of the Living Dead (1968)",year:"1968"},
       {identifier:"cats-video",title:"Cute Cat Video"}]}});
   }
   if(u.pathname.startsWith("/metadata/"))return ok({metadata:{
     mediatype:"movies",title:"Night of the Living Dead (1968)",date:"1968",
     description:"Classic horror film",licenseurl:"https://creativecommons.org/publicdomain/mark/1.0/"}});
   throw Error("unexpected "+url);
 };
 const data=await archiveSearch("Night of the Living Dead",new Map(),{fetcher:mocked});
 assert.equal(data.code,1);
 assert.equal(data.list.length,1);
 assert.equal(data.list[0].vod_play_url,"");
 assert.equal(data.search_info.kind,"archive_item");
 assert.match(data.list[0].vod_remarks,/Internet Archive/);
 const detail=await archiveDetail(data.list[0].vod_id,{fetcher:mocked});
 assert.equal(detail.length,1);
 assert.equal(detail[0].vod_play_url,"");
 assert.match(detail[0].vod_content,/archive.org\/details/);
 assert.equal(requests,2);
});
test("Optional PanSou adapter searches real self-hosted /api/search and retains safe share page on details",async()=>{
 const {panSouSearch,panSouDetail}=await import("../src/external-engines.js");
 const absent=await panSouSearch("铁男","");
 assert.equal(absent.configured,false);
 assert.deepEqual(absent.list,[]);
 let requested=0;
 const mock=async (url,options)=>{
   requested++;
   assert.equal(options.redirect,"manual");
   const u=new URL(url);
   assert.equal(u.pathname,"/api/search");
   assert.equal(u.searchParams.get("kw"),"铁男");
   return ok({merged_by_type:{quark:[
     {url:"https://pan.quark.cn/s/abcdef",note:"铁男 1989"},
     {url:"https://127.0.0.1/file",note:"铁男 不安全链接"},
     {url:"http://pan.baidu.com/s/abc",note:"铁男 不安全链接"},
     {url:"https://pan.quark.cn/s/wrong",note:"吉卜力电影"}]}});
 };
 const result=await panSouSearch("铁男","https://private.example.org","secret",{fetcher:mock});
 assert.equal(requested,1);
 assert.equal(result.list.length,1);
 assert.equal(result.list[0].vod_play_url,"");
 const details=panSouDetail(result.list[0].vod_id);
 assert.equal(details[0].vod_play_url,"");
 assert.match(details[0].vod_content,/https:\/\/pan.quark.cn\/s\/abcdef/);
 assert.deepEqual(panSouDetail("ps2_NOT_VALID"),[]);
});
test("Optional Watchmode adapter never calls unconfigured service or leaks key to results",async()=>{
 const {watchmodeSearch,watchmodeDetail}=await import("../src/external-engines.js");
 const absent=await watchmodeSearch("Matrix","");
 assert.equal(absent.configured,false);
 let calls=0;
 const mocked=async (url,options)=>{
   calls++;
   const u=new URL(url);
   assert.equal(u.searchParams.has("apiKey"),false);
   assert.equal(options.headers["X-API-Key"],"my-secret-key");
   if(u.pathname.endsWith("/search/"))return ok({title_results:[
     {id:10,name:"The Matrix",type:"movie",year:1999},
     {id:11,name:"An unrelated show",type:"tv_series"}]});
   if(u.pathname.includes("/sources/"))return ok([
     {name:"Legal Cinema",region:"US",type:"rent",web_url:"https://cinema.example.com/matrix"},
     {name:"Other region",region:"FR",type:"subscription",web_url:"https://cinema.example.com/fr"}]);
   throw Error("unexpected");
 };
 const out=await watchmodeSearch("The Matrix","my-secret-key",{fetcher:mocked});
 assert.equal(out.list.length,1);
 assert(!JSON.stringify(out).includes("my-secret-key"));
 assert.equal(out.list[0].vod_play_url,"");
 const det=await watchmodeDetail(out.list[0].vod_id,"my-secret-key","US",{fetcher:mocked});
 assert.equal(det.length,1);
 assert.match(det[0].vod_content,/Legal Cinema/);
 assert(!det[0].vod_content.includes("Other region"));
 assert.equal(calls,2);
});
test("External search routes accept MacCMS ac/detail and truthfully show unconfigured adapters",async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async url=>{
   const u=new URL(url);
   if(u.pathname.endsWith("/all.json"))return ok({sites:[]});
   if(u.pathname.endsWith("/cult-films.json"))return ok({films:[]});
   if(u.hostname==="archive.org"&&u.pathname.endsWith("advancedsearch.php"))
     return ok({response:{docs:[{identifier:"the-matrix-documentary",title:"The Matrix Documentary"}]}});
   throw Error("unknown host "+url);
 };
 try{
   for(const name of ["archive","pansou","watchmode"]){
     const r=await worker.fetch(new Request("https://unit.test/api.php/"+name+"/vod/?ac=detail&wd=Matrix"));
     assert.equal(r.status,200);
     const d=await r.json();
     assert.equal(d.code,1);
     if(name==="archive")assert.equal(d.list.length,1);
     else{assert.equal(d.list.length,0);assert.equal(d.search_info.status,"not_configured");}
   }
 }finally{globalThis.fetch=original;}
});


test("Fast detail path returns usable playback before a slow CMS and retains quick backups",async()=>{
 const entries=[site("first"),site("second"),site("third")];
 const encoded=encodeId(entries.map((s,i)=>({k:s.key,id:String(i+1)})));
 const delays={first:35,second:95,third:1200};
 const aborted=[];
 const fetcher=(url,{signal})=>{
   const host=new URL(url).hostname.split(".")[0];
   const index=entries.findIndex(x=>x.key===host);
   return new Promise((resolve,reject)=>{
     const timer=setTimeout(()=>resolve(ok({list:[{
       vod_id:String(index+1),vod_name:"测试电影",vod_play_from:"m3u8",
       vod_play_url:"正片$https://"+host+".example.org/film.m3u8"}]})),delays[host]);
     signal.addEventListener("abort",()=>{
       clearTimeout(timer);aborted.push(host);reject(new Error("aborted"));
     },{once:true});
   });
 };
 const start=Date.now();
 const found=await details(encoded,{sites:entries},fetcher,{graceMs:130,timeoutMs:1900});
 const elapsed=Date.now()-start;
 assert(elapsed<800,"Early detail should not wait for 1200ms slow source: "+elapsed);
 assert.equal(found.length,1);
 assert.match(found[0].vod_play_url,/first\.example\.org/);
 assert.match(found[0].vod_play_url,/second\.example\.org/);
 assert(!found[0].vod_play_url.includes("third.example.org"));
 assert.match(found[0].vod_play_from,/测试-first/);
 assert(aborted.includes("third"),"Slow request should be cancelled");
});
test("When first CMS is metadata-only, details wait for an actual playable backup",async()=>{
 const entries=[site("first"),site("second")];
 const encoded=encodeId([{k:"first",id:"1"},{k:"second",id:"2"}]);
 const fetcher=(url,{signal})=>{
   const host=new URL(url).hostname.split(".")[0];
   const delay=host==="first"?15:150;
   return new Promise((resolve,reject)=>{
     const timer=setTimeout(()=>resolve(ok({list:[{
       vod_id:host==="first"?"1":"2",vod_name:host==="first"?"非播放条目":"可播放条目",
       vod_play_from:"web",vod_play_url:host==="first"?"":"全集$https://second.example.org/video.m3u8"
     }]})),delay);
     signal.addEventListener("abort",()=>{clearTimeout(timer);reject(Error("aborted"));},{once:true});
   });
 };
 const start=Date.now();
 const result=await details(encoded,{sites:entries},fetcher,{graceMs:40,timeoutMs:1000});
 assert(Date.now()-start>=100,"Should wait for the second playable source");
 assert.equal(result[0].vod_name,"可播放条目");
 assert.match(result[0].vod_play_url,/second\.example\.org/);
 assert(!result[0].vod_play_from.includes("测试-first"));
});
test("When no source has playable episodes, retain metadata fallback",async()=>{
 const encoded=encodeId([{k:"first",id:"100"},{k:"second",id:"101"}]);
 const data={sites:[site("first"),site("second")]};
 const fetcher=async url=>{
   const host=new URL(url).hostname.split(".")[0];
   return ok({list:[{vod_id:host==="first"?"100":"101",vod_name:"电影无线路",
     vod_play_url:"",vod_play_from:""}]});
 };
 const found=await details(encoded,data,fetcher,{graceMs:20});
 assert.equal(found.length,1);
 assert.equal(found[0].vod_play_url,"");
});
test("Full-detail troubleshooting mode waits for all backup sources",async()=>{
 const encoded=encodeId([{k:"first",id:"1"},{k:"second",id:"2"}]);
 const data={sites:[site("first"),site("second")]};
 const fetcher=(url,opts)=>{
   const host=new URL(url).hostname.split(".")[0],delay=host==="first"?20:230;
   return new Promise(resolve=>setTimeout(()=>resolve(ok({list:[{
     vod_id:host==="first"?"1":"2",vod_name:"多线路测试",
     vod_play_from:"hls",vod_play_url:"第一集$https://"+host+".example.org/play.m3u8"
   }]})),delay));
 };
 const start=Date.now();
 const found=await details(encoded,data,fetcher,{full:true,graceMs:30,timeoutMs:1000});
 assert(Date.now()-start>=190);
 assert.match(found[0].vod_play_url,/first.example.org/);
 assert.match(found[0].vod_play_url,/second.example.org/);
});
test("Cold detail requests use bundled CMS map without querying GitHub Raw",async()=>{
 const {fastDetailData}=await import("../src/engine.js");
 const id=encodeId([{k:"vod_360",id:"test-fast-cold-1"}]);
 assert(fastDetailData(id)?.sites.some(x=>x.key==="vod_360"));
 assert.equal(fastDetailData(encodeId([{k:"not_known",id:"foo"}])),null);
 const oldFetch=globalThis.fetch;
 let cmsCalls=0,configCalls=0;
 globalThis.fetch=async url=>{
   const u=new URL(url);
   if(u.hostname==="raw.githubusercontent.com"){configCalls++;throw Error("config unavailable");}
   if(u.hostname==="360zy.com"){
     cmsCalls++;
     return ok({list:[{vod_id:"test-fast-cold-1",vod_name:"快速测试电影",
       vod_play_from:"hls",vod_play_url:"影片$https://video.example.net/a.m3u8"}]});
   }
   throw Error("unexpected URL "+url);
 };
 try{
   const r=await worker.fetch(new Request("https://unit.test/api.php/provide/vod/shard/2/?ac=detail&ids="+
     encodeURIComponent(id)),{DETAIL_BACKUP_GRACE_MS:"20"});
   const j=await r.json();
   assert.equal(r.status,200);
   assert.equal(cmsCalls,1);
   assert.equal(configCalls,0);
   assert.match(j.list[0].vod_play_url,/video.example.net/);
 }finally{globalThis.fetch=oldFetch;}
});


test("Fastest responding playable CMS is first in the iOS playback line list",async()=>{
 const id=encodeId([{k:"first",id:"1"},{k:"second",id:"2"}]);
 const fetcher=(url,{signal})=>{
   const host=new URL(url).hostname.split(".")[0];
   return new Promise((resolve,reject)=>{
     const timer=setTimeout(()=>resolve(ok({list:[{
       vod_id:host==="first"?"1":"2",vod_name:"播放優先順序",
       vod_play_from:"hls",vod_play_url:"影片$https://"+host+".example.org/master.m3u8"
     }]})),host==="first"?135:20);
     signal.addEventListener("abort",()=>{clearTimeout(timer);reject(Error("cancelled"));},{once:true});
   });
 };
 const video=await details(id,{sites:[site("first"),site("second")]},fetcher,
   {graceMs:175,timeoutMs:1000});
 assert.equal(video.length,1);
 assert.match(video[0].vod_play_from.split("$$$")[0],/second/);
 assert.match(video[0].vod_play_url.split("$$$")[0],/second\.example\.org/);
});


test("CMS security rejects local networks, IP disguises, unsafe hostnames and credentials",async()=>{
 const {isPublicHttpsEndpoint}=await import("../src/security.js");
 for(const url of [
   "http://cms.example.org/api.php","https://127.0.0.1/api.php",
   "https://0x7f000001/api.php","https://2130706433/api.php",
   "https://[::1]/api.php","https://localhost/api.php",
   "https://cms.local/api.php","https://cms.internal/api.php",
   "https://cms.test/api.php","https://user:pass@cms.example.org/api.php",
   "https://cms.example.org:8443/api.php",
   "https://cms.example.org/api.php#fragment"
 ])assert.equal(isPublicHttpsEndpoint(url),false,url);
 assert.equal(isPublicHttpsEndpoint("https://first.example.org/api.php/provide/vod/"),true);
});
test("Native limiter blocks abusive searches before upstream requests and exempts health",async()=>{
 let calls=0;
 const limiter={limit:async ({key})=>{calls++;assert.match(key,/\|search$/);return {success:false};}};
 const env={CMS_RATE_LIMITER:limiter};
 const req=new Request("https://unit.test/api.php/provide/vod/?ac=detail&wd=security-test",{
   headers:{"CF-Connecting-IP":"203.0.113.22"}});
 const res=await worker.fetch(req,env);
 assert.equal(res.status,429);
 assert.equal(res.headers.get("retry-after"),"60");
 assert.equal(calls,1);
 const health=await worker.fetch(new Request("https://unit.test/health"),env);
 assert.equal(health.status,200);
 assert.equal(calls,1);
});
test("Native limiter permits requests when quota is available",async()=>{
 const {allowRequest}=await import("../src/security.js");
 let seen;
 const limiter={limit:async opts=>{seen=opts;return {success:true};}};
 const req=new Request("https://unit.test/api.php/provide/vod/?ac=detail&ids=x",{
   headers:{"CF-Connecting-IP":"203.0.113.7"}});
 assert.equal(await allowRequest(req,{CMS_RATE_LIMITER:limiter},"detail"),true);
 assert.equal(seen.key,"203.0.113.7|detail");
 assert.equal(await allowRequest(req,{},"detail"),true);
});
