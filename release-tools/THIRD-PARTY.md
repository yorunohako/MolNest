# MolNest 0.2.10 · 第三方组件与许可

本页列出 MolNest 使用的主要第三方组件。各项许可仅适用于对应的第三方组件。完整条款与版权声明以随附文件为准。下列路径均从源码根目录或解压后的 `MolNest` 目录起算。

## 桌面与计算接口

| 组件 | 许可与署名 | 随附文件 |
| --- | --- | --- |
| MS-MCP 0.2.0 | MIT。感谢 [shengh_he](https://github.com/shenghhe-svg/shengh_he) 的上游工作。 | `runtime/MS-MCP/LICENSE` 与 `runtime/MS-MCP/NOTICE.md` |
| Node.js 24.22.3 | Node.js 主体采用 MIT，内含组件另附声明。 | `runtime/Node-LICENSE` |
| MCP TypeScript SDK 1.29.0、Zod 3.25.76 | 两者均为 MIT。 | 便携版 `runtime/MS-MCP/node_modules/` 内各包的许可文件 |
| Tauri 2.12.5、serde_json 1.0.154 | MIT 或 Apache-2.0 | 源码 `release-tools/rust-notices.txt` 或便携版 `runtime/Rust-NOTICES.txt` |
| rfd 0.17.2 | MIT | 同上 |

Rust 依赖索引包含版本、上游源码地址与许可正文。MS-MCP 的 JavaScript 依赖版本见源码中的 `runtime/MS-MCP/package-lock.json`。

## 分子建模

以下路径以便携版的 `runtime/chem-python/` 为起点。

| 组件 | 许可 | 随附文件 |
| --- | --- | --- |
| CPython 3.12.14 | PSF License 2 及随附历史许可 | `LICENSE.txt` |
| NumPy 2.3.5 | BSD-3-Clause。内含 OpenBLAS、LAPACK 和 GCC 运行库的独立条款与例外。 | `packages/numpy-2.3.5.dist-info/LICENSE.txt` |
| RDKit 2026.9.1 | RDKit 核心采用 BSD-3-Clause。 | `packages/rdkit/license.txt` |
| RDKit Python wheel 打包项目 | MIT，Christopher Kuenneth | `packages/rdkit-2026.9.1.dist-info/LICENSE.md` |

NumPy 子模块另见 `packages/numpy/ma/LICENSE` 和 `packages/numpy/random/LICENSE.md`。Expat、libffi、libmpdec、liblzma、zlib、pocketfft、Boost、InChI、RingDecomposerLib、CoordGen 和 maeparser 的补充声明与来源见本页同级的 [native-notices.txt](native-notices.txt)。

## 运行环境

Materials Studio 是 BIOVIA 的商业软件，须自行安装并取得所用模块的授权。Microsoft Edge WebView2 Runtime 由系统提供或另行安装。便携包中的 Microsoft Visual C++ 运行库适用微软的相关条款。MolNest 是独立项目，与上述厂商无官方隶属关系。
