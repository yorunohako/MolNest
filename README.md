<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/molnest-dark.png">
  <img src="docs/images/molnest.png" width="100%" alt="MolNest · Materials Studio 中文工作台，右侧为 N,N′-二甲基对苯二甲酰胺球棍模型">
</picture>

<p align="center"><strong>从一份配方开始，把装填、计算和轨迹分析放进同一个项目。</strong></p>

<p align="center">
  <a href="https://github.com/yorunohako/MolNest/releases/download/v0.2.10/MolNest-0.2.10-win-x64-Portable.zip"><img src="docs/images/download.svg" width="238" height="48" alt="下载 MolNest Windows x64 便携版 ZIP"></a>
</p>

<p align="center">
  v0.2.10 · 68.3 MB &nbsp; · &nbsp; <a href="https://github.com/yorunohako/MolNest/releases/tag/v0.2.10">新手图解</a> &nbsp; · &nbsp; <a href="https://github.com/yorunohako/MolNest/releases/download/v0.2.10/SHA256SUMS.txt">下载校验文件</a>
</p>

MolNest 在 Windows 10 / 11 x64 上运行，需要 [WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。便携版内置 MS-MCP 和本地建模环境，无需 Codex、AI 账号或手动配置 MCP。构建分子和编辑配方可离线完成。提交计算需自行安装 Materials Studio 并取得相应模块许可。

**第一次打开 MolNest？** [从三个字母到 1,104 个原子，跟着图解做第一盒乙醇水溶液](https://github.com/yorunohako/MolNest/releases/tag/v0.2.10)。从解压开始，学会连接 MS、构建分子、装填、优化，再用优化后的结构计算单点能。

## 三步计算，输入从哪里来？

以乙醇水溶液为例。第 1 步运行 NPT 动力学，第 2 步 NVT 接收它的末态结构，第 3 步读取 NVT 的轨迹，计算径向分布函数（RDF）。选中任一步，左侧编辑参数，右侧核对输入来源和结果去向。

[![选中第 2 步 NVT 动力学，核对从 NPT 继承的末态结构和下一步要使用的轨迹](docs/images/workflow.png)](docs/images/workflow.png)

输入就绪后，点「运行本步」可以单独计算。若上一步还没生成所需的结构或轨迹，点「运行流程」即可按顺序执行。

## 一份配方，一条轨迹，五项分析

**分子装填**　指定组分和数量，按目标密度或盒尺寸装填。下图用 16 个乙醇分子和 320 个水分子演示如何设置模拟盒。

**组合分析**　同一条轨迹可安排 RDF、配位数、氢键、均方位移和扩散分析。也可以把同一种分析加两次，分别选择不同的原子组。

<p align="center">
  <a href="docs/images/packing.png"><img src="docs/images/packing.png" width="49%" alt="乙醇水溶液的装填条件、组分数量和高级选项"></a>
  <a href="docs/images/analysis.png"><img src="docs/images/analysis.png" width="49%" alt="五项分析共用一条轨迹，当前选中乙醇与水的氢键统计"></a>
</p>

*点击图片可放大。三张界面图均为提交前的演示，参数仅用于说明操作。*

## 第一次使用

1. [下载 Windows x64 便携版](https://github.com/yorunohako/MolNest/releases/download/v0.2.10/MolNest-0.2.10-win-x64-Portable.zip)，完整解压到可写的短英文路径。双击 `MolNest.exe`，保留同级的 `runtime` 文件夹。
2. 在「我的项目」填写名称，按 <kbd>Ctrl</kbd> + <kbd>S</kbd> 保存为 `.molp`。从「个人组分库」找到「水 · H₂O」，点「＋ 配方」，将数量改为 **10**。此时「配方摘要」应显示 **30 个原子，总形式电荷 0**。
3. 想加入乙醇时，在「构建分子」输入名称和 SMILES `CCO`，点「生成并加入个人库」。查看构象和预优化信息，再将乙醇加入配方。
4. 需要实际计算时，回到「我的项目」点「连接」。若未自动找到 MS，在「偏好设置」选择含 `bin` 和 `etc` 的安装目录。

<details>
<summary><strong>版本兼容性与计算前检查</strong></summary>

参数目录以 Materials Studio 23.1 为参考，覆盖 Forcite、Forcite 分析、Sorption、DMol³ 和 CASTEP。连接时会检查运行脚本并尝试核对本机帮助。置灰项可悬停查看原因。连接成功不代表具备所有模块许可。MS 2020 尚未完成实机验证。

RDKit 预优化用于准备初始构象。正式计算前，仍需核对结构、电荷、力场参数和收敛条件。运行后台任务时请保持电脑开机和登录。此便携版未进行代码签名，请核对[下载文件的 SHA-256](https://github.com/yorunohako/MolNest/releases/download/v0.2.10/SHA256SUMS.txt)。

</details>

## 从上次停下的地方继续

**查找参数**　按 <kbd>Ctrl</kbd> + <kbd>K</kbd> 搜索功能。在计算步骤中可以按中文名、MS 参数名或单位筛选。

**整理问题**　「生成提问」整理当前参数和项目上下文，供你自行复制。组合分析默认只整理当前项，也可以在旁边的菜单中选「全部分析」。

**核对结果**　「任务中心」保留各步的日志、核验信息和原始文件入口。根据下一步的需要，选用末态结构或轨迹。

**迁移项目**　`.molp` 保存设置和文件引用。换电脑时，请同时带上实际引用的组分和结果。分享软件时，请转发原始 ZIP，避免夹带个人项目。

---

[从源码构建](docs/BUILD.md) · [图标与数据来源](docs/sources.md) · [第三方声明](release-tools/THIRD-PARTY.md) · [反馈问题](https://github.com/yorunohako/MolNest/issues) · [OrbNest](https://github.com/yorunohako/OrbNest)

## 第三方组件与开源协议

感谢 [shengh_he](https://github.com/shenghhe-svg/shengh_he) 的上游工作。MolNest 在 MS-MCP 的基础上提供本地计算接口。

| 用途 | 组件及许可 |
| --- | --- |
| 桌面界面 | Tauri · MIT 或 Apache-2.0，rfd · MIT。见 [Rust 依赖声明](release-tools/rust-notices.txt) |
| 计算接口 | [MS-MCP](runtime/MS-MCP/NOTICE.md) · [MIT](runtime/MS-MCP/LICENSE)，MCP TypeScript SDK 和 Zod · MIT |
| 本地运行环境 | [Node.js](runtime/Node-LICENSE) · MIT 及随附条款，CPython · PSF License 2 及历史许可 |
| 分子建模 | RDKit 和 NumPy 核心均采用 BSD-3-Clause，随附组件各有许可 |

[第三方许可索引](release-tools/THIRD-PARTY.md) · [原生组件补充声明](release-tools/native-notices.txt)

上述许可分别适用于对应组件。MolNest 自有代码尚未指定开源许可证。Materials Studio 为 BIOVIA 的商业软件，需另行安装和授权。MolNest 是独立项目。
