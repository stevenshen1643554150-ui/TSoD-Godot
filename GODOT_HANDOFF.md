# 次元召唤 · Godot 开发交接

**目标是接着完成已有 Godot 客户端。** 打开 [原生工程](native-client/project.godot)，先通过根目录的 Node 启动脚本建立规则连接。以 [现行开发规格](次元召唤_独立游戏开发规格书_v0.1.txt) 和 [协作约定](AGENTS.md) 为起点。网页端用于实际对照，卡牌规则与服务器接口继续共用。

## 从干净目录启动

Windows x64 建议解压到独立短路径，如 D:\Game\TSoD。不要覆盖原工作区。准备 Node.js 24、npm 和标准版 Godot 4.8，无需 .NET。project.godot 中的 4.3 是工程特性声明。本机验证使用 4.8。下列 PowerShell 命令从包含 package.json 的目录执行，编辑器路径改为自己的路径。

~~~powershell
$env:TSOD_GODOT = 'D:\Godot\Godot_v4.8-stable_win64_console.exe'
node --version
npm ci
node tools/native-dev.mjs --smoke
node tools/native-dev.mjs
~~~

仅在新解压的目录安装依赖。npm ci 会清空 node_modules，原作者机器的 Godot 工具链在其下的 .vite/native-sdk 中。首次构建会生成卡绘、主题、音效和音乐，Windows 音乐转码依赖系统媒体组件与文件访问权限。检查第一个异常和退出码。generated 由脚本生成，不要直接修改。另开终端用 npm run dev 启动本机网页参照端。普通开发无需启动对外服务。

## 接手顺序

| 任务 | 先看哪里 | 可以验收的结果 |
| --- | --- | --- |
| 启动与一局训练 | native-client/training.gd、training.ts、host.mjs | 选牌、起手、行动、结束、再练一局、导出录像均可执行。退出后旧菜单和计数消失。 |
| 规则与模式 | src/engine、src/data、native-client/deckLibrary.ts | 同种子、相同套牌和动作序列，比较每步合法目标、费用、牌区、胜负。半场与全场各测建局、重开、回放。 |
| 画面与交互 | src/ui/App.tsx、LocalTeamBattle.tsx、presentation/ 对照 native-client/battle_*.gd | 核对战场布局、主题、取景、命中帧、图层和音效。先测一套主题和完整战斗，再检查其他主题。 |
| 联机与观战 | native-client/remoteOnline.ts、src/online/rooms.ts、teamRooms.ts、projection.ts | 隔离环境测混合双端、断线恢复、隐藏信息和只读查看。离线冒烟通过不代表同服通过。 |
| 外围与发行 | native-client/offline*.ts、各页面脚本、[原生说明](native-client/README.md) | 对照挑战、教学、广场、构筑、任务、收藏和设置。最后在独立机器验收安装、存档、升级、卸载。 |

当前可定位的差异是网页训练的 fullField 选项在原生训练创建与重开路径没有显式传入。优先比较 src/ui/Lobby.tsx、LocalTeamBattle.tsx 和 native-client/training.ts。保留半场，逐项核对全场能力后再开放选择。不要根据旧截图认定所有入口已完成。未逐项验收的内容按待验证处理。

## 复现和回归

~~~powershell
npm test -- native-client/training.test.ts native-client/remoteOnline.test.ts native-client/localMatchPresentation.test.ts src/engine/fullField.test.ts src/engine/fullFieldScope.test.ts
npx tsc --noEmit
npx tsc -p native-client/tsconfig.json --noEmit
~~~

按改动范围补测。跨端测试见 tools/cross-client-online.test.ts。记录版本、配置、模式、fullField、种子、牌表、操作序号、视角、期望和实际差异。测试账号、录像和日志先脱敏。禁止直接在正式环境做验证。

## 交接包范围

- 提供网页对照源码、共享引擎、Godot 工程、工具、依赖锁文件、原始游戏素材、art-crops.local.json、保护清单、示例套牌、AI 经验及相关开发草稿。online-releases/active.json 只用于定位这一版 content.json。开发构建和发行构建的取景、关卡及登记来源可不同，见 tools/native-build.mjs。经验库随包保留，不代表每条运行路径自动使用它。
- 提供 [V2.3 画面参考](outputs/showcase/v2/TSOD-Showcase-v2.3-1080p60.mp4) 和 [莫德雷德片段](outputs/showcase/v2/Mordred-v2.3.mp4)。片中匹配、人数和网名为演示，战斗来自引擎模拟，音效后期对齐。验收时应实跑游戏。
- 原作者本机保留全部宣传片工程、4K 母版与样片、基准清单、更新记录、历史发行和运行记录。精简包未携带这些运维数据，也未携带账号、密码、会话、私人录像、旧待办、浏览器缓存、Git 历史、SDK、安装包或已编译的联机前后端。无需追补历史版本。若需验证更新链或发行端，请由项目所有者提供隔离的测试配置。
