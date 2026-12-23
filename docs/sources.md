# 图标与数据来源

## MolNest 标识与封面

MolNest 的五球四棍标识沿用[应用图标](../ui/molnest.png)。[浅色](images/molnest.png)与[深色](images/molnest-dark.png)封面展示同一分子的两个视角。品牌标识是字母 M 的图形设计，不表示化学结构。

右侧球棍图绘制的是 N,N′-二甲基对苯二甲酰胺，SMILES 为 `CNC(=O)c1ccc(C(=O)NC)cc1`。使用便携版所含的 RDKit 2026.09.1 补氢，以 ETKDGv3 生成候选构象（种子 210），再用 MMFF94 预优化。选取本次已收敛候选中能量最低者的三维坐标绘制球棍图。球体、键宽与照明均为展示而调整，图中构象仅用于插图。

## 界面示例

[计算步骤](images/workflow.png)、[装填设置](images/packing.png)和[组合分析](images/analysis.png)来自 MolNest 0.2.10 的真实前端。界面使用合成的乙醇水溶液示例，演示如何安排步骤、调整装填选项和复用轨迹。未执行图中步骤，不包含个人项目、实测轨迹或科研结论。

## 新手图解

[发布页上的教程](https://github.com/yorunohako/MolNest/releases/tag/v0.2.10)使用全新的乙醇水溶液示例。[解压图](images/guide/unpack.png)是操作示意图。[旋转的乙醇分子](images/guide/ethanol.gif)按 v0.2.10 便携版从 `CCO` 生成的 XSD 坐标绘制。9 个原子、8 条键，旋转过程中构象保持不变。三维建模使用 RDKit 2026.09.1、ETKDGv3 和 MMFF94，候选数为 10。

[图解中的界面](images/guide/)来自 v0.2.10 的前端，蓝框和数字为教学标记。构建结果来自便携版的本地建模工具，配方使用 16 个乙醇和 320 个水分子。连接状态、文件对话框返回值、任务记录与核验数据使用演示数据。未调用 Materials Studio 计算。

[0.3.0 动效演示](images/motion-030.gif)使用 MolNest 的同版界面代码离线渲染。连接与保存状态由演示页面触发，无实际项目或计算数据。

## 软件组件

MS-MCP 的上游来源见[署名说明](../runtime/MS-MCP/NOTICE.md)。RDKit、NumPy、Tauri 等组件的许可与随附文件位置见[第三方声明](../release-tools/THIRD-PARTY.md)和[原生组件补充声明](../release-tools/native-notices.txt)。
