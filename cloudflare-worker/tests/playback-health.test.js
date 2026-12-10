import test from "node:test";
import assert from "node:assert/strict";
import {lineQuality,rankLines,recordHealth,sourcePenalty,playbackHost,markedAsAdLine} from "../src/playback-health.js";
test("HLS and MP4 compatibility hints preserve signed URL",()=>{
 const url="E1$https://cdn.example.org/a.m3u8?token=abc";
 assert.deepEqual(lineQuality(url),{valid:1,direct:1,secure:1});
 const lines=[{url:"E1$https://example.org/player",latencyMs:30},{url,latencyMs:40}];
 assert.equal(rankLines(lines)[0].url,url);
});
test("failed CMS health decays; no permanent exclusion",()=>{
 const now=Date.now();
 recordHealth("bad-test",200,false,now);
 assert(sourcePenalty("bad-test",now)>900);
 assert.equal(sourcePenalty("bad-test",now+600001),0);
 recordHealth("bad-test",100,true,now+1);
 assert(sourcePenalty("bad-test",now+1)<100);
});
test("unknown and alternate lines stay available",()=>{
 const lines=[{url:"E1$custom:opaque",latencyMs:1},{url:"E1$https://cdn.example.org/video.mp4",latencyMs:50}];
 assert.deepEqual(rankLines(lines),[lines[1],lines[0]]);
});

test("CMS detail speed must not be treated as media segment throughput",()=>{
 const slowDetail={url:"E1$https://cdn.example.org/film.m3u8",latencyMs:3000,siteKey:"neutral-a"};
 const fastDetail={url:"E1$https://cdn.example.org/film2.m3u8",latencyMs:10,siteKey:"neutral-b"};
 assert.deepEqual(rankLines([slowDetail,fastDetail]),[slowDetail,fastDetail]);
});

test("Independent media hosts precede repeated CMS mirrors within same format",()=>{
 const lines=[
  {siteKey:"a",url:"正片$https://shared-cdn.example/video.m3u8?token=one"},
  {siteKey:"b",url:"正片$https://shared-cdn.example/video.m3u8?token=two"},
  {siteKey:"c",url:"正片$https://independent.example/video.m3u8"},
  {siteKey:"d",url:"正片$https://shared-cdn.example/video.m3u8?token=three"}
 ];
 assert.deepEqual(rankLines(lines),[lines[0],lines[2],lines[1],lines[3]]);
 assert.equal(playbackHost(lines[0].url),"shared-cdn.example");
 assert.equal(rankLines(lines)[0].url,lines[0].url);
});
test("Multiple episodes use their first valid media URL; non-media lines remain",()=>{
 assert.equal(playbackHost("E1$invalid#E2$https://CDN.example.org/a.mp4?sig=abc"),"cdn.example.org");
 assert.equal(playbackHost("E1$not-a-url"),null);
 const lines=[
  {url:"E1$https://same.example.org/a.m3u8"},
  {url:"E1$https://same.example.org/b.m3u8"},
  {url:"E1$https://another.example.org/player"},
  {url:"E1$https://other.example.org/c.m3u8"}
 ];
 assert.deepEqual(rankLines(lines),[lines[0],lines[3],lines[1],lines[2]]);
});

test("Explicit ad-labelled routes are deprioritized but retained",()=>{
 const lines=[
   {name:"片頭廣告 · HLS",url:"E$https://ads-cdn.example.org/stream.m3u8"},
   {name:"正片 · HLS",url:"E$https://normal.example.org/stream.m3u8"},
   {name:"广告版",url:"E$https://other.example.org/stream.m3u8"}
 ];
 assert.deepEqual(rankLines(lines),[lines[1],lines[0],lines[2]]);
 assert.equal(markedAsAdLine("Adventure CDN"),false);
 assert.equal(markedAsAdLine("预告"),false);
 assert.equal(markedAsAdLine("AD · HLS"),true);
 assert.equal(markedAsAdLine("无广告"),false);
});
