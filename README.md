<div align="center">
  <img src="ui/molnest.png" width="82" alt="MolNest 球棍模型图标">
  <h1>MolNest</h1>
  <p><strong>面向 Materials Studio 的中文桌面工作台</strong></p>
  <p>从配方到轨迹分析，在一个项目里接着做。</p>
  <p>
    <a href="https://github.com/yorunohako/MolNest/releases/download/v0.2.10/MolNest-0.2.10-win-x64-Portable.zip"><strong>↓ 下载 Windows x64 便携版</strong></a>
    &nbsp; · &nbsp; v0.2.10 &nbsp; · &nbsp; 68.3 MB
  </p>
  <p>
    <a href="release-tools/quickstart.txt">使用说明</a> &nbsp;·&nbsp;
    <a href="https://github.com/yorunohako/MolNest/releases/tag/v0.2.10">版本与校验值</a> &nbsp;·&nbsp;
    <a href="docs/BUILD.md">从源码构建</a>
  </p>
</div>

![MolNest 计算任务界面。选中 NVT 动力学，可查看上一步输入、参数和后续 RDF 分析。](docs/images/workflow.png)

上图中，第 2 步 NVT 动力学接收第 1 步 NPT 的末态结构。第 3 步径向分布函数分析读取 NVT 轨迹。选中任一步，便能核对它的输入、参数和输出去向。可以单独运行这一步，也可以按顺序运行整个流程。

> **运行条件**　Windows 10 / 11 x64，需安装 [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。便携版已包含 MS-MCP 和本地建模环境，无需 Codex、AI 账号或手动配置 MCP。调用 Materials Studio 计算时，须自行安装 MS 并取得相应模块许可。

## 先试一份配方

不启动 Materials Studio，也能验证本地项目是否正常工作。

1. 下载上方的 **Portable.zip** 并完整解压，保留 `MolNest.exe` 旁边的 `runtime` 文件夹。双击 `MolNest.exe`。GitHub 的 `Source code` 下载项供开发者使用。
2. 在「我的项目」填写名称，按 <kbd>Ctrl</kbd> + <kbd>S</kbd> 保存为 `.molp`。
3. 在「个人组分库」找到「水 · H₂O」，点「＋ 配方」，将数量改为 **10**。右侧「配方摘要」应显示 **30 个原子，总形式电荷 0**。
4. 想加入乙醇时，在「构建分子」输入名称和 SMILES `CCO`，点「生成并加入个人库」。可以查看本地构象和预优化信息，再把乙醇加入配方。

准备实际计算时，回到「我的项目」点「连接」。若未自动找到 MS，在「偏好设置」中选择含 `bin` 和 `etc` 的安装目录。

## 同一份配方，两种工作视角

| 分子装填 | 组合轨迹分析 |
| :--- | :--- |
| [![分子装填的密度、力场和高级选项](docs/images/packing.png)](docs/images/packing.png) | [![同一条轨迹配置五项分析，当前选中乙醇与水的氢键统计](docs/images/analysis.png)](docs/images/analysis.png) |
| 选定组分与数量，按目标密度或盒尺寸装填。常用设置直接可见，需要时再展开高级选项。 | 同一条轨迹可安排 RDF、配位数、氢键、MSD 和扩散分析。同一种分析也能重复添加，分别指定分组。 |

*点击图片可放大。所有界面使用乙醇水溶液演示数据，画面中的步骤尚未运行，参数仅用于展示操作。*

## 从上次停下的地方继续

- **找参数**　按 <kbd>Ctrl</kbd> + <kbd>K</kbd> 搜索功能。在计算步骤中还可以按中文名、MS 参数名或单位筛选。
- **核对设置**　「生成提问」会整理当前页面的参数和项目上下文，供你自行复制。组合分析默认只整理当前项，可在旁边的菜单里选择「全部分析」。
- **接着计算**　在「任务中心」查看日志、核验结果和原始文件。根据下一步需要，选择末态结构或轨迹，保留各自的来源。
- **迁移项目**　`.molp` 保存设置和文件引用。换电脑时，请同时带上实际使用的个人组分和结果文件。

<details>
<summary><strong>兼容性、许可与计算结果的边界</strong></summary>

参数目录以 Materials Studio 23.1 为参考，覆盖 Forcite、Forcite 分析、Sorption、DMol³ 和 CASTEP。连接时会检查运行脚本并尝试核对本机帮助。置灰项可悬停查看原因。连接成功不代表具备所有模块许可。MS 2020 尚未完成实机验证。

RDKit 预优化可用于准备初始构象。正式计算前，仍需针对具体体系核对结构、电荷、力场参数和收敛条件。运行后台任务时请保持电脑开机和登录。

</details>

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
