<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/molnest-dark.png">
  <img src="docs/images/molnest.png" width="100%" alt="MolNest · Materials Studio 中文工作台，右侧为 N,N′-二甲基对苯二甲酰胺球棍模型">
</picture>
</p>

<p align="center"><strong>从三个字母，到 1,104 个原子。</strong><br>
从构建到计算，始终在同一个项目里。</p>

<p align="center">
  <a href="https://github.com/yorunohako/MolNest/releases/download/v0.3.0/MolNest-0.3.0-win-x64-Portable.zip"><img src="docs/images/download.svg" width="238" height="48" alt="下载 MolNest Windows x64 便携版 ZIP"></a>
</p>

<p align="center">
  v0.3.0 · 68.5 MB &nbsp; · &nbsp; <a href="https://github.com/yorunohako/MolNest/releases/tag/v0.3.0">发布说明</a> &nbsp; · &nbsp; <a href="#下载与校验">运行与校验</a>
</p>

<p align="center">
  <a href="docs/images/guide/ethanol.gif"><img src="docs/images/guide/ethanol.gif" width="100%" alt="输入 CCO 构建的乙醇。两个灰色碳原子、一个红色氧原子和六个白色氢原子"></a>
</p>

输入 `CCO`。两个碳，一个氧。MolNest 补上六个氢，生成了上图中正在旋转的乙醇分子。

要把 **16 个乙醇分子** 和 **320 个水分子** 放在一起，第一个水分子放在哪儿？第 320 个呢？填好两行数量，选好模拟盒条件，MolNest 就能调用 Materials Studio 来安排它们的位置。

**前四步可以离线完成。** 从第 5 步起，需要本机安装 Materials Studio（简称 MS）并具备相应模块许可。全程无需 Codex、AI 账号或手动配置 MCP。

<p align="center">
  <a href="#下载与连接">解压</a> &nbsp; · &nbsp; <a href="#构建与配方">建模</a> &nbsp; · &nbsp; <a href="#装填与计算">计算</a> &nbsp; · &nbsp; <a href="#轨迹分析">分析</a> &nbsp; · &nbsp; <a href="#生成提问">提问</a>
</p>

<details>
<summary><strong>看看 0.3.0 的连接与保存动效</strong></summary>

![连接与保存的细线光标动效演示](docs/images/motion-030.gif)

左侧放大显示光标的变化，右侧展示两处控件的实际比例。演示使用模拟状态，实际等待时间取决于本机响应。

</details>

## 下载与连接

### 01　解压后，双击这个图标

<p align="center">
  <a href="docs/images/guide/unpack.png"><img src="docs/images/guide/unpack.png" width="100%" alt="右键 ZIP 全部解压，进入 MolNest 文件夹，保留 runtime，双击 MolNest.exe"></a>
</p>

