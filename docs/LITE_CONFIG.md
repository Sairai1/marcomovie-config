# Marco Movie 7 源精简播放版

本仓库 `lite.json` 是与 `all.json` **并存**的独立订阅。
不会改变、删除或替换原有 57 源总配置。

**订阅：**

```text
https://raw.githubusercontent.com/Sairai1/marcomovie-config/main/lite.json
```

## 组成与去重

- 第三方精选 CMS：巨量、西瓜、大众、金鹰（来源：[hebijunge/tvbox-config 的 MarcoMovie 推荐版](https://github.com/hebijunge/tvbox-config/blob/main/dist/ecosystems/marcomovie/video-recommended.json)，2026-12-09 版本基线）。
- 原有配置的独立 CMS 备用：360资源、如意影视、非凡影视（从仓库原有 `all.json` 复制）。
- 按最终 `api` URL、源 `key` 检查重复。未加入已有其他金鹰接口、Cloudflare 聚合搜索入口、豆瓣资料入口或直播源。
- 全部为 `type:1` HTTPS 直连 CMS 目录；`spider` 为空、`lives` 和 `parses` 为空，不要求导入未知的 JS/JAR/Spider。
- `ads: []` 保留可选的广告专用域名列表入口，但**没有尚未验证的广告黑名单**。

## 使用

先备份 Marco Movie 当前配置。在 iOS 中前往 **设置 → 配置管理/导入配置**，粘贴上述订阅地址并选择导入。不同客户端版本的导入操作可能会替换当前所选配置，确认后再操作。原有 `all.json` 订阅链接保持不变。

这个精简版只减少要选择的 CMS 线路数量。不能保证任何源持续可用、内容拥有授权、全站 1080P、无插播广告或播放不缓冲。第三方仓库的抽样测试不等于在用户所在网络和 iOS 设备上实测。

播放中间插入广告应优先使用 Marco Movie 的 **设置 → 播放与解码内核 → HLS 切片去广告过滤**；该功能仅对部分经过本地 HLS 代理的点播线路有效。若出现误跳片段或额外卡顿，应关闭过滤功能。

## 变更原则

- `lite.json` 只保留精选 4 + 原配置 3，共 7 站。
- 不自动抓取外部配置，不自动增加不可信脚本或播放解析服务。
- 未来如需增加/替换源，必须重新检查重复、格式与可信度。
