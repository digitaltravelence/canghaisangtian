# 《沧海桑田》开发交接

**截至 2026-11-29**，当前可玩版已经打通农场经营、跨时代交易、六类无人机自动化和码头钓鱼。最近一次玩法更新移除了手动采收的镰刀入口，并把手动与无人机施肥统一为每茬一次。仓库按模块整理后，新构建已通过施肥、种子仓、海钓和交易回归。四组独立存档在原发行程序与新构建之间双向读写通过。

## 新会话从哪里接手

- 从上层工作区开始时，先进入 `canghaisangtian` 游戏仓库，执行 `git status --short --branch` 核对本地改动。旁边的网页原型和其他游戏目录属于不同项目。
- 玩家从 [发行程序](./release/沧海桑田·农具版.exe) 进入游戏。仓库首页见 [README](./README.md)，完整作物价格表、设备解锁条件和实机动图见 [玩法手册](./docs/玩法手册.md)。

## 最近一次交付与回归重点

| 场景 | 当前行为 |
| --- | --- |
| 手持水壶、化肥、铲子或种袋，点击成熟作物 | 按住显示采摘手势，在同一作物上松开即切到采收手。角色走到田边，收成入袋。按住后移开可取消。农具抽屉开着时，点面板外的成熟作物也可采收。 |
| 点击空田或未成熟作物 | 保留所选农具的原操作。底栏和农具抽屉都没有镰刀入口。按 `1` 打开农具页，重新点选道具即可换回对应光标。 |
| 给生长中的作物施肥 | 手动与所有施肥无人机共用该茬的一次额度。第一次成功消耗 1 袋并提前 20 秒成熟。拿着化肥再点会显示「这茬作物已施肥。」，库存与成熟时间均保持原值。地块农具页中的化肥卡灰显，仍可点看原因。 |
| 换茬与读档 | 收获或铲除后再播种，普通种和优种都可重新施肥。当前版本的施肥记录跨读档有效。旧版只记录无人机施肥，旧档中仅手动施过肥的作物升级后仍可能再施一次。 |

上次用独立存档验证了成熟直采与取消、工具切换、最后一袋化肥的重复点击、玩家和在途无人机抢同一地块、五种作物的普通种与优种、换茬、旧档及备份恢复。钓鱼交易和多机按序播种也在同一发行候选上通过回归。

## 影响后续设计的玩法约定

- **开局与节奏。** 农田为 4 行 × 9 列，共 36 格。开局 40 现钱、5 袋麦种、2 袋化肥，玩家自己选择前 5 块地免费开垦。第 6 块 500 现钱，以后每块递增 500。第一架采收无人机售价 100 星元，体验目标约 5 分钟。五种作物依次为小麦、青菜、萝卜、玉米、南瓜。
- **田间照料。** 出现水滴气泡才可浇水，每茬一次，提前 5 秒成熟。虫害、鸟害在成熟前出现，使用气泡提示，鸟害还有盘旋的鸟。角色走到地块后开始浇水、除虫或驱鸟，动作收尾才结算，执行期间锁定操作。未处理的灾害可能减产，严重时可能绝收。
- **交易与钓鱼。** 农场种子铺卖种子、化肥，现代粮站收作物和鲜鱼换现钱，未来码头收作物和趣味科技藏品换星元。货架可滚动，点商品后用滑块选 1–200 份，受库存或余额限制。未来码头右下角的小船可进入休闲钓鱼，3 种鱼和 3 种藏品按稀有度掉落，钓获自动入包。科技藏品仅供收藏或出售。钓鱼时农场继续运转。
- **科技与终局。** 采收、浇水、施肥、治虫、驱鸟、播种无人机的购买上限依次为 **8、6、3、2、2、8** 架，种子培育仪上限 **3** 台。终局要求开完 **36** 块田，且六类无人机各实际完成过一次对应作业。码头育苗台已移除。培育仪每台每批可放 1–10 袋同种普通种子，等待后领取等量优种，优种单株增产。
- **种子仓与播种。** 首架播种机附带种子仓，仓与玩家背包独立。多机按轮次分种，**实际落种严格按玩家投仓顺序**。飞机可就近改选空地。若玩家抢先种了它的目标地，剩余种子随飞机返仓并恢复原队序。前四架使用主泊位。从第 5 架起，增购需要已开垦至少 **24** 块田，第 5 架售价 **1,000 星元**。
- **画面与声音。** 人物和无人机按实际经过时间移动，场景以 1280 × 720 绘制后等比缩放。田块透视、Q 版田园轻科幻画风和机器与角色的前后遮挡都是现有表现的一部分。右上角设置分别控制配乐与动作音效。游戏美术和音频位于 [assets](./assets/)，展示用截图和动图位于 [docs/media](./docs/media/)。

