# 图标与数据来源

## MolNest 标识与封面

MolNest 的五球四棍标识沿用[应用图标](../ui/molnest.png)。[浅色](images/molnest.png)与[深色](images/molnest-dark.png)封面展示同一分子的两个视角。品牌标识是字母 M 的图形设计，不表示化学结构。

右侧球棍图绘制的是 N,N′-二甲基对苯二甲酰胺，SMILES 为 `CNC(=O)c1ccc(C(=O)NC)cc1`。使用便携版所含的 RDKit 2026.09.1 补氢，以 ETKDGv3 生成候选构象（种子 210），再用 MMFF94 预优化。选取本次已收敛候选中能量最低者的三维坐标绘制球棍图。球体、键宽与照明均为展示而调整，图中构象仅用于插图。

## 界面示例

[计算步骤](images/workflow.png)、[装填设置](images/packing.png)和[组合分析](images/analysis.png)来自 MolNest 0.2.10 的真实前端。界面使用合成的乙醇水溶液示例，演示如何安排步骤、调整装填选项和复用轨迹。未执行图中步骤，不包含个人项目、实测轨迹或科研结论。

## 软件组件

MS-MCP 的上游来源见[署名说明](../runtime/MS-MCP/NOTICE.md)。RDKit、NumPy、Tauri 等组件的许可与随附文件位置见[第三方声明](../release-tools/THIRD-PARTY.md)和[原生组件补充声明](../release-tools/native-notices.txt)。
