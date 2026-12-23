# 从源码构建

在 Windows x64 上操作。使用 Microsoft Edge WebView2 Runtime、PowerShell 7、Rust MSVC 工具链、Visual Studio C++ 构建工具和 Windows SDK。以下命令都从仓库根目录运行。

### 1. 准备本地运行环境

准备 Node.js 24.22.3 x64 和 npm，将对应的 `node.exe` 放入 `runtime`。锁文件记录了 MS-MCP 的依赖版本。

```powershell
npm ci --prefix ./runtime/MS-MCP --ignore-scripts
```

建模组件使用 CPython 3.12 x64、NumPy 2.3.5 和 RDKit 2026.9.1。准备对应的 Windows wheel，并在已安装指定 NumPy 的 Python 环境中执行以下命令。脚本检查 wheel 摘要，创建新的 `runtime/chem-python`，目标目录须尚不存在。

```powershell
python -IB ./runtime/chem_bundle.py ./rdkit-2026.9.1-cp312-cp312-win_amd64.whl
```

### 2. 编译与运行

首次构建先获取 Cargo 锁定的依赖。后续构建脚本使用本地缓存。

```powershell
cargo fetch --locked --manifest-path ./src-tauri/Cargo.toml
./build.ps1
./MolNest.exe
```

可选的 `./build-launcher.ps1` 会生成独立启动器。把启动器与主程序放在同一目录，或将 `MOLNEST_HOME` 设为主程序所在目录的绝对路径。启动器须与主程序使用不同文件名。

### 3. 离线测试与便携包

```powershell
$tests = (Get-ChildItem ./tests -Filter '*.test.mjs' -File).FullName
./runtime/node.exe --test --test-concurrency=1 @tests
```

部分界面测试还需可由 Node.js 加载的 Playwright、已安装的 Edge 和 Perl。可通过 `EDGE_PATH`、`MOLNEST_TEST_PERL` 指定程序。量子模块模拟测试从 `MS_HELP_ROOT` 读取本机 MS 23.1 的 scripting 帮助目录。请在独立测试目录执行。`tests/adsorption.cjs` 需自行指定测试模型。`tests/settings-probe.cjs` 会启动实际的 MS 作业，须单独评估计算资源和许可。

编译完成并备齐运行环境后，执行 `./package.ps1` 生成便携包。打包脚本按清单收集文件，检查解压内容并运行自检。对外分发前需再次检查最终 ZIP、源码和提交历史。

## 目录与数据

| 目录 | 用途 |
| --- | --- |
| `ui/` | 项目、任务、参数与分析界面 |
| `src-tauri/` | Windows 桌面外壳、系统交互和启动器 |
| `runtime/` | 建模、项目读写、资源队列、计算和结果核验 |
| `runtime/MS-MCP/` | MaterialsScript 接口及计算参数目录 |
| `tests/` | 模拟数据与回归测试 |
| `release-tools/` | 打包清单、使用说明与离线自检 |

项目、个人组分库和计算结果请保存到源码目录以外。仓库采用允许清单，新增源码类型或目录时应同时检查 `.gitignore`。内置模型仅包含水、钠离子和钙离子。
