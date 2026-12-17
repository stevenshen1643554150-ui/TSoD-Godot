# 次元召唤 · Godot 源码交接包

请先读 [交接指南](GODOT_HANDOFF.md)、[现行开发规格](次元召唤_独立游戏开发规格书_v0.1.txt) 和 [协作约定](AGENTS.md)。

目标是在 [已有 Godot 工程](native-client/project.godot) 上完成原生版。规则、联机和卡牌数据与网页端共用。安装依赖后从本目录运行 `node tools/native-dev.mjs --smoke` 检查，再运行 `node tools/native-dev.mjs`。环境配置、版本边界、验收用例与交接范围见交接指南。

## 交接快照

[下载完整交接 ZIP](../../releases/tag/handoff-20261217)。两个参考视频随 ZIP 提供，源码仓库不包含视频。日常协作用 Git 克隆，首次运行前按交接指南准备依赖。

原始交接包 SHA-256 为 `aa866c1b9f338060b6c6f55d9484416f05367ae62d3689113d680cb4c09d857e`。
