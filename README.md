# MarcoMovie Config

> MarcoMovie / TVBox 风格订阅配置、跨站影视资料搜索与播放线路优选工具。

![Worker](https://img.shields.io/badge/MarcoSearch-v1.4.0-blue)
![Platform](https://img.shields.io/badge/Cloudflare-Workers-orange)
![Rules](https://img.shields.io/badge/Rules-Shadowrocket%20%7C%20Mihomo-green)
[![Worker tests](https://github.com/Sairai1/marcomovie-config/actions/workflows/cloudflare-worker-tests.yml/badge.svg)](https://github.com/Sairai1/marcomovie-config/actions/workflows/cloudflare-worker-tests.yml)
[![Routing rules](https://github.com/Sairai1/marcomovie-config/actions/workflows/update-routing-rules.yml/badge.svg)](https://github.com/Sairai1/marcomovie-config/actions/workflows/update-routing-rules.yml)

## 项目简介

本仓库维护 MarcoMovie 订阅、聚合搜索后端和可选网络分流规则。截至 2026-12-08，主订阅包含 57 个影视及搜索入口（含 51 个 CMS 候选来源和 6 个聚合/外部入口）及 85 组直播列表。入口数量不代表独立片库数量，也不保证在线或具有播放授权。

## 快速开始

在 MarcoMovie 的订阅配置管理中添加以下 JSON 地址，更新订阅即可：

```text
https://raw.githubusercontent.com/Sairai1/marcomovie-config/main/all.json
```

[查看订阅文件](./all.json) · [经典配置](./classic.json) · [服务健康检查](https://marcomovie-config.guochuwei0913.workers.dev/health)

已导入主订阅的用户无需因 Worker 后端更新而重复导入；使用 MarcoSearch 聚合入口重新搜索即可取得新版详情。支持相应配置格式的客户端方可使用。LiveContainer 用户无需为普通播放专门启用 JIT。

## 搜索服务

服务根地址：`https://marcomovie-config.guochuwei0913.workers.dev`

| 入口 | API 路径 | 用途 |
| --- | --- | --- |
| MarcoSearch 1 | /api.php/provide/vod/shard/1/ | 第一组 CMS 候选 |
| MarcoSearch 2 | /api.php/provide/vod/shard/2/ | 第二组 CMS 候选 |
| MarcoSearch 3 | /api.php/provide/vod/shard/3/ | 第三组 CMS 候选 |
| MarcoSearch | /api.php/provide/vod/ | 兼容旧版分页聚合 |
| MarcoDiscover | /api.php/discover/vod/ | 全球影视资料检索，无内置播放 |
| MarcoArchive | /api.php/archive/vod/ | Internet Archive 目录与原站链接 |

PanSou 和 Watchmode 适配器需要额外服务或 API 凭据，未加入正式主订阅。详见 [Worker 文档](./cloudflare-worker/README.md)。

## v1.4.0 播放优化

- 综合 CMS 详情响应时间、短期失败记录及播放格式兼容性排序。
- 优先考虑可识别的 HLS/MP4 等直播放格式及 HTTPS 链接。
- 去除完全重复的播放列表，保留备用与未知格式线路。
- 健康评分采用短期内存记录，避免永久排除临时异常来源。
- 聚合详情的内存缓存从 180 秒缩短至 45 秒，减少陈旧播放链接。
- 继承 v1.3 的并发详情获取、快速返回与冷启动配置快照机制。

**重要限制：** 排序依据并非真实 CDN 吞吐量。项目不代理视频、不下载 HLS 分片、不改变 AVPlayer 或 MPV 的缓冲设置；手机端的网络、片源、播放权限和解码能力仍决定实际播放体验。

[播放优化技术说明](./docs/PLAYBACK_HEALTH.md)

## 可选分流规则

| 客户端 | 规则文件 |
| --- | --- |
| Shadowrocket | [MarcoMovie.list](https://raw.githubusercontent.com/Sairai1/marcomovie-config/main/rules/MarcoMovie.list) |
| Clash Verge Rev / Mihomo | [MarcoMovie.yaml](https://raw.githubusercontent.com/Sairai1/marcomovie-config/main/rules/MarcoMovie.yaml) |

GitHub Actions 每六小时尝试刷新，也会在相关配置变更时触发。规则主要来自订阅 API 主机名，不等于实际视频 CDN；不建议未经验证就统一强制 DIRECT。遇到无法播放时先禁用新增规则并恢复原配置。可通过 extra-domains.txt 补充已验证域名，通过 exclude-domains.txt 排除例外。详见 [分流配置说明](./docs/ROUTING_RULES.md)。

## 目录结构

```text
marcomovie-config/
├── all.json                    # 主订阅
├── classic.json                # 经典配置
├── catalogs/                   # 影视资料与别名
├── cloudflare-worker/          # Workers 聚合搜索后端
│   ├── src/                    # 搜索、详情、线路评分与路由
│   ├── tests/                  # 自动化测试
│   └── wrangler.jsonc          # 部署配置
├── search-engine/              # 独立搜索服务实现
├── rules/                      # 可选分流规则及例外清单
├── tools/                      # 检查及规则生成脚本
├── docs/                       # 技术与使用说明
└── .github/workflows/          # 自动测试与定时更新
```

## 自建部署与测试

Cloudflare Workers Builds 连接 GitHub 仓库，根目录设置为 `cloudflare-worker`，项目名称与 `wrangler.jsonc` 一致。构建前安装依赖，部署命令为 `npx wrangler deploy`。部署前确认账号套餐、资源限制和费用；公开接口可能被其他人调用。

本地运行（Node.js 22）：

```bash
cd cloudflare-worker
npm install
npm test
npx wrangler deploy --dry-run
```

在仓库根目录验证及生成规则（Python 3）：

```bash
python3 -m unittest discover -s tools -p test_routing_rules.py
python3 tools/generate_routing_rules.py
python3 tools/generate_routing_rules.py --check
```

详细部署参数、可选 API 凭据及免费额度约束参见 [Worker README](./cloudflare-worker/README.md) 和 [Cloudflare 官方限制](https://developers.cloudflare.com/workers/platform/limits/)。凭据应通过 Worker Secrets 管理，不得提交至公开仓库。

## 更新记录

| 版本 | 主要变更 |
| --- | --- |
| v1.1 | 三组 CMS 搜索入口与 MarcoDiscover |
| v1.2 | MarcoArchive 及可选外部适配器 |
| v1.3 | 详情请求并发、快速返回与冷启动优化 |
| v1.4 | 播放线路健康评分、去重及缓存优化 |

## 使用声明

本项目仅维护配置、检索与技术工具，不存储、托管或转发影视文件，不绕过 DRM 或访问控制。第三方内容的可用性、合法性、授权与地区限制由相关服务决定；请仅访问有权使用的内容。公开的播放或检索链接不代表获得版权许可。

问题反馈：[GitHub Issues](https://github.com/Sairai1/marcomovie-config/issues)。
