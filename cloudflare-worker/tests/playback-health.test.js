import test from "node:test";
import assert from "node:assert/strict";
import {lineQuality,rankLines,recordHealth,sourcePenalty} from "../src/playback-health.js";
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
