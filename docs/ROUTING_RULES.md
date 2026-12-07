# MarcoMovie 分流规则

本规则集从当前 all.json 的 sites[].api 自动提取完整主机名，去重并排序，不抓取第三方影片、不下载播放内容、不记录观看历史。API 域名不等于播放 CDN，无法保证覆盖所有影片、HLS 分片或重定向。已知 CDN 可在 rules/extra-domains.txt 中补充（每行一个域名，不要提交 URL、签名、IP、日志或凭据）；需保留代理的域名加入 rules/exclude-domains.txt。默认不扩大至整个父域、公共 CDN 或 GitHub。规则为全设备域名匹配，其他应用访问同域名也会受影响。

## Shadowrocket
备份现有配置，选择全局路由「配置」，在 [Rule] 中放在通用代理规则之前、明确必须代理的例外之后：
```ini
RULE-SET,https://raw.githubusercontent.com/Sairai1/marcomovie-config/main/rules/MarcoMovie.list,DIRECT,update-interval=21600
```
保留原有 FINAL 策略；只有明确接受所有未匹配请求都走直连时才改 FINAL,DIRECT。连接日志核对 DIRECT 命中。若某域名直连失败，将其加入排除清单或在本地添加优先代理规则。

## Clash Verge Rev / Mihomo
合并到现有 rule-providers（不要覆盖其余 provider）；在 rules 顶部适当位置新增 RULE-SET，保留其他规则和策略。使用持久化覆写或全局扩展功能，订阅更新后确认运行配置。
```yaml
rule-providers:
  MarcoMovie:
    type: http
    behavior: classical
    format: yaml
    url: https://raw.githubusercontent.com/Sairai1/marcomovie-config/main/rules/MarcoMovie.yaml
    path: ./ruleset/marcomovie.yaml
    interval: 21600
rules:
  - RULE-SET,MarcoMovie,DIRECT
```

## Cloudflare 备用地址
Worker 部署包含此更新后，可改用：
- https://marcomovie-config.guochuwei0913.workers.dev/rules/MarcoMovie.list
- https://marcomovie-config.guochuwei0913.workers.dev/rules/MarcoMovie.yaml

Worker 只转发固定 GitHub 规则文件，不代理视频。GitHub Raw 已可独立使用。若使用自有 Worker 域名，可替换前缀。确认 HTTP 200 和正确内容后再切换。

## 更新
GitHub Actions 在输入文件变动时及每六小时尝试刷新，也可手动运行 Update MarcoMovie routing rules。只有内容变化时才提交。发布需要 Actions 写入权限，分支保护可能阻止 push。生成器只读取本地配置，不探测网络。
本地运行：
```sh
python3 -m unittest discover -s tools -p test_routing_rules.py
python3 tools/generate_routing_rules.py
python3 tools/generate_routing_rules.py --check
```