1. 在 **64 位 Windows 10 或 11** 上点页首蓝色按钮，或直接[下载便携版 ZIP](https://github.com/yorunohako/MolNest/releases/download/v0.3.0/MolNest-0.3.0-win-x64-Portable.zip)。请选文件名带 `Portable` 的压缩包。绿色「Code」菜单里的「Download ZIP」是源代码。
2. 在「下载」文件夹右键压缩包，选 **全部解压**。选择有写入权限的短英文路径。等解压完成，打开里面的 **MolNest** 文件夹。
3. 找到与 `runtime` 文件夹放在一起的 **MolNest.exe**，双击打开。Windows 隐藏扩展名时，找带球棍图标、类型为「应用程序」的 MolNest。

*便携版未签名。首次运行前可先[核对下载文件](#下载与校验)。若缺少 WebView2，请安装微软的 [WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。*

### 02　连接 MS，保存项目

<p align="center">
  <a href="docs/images/guide/connect.png"><img src="docs/images/guide/connect.png" width="100%" alt="我的项目。① 连接 Materials Studio，② 输入 EtOH-Water，③ 保存项目"></a>
</p>

1. 没有安装 MS 时，直接填写项目名称。已安装 MS 的话，在「我的项目」找到 **Materials Studio** 卡片，点 **连接**。等「已找到运行脚本，待检查连接」变成「检查通过」，再核对版本和「内置 MCP　已响应」。
2. 首次打开时已有一个「未命名项目」。在右侧「项目名称」填 `EtOH-Water`。
3. 点右下角 **保存项目**，选好文件夹，保存为 `EtOH-Water.molp`。接下来一直用这份文件。

<details>
<summary><strong>找不到 MS，或某个选项是灰色的？</strong></summary>

在连接卡片或左下角「偏好设置」点「选择安装目录」。选择同时包含 `bin` 和 `etc` 的 MS 根目录，检查其中是否有 `etc\Scripting\bin\RunMatScript.bat`，再看复检结果。

连接时会核对运行脚本、内置 MCP 和本机帮助。将鼠标停在灰色选项上可以查看原因。连接成功后，模块许可仍需在实际运行时确认。

参数目录参考 MS 23.1，包括 Forcite、Forcite 分析、Sorption、DMol³ 和 CASTEP。MS 2020 尚未完成实机验证。旧版若无法读取新版 XSD，请使用该版 MS 可以打开的结构副本，并核对成键、电荷和晶胞。

</details>

## 构建与配方

### 03　输入 CCO，得到一个乙醇分子

点左栏 **构建分子**。SMILES 是用字符表示原子连接方式的写法。第一次只需要填两格。

<p align="center">
  <a href="docs/images/guide/build.png"><img src="docs/images/guide/build.png" width="100%" alt="构建分子。① 组分名称 EtOH，② SMILES 为 CCO，③ 生成并加入个人库"></a>
</p>

1. 「组分名称」填 `EtOH`，这是乙醇的简称。
2. 「SMILES」填 `CCO`，末尾是大写字母 **O**。候选数保留 **10**，预优化选 **MMFF94**。
3. 点 **生成并加入个人库**。页面会切到「个人组分库」。在右侧「最近入库 · EtOH」核对分子式 `C2H6O` 和净电荷 `0`。

**乙醇已经存好了。** 软件会尝试生成 10 种空间排列，优先选已收敛候选中能量最低的一个。点「查看构象详情」可以看筛选过程。这里的预优化由本地 RDKit 完成，MS 力场仍需单独验证。

### 04　加 320 个水分子，只点一次「＋ 配方」

<p align="center">
  <a href="docs/images/guide/library.png"><img src="docs/images/guide/library.png" width="100%" alt="① 从最近入库的乙醇加入配方。返回组分库后，② 在水这一行点＋配方"></a>
</p>

1. 在右侧 EtOH 下方点 **加入配方**，软件会切到「组分配方」。旁边的「用于计算」适合单独计算这个分子。
2. 点右上角 **＋ 添加组分** 返回组分库。在「内置组分库」找到 **水 · H₂O**，点这一行的 **＋ 配方**。
3. 直接把乙醇和水的数量分别改为 `16` 和 `320`，按 <kbd>Tab</kbd> 离开输入框，再按 <kbd>Ctrl</kbd> + <kbd>S</kbd> 保存。

<p align="center">
  <a href="docs/images/guide/mixture.png"><img src="docs/images/guide/mixture.png" width="100%" alt="两行数量分别为 16 和 320。右侧显示 2 种组分、1,104 个原子，总形式电荷 0 e"></a>
</p>

<p align="center"><strong>16 × 9 ＋ 320 × 3 ＝ 1,104 个原子</strong></p>

每个乙醇有 9 个原子，每个水有 3 个。右侧「配方摘要」应显示 **2 种组分、1,104 个原子、总形式电荷 0 e**。看到这三个数，你就有了第一份可以保存、修改和复用的配方。

## 装填与计算

接下来用 **Amorphous Cell** 装填，再用 **Forcite** 做几何优化和单点能计算。请确认能使用这两个模块。下面的任务记录和核验值用于演示，未运行 MS 作业。练习参数仅用于熟悉操作。

### 05　把配方装进模拟盒

在「组分配方」点右下角 **下一步 · 分子装填**。装下这 336 个分子需要多大的盒子？可以从密度算起。

<p align="center">
  <a href="docs/images/guide/pack.png"><img src="docs/images/guide/pack.png" width="100%" alt="分子装填。① 选择目标密度，② 填 0.96，③ 检查并提交装填"></a>
</p>

1. 在右侧「模拟盒」将「指定尺寸」切换为 **目标密度**，让软件根据配方和密度确定盒子大小。
2. 填 `0.96` g/cm³。在「装填设置」核对力场 `COMPASSIII`、精度 `Medium`、CPU 核心数 `1`。其余先保留默认值。这里填的是初始密度。
3. 点 **检查并提交装填**。在确认框里核对乙醇 × 16、水 × 320、警告和输出位置。点 **保存并提交** 后会启动真实任务，使用本机资源和模块许可。

MolNest 会转到「任务中心」。等装填完成，展开 **结果核验**，看原子总数是否仍为 **1,104**。点「在 MS 中打开」查看三维结构。若没有这个按钮，可以从「打开 MS 项目」查看。

### 06　用整盒结构做几何优化

几何优化会调整原子位置，缓解装填后可能出现的局部拥挤。最关键的是选对输入。

<p align="center">
  <a href="docs/images/guide/next.png"><img src="docs/images/guide/next.png" width="680" alt="装填演示记录。找到装填结构 XSD，点同一行的使用末态结构"></a>
</p>

在 **装填结构 · XSD** 这一行点 **使用末态结构 → 设为输入**。这会把上一步得到的整盒结构交给下一步，无需自己翻文件夹。

在自动弹出的「添加计算」里搜 `几何优化`。会出现几个同名选项，这次选 **Forcite** 下面的那一个。

<p align="center">
  <a href="docs/images/guide/picker.png"><img src="docs/images/guide/picker.png" width="560" alt="在同名计算中选择 Forcite 的几何优化"></a>
</p>

如果已有待运行的草稿，结果会交给当前选中的步骤。请先确认步骤名称，必要时在「计算步骤」点「＋ 添加」，选好新步骤再指定输入。

<p align="center">
  <a href="docs/images/guide/optimize.png"><img src="docs/images/guide/optimize.png" width="100%" alt="① 核对几何优化的输入来自分子装填，② 点运行本步"></a>
</p>

1. 看参数区上方的「输入结构」，应为 `分子装填 · 结构 #001`。若只看到 EtOH，点「更换」选择装填结果。
2. 在「常用参数」核对力场 `COMPASSIII`、计算精度 `Medium`，底部核心数填 `1`。点 **运行本步**。
3. 确认框里应显示 `几何优化 ← 分子装填 · 结构 #001`。核对后点 **保存并提交**。

### 07　显示「已结束」，就能继续了吗？

先看「任务中心」里的 **本项目**。找到最新一条「计算流程 · 1 步」，确认任务为「Forcite · 几何优化」。展开 **结果核验**，找到「几何收敛」一行，看最右侧的 **读回**。

<p align="center">
  <a href="docs/images/guide/review.png"><img src="docs/images/guide/review.png" width="710" alt="演示记录中，几何收敛为已收敛，实际迭代数和末态势能尚未确认"></a>
</p>

**「已结束」说的是任务状态。「已收敛」说的是这次优化达到了设定的停止条件。** 图中几何已收敛，但实际迭代数和末态势能仍未读到。

如果显示「未收敛」「未确认」或「失败」，先点 **查看日志** 或 **打开 MS 项目** 核对原始报告。缺失的数值不能当作零。确认结构、力场和收敛状态后再继续。

### 08　不再移动原子，算一次能量

保持刚才优化好的原子位置，这个构型的势能是多少？这就是下一项 **单点能** 要回答的问题。

1. 在几何优化记录的「末态结构 · XSD」行，点 **使用末态结构 → 设为输入**。
2. 选 **Forcite → 单点能**。这一次，「输入结构」应变成 `几何优化 · 末态 #002`。

<p align="center">
  <a href="docs/images/guide/energy.png"><img src="docs/images/guide/energy.png" width="670" alt="单点能的输入已经变成几何优化的末态结构"></a>
</p>

保持与优化时一致的力场、精度和电荷设置。点 **运行本步**，核对 `单点能 ← 几何优化 · 末态 #002`，再点 **保存并提交**。完成后在「结果核验」看 **末态势能** 和单位 **kcal/mol**，与 MS 原始报告核对。这个数值表示当前构型在所选力场下的势能，不能直接当作溶解能。

**一个项目，三条记录。** `#001` 装填，`#002` 优化，`#003` 单点能。编号会随提交次数变化，实际操作时请核对项目名、任务名和输入来源。

<details>
<summary><strong>算完的文件在哪？下次从哪里继续？</strong></summary>

点任务卡片的「结果文件夹」，就能打开对应目录。默认情况下，`EtOH-Water.molp` 旁会有 `EtOH-Water_Results`。下次打开 MolNest，点「打开项目」选中这份 `.molp`，在「任务中心」切到「本项目」就能找回记录。

`.molp` 保存设置和文件引用。换电脑时请一并带上引用的个人组分和结果目录，恢复对应的库文件。想尝试另一份配方，可以先「另存为」再改数量。分享软件时请使用原始 ZIP，避免夹带个人数据。

</details>

## 轨迹分析

### 想看分子怎么动，得先有一条轨迹

刚才的单点能只计算了一个构型。如果想看水分子怎样围绕乙醇分布，可以从优化末态开始，另做分子动力学，保存一系列随时间变化的结构。

下面是独立的进阶示例。选中第 2 步，左边改参数，右边看这一步的输入和输出。

<p align="center">
  <a href="docs/images/workflow.png"><img src="docs/images/workflow.png" width="100%" alt="三步流程。选中 NVT 动力学，可见它接收 NPT 的末态结构，并将轨迹交给 RDF"></a>
</p>

**第 1 步** 运行 NPT 动力学。**第 2 步** 用它的末态结构跑 NVT 动力学。**第 3 步** 读取 NVT 轨迹，计算径向分布函数（RDF）。输入就绪时可点「运行本步」，也可以点「运行流程」按顺序执行。

### 一条轨迹，五种问法

在「轨迹分析」点 **项目轨迹**，或选择 XTD 和同名 TRJ。点 **组合**，就能给同一条轨迹安排多项分析。每项可以单独修改分组和参数，同一种分析也能重复添加。

<p align="center">
  <a href="docs/images/analysis.png"><img src="docs/images/analysis.png" width="100%" alt="五项分析共用同一条轨迹，当前选中乙醇与水的氢键统计"></a>
</p>

| 想知道什么 | 选择哪项分析 |
| --- | --- |
| 水氧更常出现在哪些距离？ | 径向分布 RDF |
| 指定距离内平均有多少个水氧？ | 配位数 |
| 乙醇和水之间形成多少个氢键？ | 氢键统计 |
| 分子随时间移动了多远？ | 均方位移 MSD |
| 在扩散区间里，分子扩散得多快？ | 扩散系数 |

*以上界面展示如何安排任务。正式研究还需要验证力场、平衡状态、采样时长和分析分组。*

## 生成提问

### 不知道下一步怎么做，也能问出一个好问题

假如你想研究「乙醇浓度变化时，乙醇和水之间的氢键会怎样变化」，却不知道哪些条件应该保持一致。

在「我的项目」填好 **研究目标**。回到「分子装填」，点底部的 **生成提问**。看看刚才填过的数字。

<p align="center">
  <a href="docs/images/guide/question.png"><img src="docs/images/guide/question.png" width="780" alt="生成提问窗口带入研究目标、密度 0.96、力场 COMPASSIII、精度 Medium 和 1 个核心"></a>
</p>

密度、力场、精度、核心数都在里面。换一页再点，问题也会跟着变。组合分析默认只整理当前项，点旁边的小箭头可以选 **全部分析**。

你可以直接改写问题，删去敏感信息，再点 **复制**，交给自己常用的 AI。MolNest 不会自动联网发送。查找建议中提到的功能时，按 <kbd>Ctrl</kbd> + <kbd>K</kbd> 搜索。计算步骤内还可以按中文名、MS 参数名或单位查找参数。

## 下载与校验

[下载 Windows x64 便携版](https://github.com/yorunohako/MolNest/releases/download/v0.3.0/MolNest-0.3.0-win-x64-Portable.zip) · [SHA-256 校验文件](https://github.com/yorunohako/MolNest/releases/download/v0.3.0/SHA256SUMS.txt) · [简明说明](release-tools/quickstart.txt) · [完整发布页](https://github.com/yorunohako/MolNest/releases/tag/v0.3.0)

需要 Windows 10 / 11 x64 和 [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/)。包内已有 MS-MCP、Node.js、Python、NumPy 和 RDKit。Materials Studio 与模块许可需自行准备。后台计算期间请保持电脑开机并登录。

<details>
<summary><strong>如何核对 v0.3.0 的下载文件？</strong></summary>

便携版未进行代码签名。在下载目录打开 PowerShell，运行下面的命令。

```powershell
Get-FileHash .\MolNest-0.3.0-win-x64-Portable.zip -Algorithm SHA256
```

请将输出的 Hash 与以下值逐位比较，字母大小写可以忽略。若不一致，先不要运行，重新下载后再核对。

`9ccbf97e09ffd2d7a7ba8c7fde54c7efac6e15a3b6c09a588f69d0f8c633db38`

</details>

---

[从源码构建](docs/BUILD.md) · [图标与数据来源](docs/sources.md) · [第三方声明](release-tools/THIRD-PARTY.md) · [反馈问题](https://github.com/yorunohako/MolNest/issues) · [OrbNest](https://github.com/yorunohako/OrbNest)

## 第三方组件与开源协议

感谢 [DrYe1109/MS-MCP](https://github.com/DrYe1109/MS-MCP) 与 [shengh_he](https://github.com/shenghhe-svg/shengh_he) 的上游工作。MolNest 已内置计算接口。如需从其他客户端调用，可单独使用 [MS-MCP 社区版](https://github.com/yorunohako/MS-MCP)。

| 用途 | 组件及许可 |
| --- | --- |
| 桌面界面 | Tauri · MIT 或 Apache-2.0，rfd · MIT。见 [Rust 依赖声明](release-tools/rust-notices.txt) |
| 计算接口 | [MS-MCP](runtime/MS-MCP/NOTICE.md) · [MIT](runtime/MS-MCP/LICENSE)，MCP TypeScript SDK 和 Zod · MIT |
| 本地运行环境 | [Node.js](runtime/Node-LICENSE) · MIT 及随附条款，CPython · PSF License 2 及历史许可 |
| 分子建模 | RDKit 和 NumPy 核心均采用 BSD-3-Clause，随附组件各有许可 |

[第三方许可索引](release-tools/THIRD-PARTY.md) · [原生组件补充声明](release-tools/native-notices.txt)

上述许可分别适用于对应组件。MolNest 自有代码尚未指定开源许可证。Materials Studio 为 BIOVIA 的商业软件，需另行安装和授权。MolNest 是独立项目。
