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

## VOD HLS ad insertion mitigation (December 2026)
Marco Movie iOS 0.8.10 has an optional **HLS 切片去广告过滤** switch
under **设置 → 播放与解码内核**. When its local header proxy is used
for a VOD HLS stream, it can remove some short discontinuity-separated
ad blocks identified by segment URL paths, configured ad hosts, and
other conservative heuristics. It does not remove ads already baked
into the encoded film, and some streams do not take the proxy route.

`all.json` now includes `"ads": []`, an opt-in list of **confirmed**
ad-only hostnames used by the iOS client's HLS filter. The default is
empty: do not add CMS API hosts, video CDN domains, wildcard patterns,
or guessed domains. False positives may remove legitimate movie segments.
Adding a hostname should be backed by a known ad-only segment URL and
tested against a film; do not put account tokens or signed URLs there.

The federated Worker also puts lines explicitly labelled as ad-bearing
behind unlabelled or ad-free alternatives while **retaining every original
line**. This only affects the federated MarcoSearch results, not the
individual CMS sites already listed in `all.json`. The Worker never
fetches, edits or proxies HLS manifests/media, and does not promise
ad removal from the stream itself. Prefer the built-in iOS HLS filter
for actual mid-stream ad blocks, and disable it if a stream becomes
unstable or playback skips main content.