## 修改从哪些文件入手

| 要改的内容 | 入口 |
| --- | --- |
| 作物、经济、地块与 XML 存档 | [FarmState.cs](./src/Farming/FarmState.cs)。施肥先看 `CanFeed`、`TryFeed`。运行时属性 `Plot.Fertilized` 对应已有 XML 字段 `AutoFed`。 |
| 设备解锁、培育、种仓队列、终局 | [FarmAutomation.cs](./src/Automation/FarmAutomation.cs)。机队飞行与找目标在 [HarvestFleet.cs](./src/Automation/HarvestFleet.cs)，播种机调度在 [SeederFlights.cs](./src/Automation/SeederFlights.cs)，种仓界面与泊位在 [SeedDepot.cs](./src/Automation/SeedDepot.cs)。 |
| 点击优先级、光标、互动与动画 | [Game.cs](./src/App/Game.cs) 处理命中与移动，到田后的采收和施肥由 [Interface.cs](./src/Presentation/Interface.cs) 结算。农具入口在 [FieldDrawer.cs](./src/Farming/FieldDrawer.cs)，所选道具光标在 [ToolSelection.cs](./src/Farming/ToolSelection.cs)，照料状态和动作分别在 [FieldCare.cs](./src/Farming/FieldCare.cs)、[CareAnimation.cs](./src/Farming/CareAnimation.cs)。 |
| 商店、钓鱼、显示与音频 | 交易看 [TradeCatalog.cs](./src/Trading/TradeCatalog.cs) 和 [TradeQuantity.cs](./src/Trading/TradeQuantity.cs)。钓鱼入口与抛竿提竿在 [Fishing.cs](./src/Fishing/Fishing.cs)，物品及背包在 [FishingCatch.cs](./src/Fishing/FishingCatch.cs)、[FishingBag.cs](./src/Fishing/FishingBag.cs)。缩放看 [FrameSurface.cs](./src/Presentation/FrameSurface.cs)，声音看 [FarmAudio.cs](./src/Audio/FarmAudio.cs)、[SoundSettings.cs](./src/Audio/SoundSettings.cs)。 |

## 构建、存档与待验证项

项目使用 C#、Windows Forms 和 System.Drawing。[build.ps1](./build.ps1) 调用 Windows 的 .NET Framework C# 编译器，编译 [src](./src/) 下的源码，并从 [assets](./assets/) 和 [config](./config/) 读取资源、图标和应用清单。仓库根目录执行 `.\build.ps1` 会生成 `build\沧海桑田·农具版.exe`。也可以通过 `-OutputFile` 指定候选程序的位置。

```powershell
$buildDir = Join-Path $env:TEMP ("canghai-build-" + [guid]::NewGuid().ToString("N"))
$null = New-Item -ItemType Directory -Path $buildDir
$candidate = Join-Path $buildDir "沧海桑田·农具版.exe"
.\build.ps1 -OutputFile $candidate
Get-FileHash -LiteralPath $candidate -Algorithm SHA256
```

- **发行基线。** 2026-11-29 核对的仓库主程序 SHA-256 为 `6E2D15952FAB332E1EC8B681C6F2293F4FDC6F5B2AB65B2F7D80864E44888540`。这是上述已测文件的标识。验证过候选后再替换仓库同名主程序。
- **存档。** 格式版本为 5。读取顺序是 `%LOCALAPPDATA%\沧海桑田` 下的 `自由农田.xml`、其 `.bak`、旧名 `农场存档.xml`、其 `.bak`。支持当前 36 格和旧 9、40、44 格农场，旧九格档从旧名路径迁入。即使从临时目录双击候选 EXE，游戏仍会读取玩家的真实存档。回归时可用 `SaveFile` 指向临时 XML，再用它初始化 `Game`。
- **复验入口。** 仓库目前没有统一的测试项目。上一轮的回归脚本保存在本机临时目录。若文件仍在，可运行 `& "$env:TEMP\canghai-feed-1201\RunFeedProbe.ps1" -GameFile $candidate` 验证施肥，或用同一参数运行 `$env:TEMP\canghai-roundrobin-1129\RunDockProbe.ps1` 验证种子仓。脚本随临时目录清理可能消失，最近改动的验收场景见上表。
- **体验验证。** 约 5 分钟获得首架无人机是设计目标。已有自动试玩记录为 4 分 34 秒，这次记录没有计入初玩者认路、阅读和处理前台提示的时间。真实新玩家的首次购机用时仍待试玩。
