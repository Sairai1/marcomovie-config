# Playback health ranking v1.4.0
The aggregate CMS Worker now combines observed detail API latency, short-lived failure penalties, HTTPS/direct media-format hints and exact duplicate playlist removal. Unknown formats and backup lines are retained. Detail responses are cached for 45 seconds instead of 180 seconds to reduce stale playback links. No arbitrary outbound media probing, video relay, HLS download or actual CDN throughput measurement is performed: upstream URLs are untrusted and Worker-side network performance is not the phone's performance. The ranking is a heuristic; a fast API may still return a slow stream. Actual throughput, buffering and HLS segment measurements require client-side instrumentation or explicitly authorized controlled media endpoints. Existing direct CMS entries, routing rules and subscription remain unchanged. Deploy the Worker to activate.

## CDN-diverse fallback ordering (December 2026)
When several CMS providers expose media from the same host, MarcoSearch prioritizes
distinct media hosts within each direct/indirect compatibility tier, so that the
next alternative is more likely to represent an independent server. All original
line entries and signed media URLs are retained exactly; no media requests,
proxying, HEAD probes or DNS lookups are introduced. The hostname of the first
valid HTTP(S) episode is only a lightweight hint and does not prove different
infrastructure or actual network performance.

**Limitations:** A user must still manually choose another line in Marco Movie;
this is not automatic mid-stream failover. The device's actual CDN throughput,
HLS segment failures, LiveContainer behavior and the third-party source's
capacity are outside the Worker. Simply importing the same subscription does
not guarantee playback improvement. Deployment must be verified separately.
