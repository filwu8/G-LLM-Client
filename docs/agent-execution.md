# Agent execution

## 职责与使用

客户端提供通用工具、系统隔离、审批与本地变量存储。模型根据 `AGENTS.md` / `SKILL.md` 决定业务配置需求及认证步骤；客户端不内置 ERP 账号或业务 API 字段。Agent 设置中的「全选／全部取消」覆盖弹窗内所有勾选项（包括变量注入）；保存时整份设置写入当前助手，该助手新开会话会继承，其他助手不受影响。变量的具体值仍按工作区加密保存，换工作区后可能需要重新填写。

专用浏览器窗口沿用主程序的品牌图标，开发版和安装版分别从项目资源及安装资源读取同一张图。当前每个会话只有一个浏览器页面，`navigate` 会替换当前页面；尚无标签栏或新建／切换／关闭标签工具，网站弹窗及新窗口仍被阻止。

### Windows 窗口控制

从输入框旁的 **电脑与浏览器** 进入 Agent 设置。打开 **接管已打开的浏览器** 后，可让助手在已打开的 Chrome、Edge、360 安全浏览器、360 极速浏览器或极速 X 窗口中操作当前标签页和登录状态。也可选择 Firefox、Brave、Opera 或 Vivaldi。连接使用浏览器可见界面和 Windows UI Automation，无需扩展、调试端口或另建浏览器资料。不同内核和页面提供的可访问控件会有差异。

打开 **操控 Windows 应用** 后，可让助手列出窗口、读取可访问控件、点击、滚动、输入文字和使用快捷键。支持图像输入的模型也可在获批后读取所选窗口截图，并用截图坐标定位控件。应用需能提供窗口截图。窗口标题变化时重新列出窗口，每次输入后重新观察。若 Windows 阻止聚焦，先手动将目标窗口置于前台。

窗口权限与内置 AI 浏览器、主机命令分别开启。每次列出窗口、读取和输入都要审批，包括完全授权模式。窗口标题、可访问文字和获批截图会送给当前模型供应商。密码输入与提权由用户处理。窗口引用仅在当前任务有效。[Microsoft UI Automation 文档](https://learn.microsoft.com/windows/win32/winauto/uiauto-obtainingelements)

空间绑定一个项目文件夹，新会话使用该文件夹并共享原始文件与成果；不选目录时，新空间会自动创建带名称的目录。历史会话保留原有文件路径，修改空间目录不搬走历史文件。未建立项目的普通对话继续使用独立会话空间。文件夹按钮只展开或收起当前空间文件，空间目录在“管理工作空间”中配置。

拖入或添加外部文件会复制原件到 `incoming/`，同名文件使用编号避免覆盖。工作区内文件直接引用。附件保存工作区根目录和相对路径，重启及数据迁移后仍可读取；提取的正文可截断，Agent 可通过 `read_document` 分段读取原件。拖入和粘贴原件上限 12 MiB，更大的文件使用系统文件选择器添加；支持的正文提取仍遵守格式及读取大小限制。扫描件尚未增加 OCR。导入文件与 Agent 任务共用目录占用检查。

扩展管理位于“设置 → 扩展与技能”。`get_application_configuration` 只返回允许管理的设置及当前项目技能元数据，不返回凭据。`update_application_settings` 通过存储接口修改白名单设置；`configure_assistant_skill` 创建或更新当前助手绑定的说明技能，保留旧版本。两种写操作始终展示预览并要求批准，包括完全授权模式；审批期间同一设置或技能发生变化会拒绝旧预览。配置生效后同步窗口，当前请求保留开始时的设置与技能。MCP 服务有完整运行链路：stdio 由客户端拉起子进程，Streamable HTTP / SSE 走远程连接，工具清单按需刷新，每次调用前经审批。客户端仍不代为安装服务端程序。插件仍是配置声明，未提供运行链路，不得报告安装成功。

1. 绑定工作区，点击 **Agent 设置**，开启 Python / Shell。
2. 默认使用 **操作系统原生沙箱**，默认禁止联网。需要访问 ERP 等业务服务时，用户主动开启联网。
3. 模型调用 `request_environment_variables` 声明名称及用途，设置弹窗自动显示；也会从根目录 `.env.example` 提取变量名，绝不预填写其示例值。用户本地填写并勾选允许注入的变量，然后保存。
4. 在聊天上方选择 **请求批准 / 帮我批准 / 完全授权**。需要审批时展示完整代码、工作目录、执行模式、网络开关和注入名称。模型不能改变权限、启用网络或写入变量值。
5. 配置完成后重新发送任务。变量值在每轮开始时冻结，更新从下一轮生效。真实登录身份必须由业务工具认证结果确认。

未手动绑定目录时，会话在当前数据目录的 `agent-workspaces/` 中自动分配独立、持久的工作空间。普通问答沿用聊天链路；明确的文件任务及已有文件交付的后续操作使用工作区工具。自动空间默认请求批准，电脑、浏览器、Python/Shell 均不会自动开启，也不会继承其他会话的目录授权。解绑会取消当前执行与待处理审批；后续任务可回到自动会话空间。已生成文件不会因会话空闲而清理。

更改或恢复数据目录前，同时检查普通聊天、工作区 Agent、待审批操作、本地文件任务、执行诊断和变量更新；已停止的任务必须完成清理后才能迁移。迁移先复制并逐文件校验，更新会话根目录、历史产物根目录、项目与 Skill 路径、文件链接和加密变量的路径绑定，再原子更新位置配置并立即切换。加密变量仅复制密文绑定，OS 凭据库和 Chromium profile 保留在应用 profile 中。外部授权目录保持原位置；源数据与被覆盖的目标数据保留备份。旧窗口提交的旧路径会映射到当前数据目录。

Agent 设置在启用 Python/Shell 时自动检查当前所选执行配置，也可点击“重新检查”。检查所选目录的读写权限、Python 在所选执行模式中的启动能力、Shell 本身是否可执行，并在独立临时目录检查适用的写入回写和隔离边界。Python 不可启动时，Python 相关隔离/回写检查会标为跳过，Shell 状态仍单独检查。允许联网时以 `example.com` 检查 DNS 和 TCP；禁网模式不做联网探测，主机模式不宣称隔离通过。探测不读取业务文件或密钥，不调用 ERP 或其他业务 API。目录权限检查不等于整个工作区已通过 128 MiB 快照限额，也不验证第三方 Python 包或业务身份。工作区任务会在所选模式中实测 Python 启动能力；不可用时不向模型提供 Python 工具，并要求它用 JavaScript 或专用工具继续完成同一目标，不会自动回退到主机执行。

Python 工具和 Shell 的 PATH 优先使用同一套已发现的 Python 安装，避免 macOS Shell 命中 `/usr/bin/python3` 的 Xcode 启动器而直接 Python 工具使用 Homebrew 的不一致。macOS 开启联网时只额外放行 DNS 所需的目录服务查询及 `/private/var/run/mDNSResponder` 套接字，不放开任意 Unix socket；禁网配置不包含这些授权。此次故障已由本机沙箱拒绝日志和修复前后执行结果复现。相关平台参考：[Gemini CLI 的 macOS DNS 服务说明](https://github.com/google-gemini/gemini-cli/blob/main/packages/cli/src/utils/sandbox-macos-permissive-open.sb)；本实现未采用其中的宽泛网络授权。

权限按会话保存；加密变量按规范化的工作区路径隔离。同一目录的多个助手/会话可复用变量，但各会话仍需单独允许注入。不同工作区不共享值。删除变量会删除该工作区的加密副本；不删除用户已有的 `.env`。

## 三档授权

| 操作 | 请求批准 | 帮我批准 | 完全授权 |
| --- | --- | --- | --- |
| 工作区读取、搜索、日志查询、替换预演 | 直接执行 | 直接执行 | 直接执行 |
| 工作区写入、批量替换提交、受限 JavaScript | 逐次询问 | 自动执行 | 自动执行 |
| 已配置沙箱内 Python/Shell，含后台任务 | 逐次询问 | 自动执行 | 自动执行 |
| 已启用的主机执行或扩展 HTTP 工具 | 逐次询问 | 逐次询问 | 自动执行 |

“帮我批准”按实际执行边界决策，不通过猜测脚本文本判定只读，也不额外调用模型做审批。已允许的沙箱联网及变量注入不再单独弹窗。授权档位不改变沙箱、网络、只读/读写、工具启用和变量白名单；完全授权也不会让不可用沙箱自动退回主机。批量替换始终保留预演、版本检查和一次性计划，只有人工弹窗随档位变化。自动批准写入和脚本会记录在活动日志中。

默认或未知档位按“请求批准”处理；原有会话保留已选档位，修正后的语义从下一次请求开始生效。切换档位不会代答已经弹出的批准请求。

## 三个平台

| 平台 | 执行后端 | 依赖与边界 |
| --- | --- | --- |
| macOS | 系统 `sandbox-exec` / Seatbelt，默认拒绝策略 | 读取必要的系统及 Python 运行库、写入临时工作区；阻止其他用户目录、Unix socket、Apple Events 及非允许的 Mach 服务。接口已弃用，需持续兼容性测试。 |
| Linux | `/usr/bin/bwrap` + seccomp | x64/arm64；需 Bubblewrap 和系统允许的非特权用户命名空间。独立 PID/挂载等命名空间、丢弃 capabilities；seccomp 阻止 Unix socket、ptrace、setns 等操作。Python 使用 `/usr` 下系统安装。 |
| Windows | write-restricted token + ACL（随 Harness 运行时提供） | Windows 10/11；使用随 Harness 运行时附带的 `dsh-sandbox-windows-acl` 启动器。它从调用者令牌派生带 `WRITE_RESTRICTED` 的受限令牌，只对工作区快照与私有临时目录授予能力 SID 的写 ACL，工作区外的写入由操作系统拒绝；Setup 失败即阻断，绝不退回宿主。与旧 AppContainer 不同，不需要 Python 安装目录对容器可读，也不因系统拒绝 AppContainer 子进程而失效。该后端只隔离写入：不隔离读取（沿用调用者对 SDK、工具链的读取权限），也不过滤网络；网络开关在 Windows 后端不产生强制隔离，界面与配置不应声称其提供网络隔离。 |

缺少后端、系统策略不允许或启动失败时明确报错，**不退回宿主执行**。设置中的“后端已找到”是依赖检查，不表示通过了当前系统的执行验证。

每次工作区任务会按用户选定的执行模式实际探测一次 Python 启动能力，并在当前客户端进程内缓存结果。探测失败时本轮不向模型提供 Python 工具，仍可使用 Shell、受限 JavaScript 和专用文件工具；不会自动改为本机执行。安装/修复 Python 或调整运行时可读权限后需重启客户端重新探测。用户也可以主动切换到本机执行，但该模式没有 OS 沙箱。

网络是明确的二选一权限：默认关闭；开启后允许互联网及局域网访问，**不是域名白名单**。Windows 后端不创建回环豁免，不修改机器防火墙，也不强制过滤网络流量：开启后命令按调用者的正常网络权限运行，并会明确提示该后端不提供网络隔离。无法靠这个开关限制某个 ERP 账号可修改哪些业务对象。系统自身可读取的公共运行库仍然可见。

## 临时工作区与回写

每条沙箱命令使用独立临时副本，排除 `.env`、`.ssh`、`.aws`、`.gnupg`、`.git` 等已知凭据/元数据路径以及符号链接。不读取硬链接、设备文件、套接字等特殊输入。工作区上限 128 MiB / 10000 项；这是副本大小限制，不是跨平台进程内存限额。

成功退出后按内容哈希检查文件差异并回写；运行期间发生的用户并发编辑会阻止覆盖。失败或在执行完成前取消不会回写。产物中的链接和特殊文件被拒绝。回写是逐文件操作，不是跨文件事务；磁盘故障可能导致部分回写。当前同步普通文件的创建、修改与删除，不同步目录权限、所有者或空目录变化。

系统隔离约束被启动的 Python/Shell 及其子进程。macOS 停止采用进程组，刻意脱离进程组的后台进程不能保证立即清理，但仍受其继承的 Seatbelt 权限限制；Linux PID 命名空间提供更强的子进程收尾，Windows ACL 后端把写限制传给子进程并在超时时终止进程树，但不提供命名空间级隔离。所有平台都不能撤销已完成的远程业务写入。POSIX 后端没有额外内存/CPU配额；单次执行限制 120 秒、128 KB 输出。

用户可明确选择 **完全授权本机执行**。该模式没有 OS 沙箱，可访问用户本机文件、凭据及网络；默认和旧会话未指定模式时均采用沙箱。原 JavaScript 工具继续使用已有受限 runner，不应把其 VM 当作此处的 OS 原生隔离。

## 密钥存储

变量值由主进程加密后存于用户数据目录的 `agent-credentials/`，不进入会话状态、助手模板、聊天或 `.env`。渲染层只能获取名称、用途和配置状态，不能读取已保存的明文。Windows 使用 Electron `safeStorage`（DPAPI），Linux 使用系统 secret store；macOS 的 GitHub 版是 ad-hoc 签名，钥匙串授权会随每次升级失效并弹出系统提示，因此改用 AES-256-GCM 加 0600 权限的本地密钥文件（`local-secret-key-v1.bin`），不再访问钥匙串。该 macOS 方案不具备钥匙串的进程隔离：同账号进程可以读取密钥文件，但仍是密文存储，不是明文降级。旧版 Keychain 密文不会被自动读取，需要重新输入一次。Linux `basic_text` 后端和没有系统加密能力的环境被拒绝，不使用固定密钥或明文降级。

这是静态存储保护，不是对已控制当前系统账号的攻击者的防护。执行时，仅解密该会话允许注入的名字；每个命令再次申请其中的子集。已注入的密钥在脚本内存中可用。输出只对已加载凭据的原文脱敏，无法保证拦截编码、拆分、产物或网络外传。

兼容读取根目录 `.env`，仅解析数据、不 source、不展开命令；加密存储中的同名已授权值优先。运行时控制变量（PATH、BASH_ENV、PYTHONPATH 等）不能注入；不继承客户端完整环境。专用文件工具禁止读取真实 `.env`，但允许检查元数据及原子创建不存在的空值模板，禁止覆盖现有凭据文件。

## 验证

`pnpm test:sandbox` 覆盖真实 Python/Shell、越界文件访问、凭据副本排除、子进程越界、网络开关、回写冲突和加密存储协议。macOS 已在本机运行；Linux/Windows 加入独立 CI job，未在这台 macOS 上实测，须观察 CI 结果后再认定发布就绪。完整检查为 `pnpm test` 与 `pnpm build`。

参考：[Apple sandbox-exec 手册](https://man.freebsd.org/cgi/man.cgi?manpath=macOS+26.4&query=sandbox-exec&sektion=1)、[Bubblewrap](https://github.com/containers/bubblewrap)、[CreateRestrictedToken](https://learn.microsoft.com/en-us/windows/win32/api/securitybaseapi/nf-securitybaseapi-createrestrictedtoken)、[Electron safeStorage](https://github.com/electron/electron/blob/main/docs/api/safe-storage.md)。

## English

The client supplies generic execution, permissions and local credentials; the model uses AGENTS.md/SKILL.md for business onboarding. Enable Python/Shell in Agent settings. Select all / clear all in the dialog covers every checkbox, including variable injection; saving stores the whole setting set on the current assistant, which new conversations inherit while other assistants stay unchanged. Variable values remain encrypted per workspace and may need re-entry in a different workspace. OS sandboxing is the default, including older conversations without an explicit mode. Networking defaults to off; enabling it permits general Internet/LAN access, not a domain allowlist. Host execution is a separate explicit opt-in, never an automatic fallback.

Unbound conversations do not show workspace approval/execution settings or inherit a draft folder grant. Unbinding cancels execution and pending approvals. Agent settings automatically exercise the selected runtime configuration using isolated temporary fixtures: folder access, Python, Python from Shell, file writeback, outside-file isolation, and (when enabled) example.com DNS/TCP. Checks never use business files, credentials or business APIs; passing does not validate authentication, optional packages or the full workspace snapshot size. Shell PATH prioritizes the same discovered Python as the Python tool. macOS network-enabled profiles permit only the additional DNS service/socket access required by the system resolver; network-disabled profiles do not include it.

Approval modes are conversation-scoped and take effect on the next request. Ask for approval prompts for writes, scripts and HTTP extensions; reads run directly. Approve for me automatically allows workspace tools, restricted JavaScript and configured sandbox Python/Shell, including background jobs and already-enabled networking/variables; host execution, HTTP extensions and local MCP processes still prompt. Full authorization runs all enabled tools without per-operation prompts. These modes never expand workspace, network, variable or execution permissions. Batch replacements always require a preview and version checks. Automatic approval is based on enforced boundaries, not script-text heuristics or an additional model call, and is recorded in activity logs. Missing/unknown modes ask; existing selections are preserved. A mode change does not answer an already pending approval dialog.

Backends: macOS Seatbelt (deprecated system interface); Linux Bubblewrap plus seccomp on x64/arm64 with user namespaces; Windows a write-restricted token plus ACLs, launched by the `dsh-sandbox-windows-acl` runner shipped with the harness runtime. The Windows backend confines writes to the workspace snapshot and a private scratch directory by OS ACL; reads follow the caller's rights so SDKs and toolchains remain usable, and network traffic is not filtered even when the network switch is on. Setup failures fail closed instead of falling back to the host; no runtime-installation ACLs or loopback exemptions are granted. Availability is verified once per process by launching a real sandboxed child; a backend that is present but cannot launch one blocks execution with an explicit reason rather than failing commands with an indistinct exit code. A check that never returns in time is reported as unverified rather than broken and is not cached, because a slow first launch is not evidence about the host; the next command retries it. macOS cleanup cannot guarantee immediate termination of deliberately detached descendants, though they retain sandbox restrictions. External side effects cannot be rolled back.

Each command runs in a filtered snapshot excluding known credential paths and links, bounded to 128 MiB / 10000 entries. Successful regular-file changes are checked against concurrent edits before writeback. Failure/cancellation before completion discards changes. Writeback is not a multi-file transaction and does not synchronize empty directories or file ownership. POSIX memory/CPU quotas are not supplied. Foreground execution is bounded to 120 seconds and 128 KB output. Approved background execution defaults to 120 seconds and accepts an explicit limit up to 600 seconds, subject to the overall Agent deadline. Background logs retain at most 1 MiB; overflow is reported and drained without killing the job. Jobs are scoped to the active run, with one active job at a time, incremental redacted stdout/stderr, and cancellation on run exit. See `fastctx-integration.md` for completion collection, tail reads, and batch replacement previews.

The model declares variable names/purposes; users enter values locally and choose which may be injected. Values are encrypted by the main process, scoped to a canonical workspace path, and never returned to the renderer, chat or templates. Windows uses Electron safeStorage (DPAPI) and Linux uses the system secret store. The macOS GitHub build is ad-hoc signed, so keychain authorization is invalidated on every upgrade and produces a system prompt; macOS therefore uses AES-256-GCM with a 0600 local key file (`local-secret-key-v1.bin`) and never touches the keychain. That macOS backend lacks keychain process isolation: another process under the same OS account can read the key file, but data remains encrypted and no plaintext fallback is used. Legacy Keychain ciphertext is not read automatically and must be re-entered once. Plaintext/basic_text fallback is refused. Existing .env remains supported; encrypted values take precedence. Encryption protects stored data, not approved code that receives credentials or an attacker controlling the OS account. Literal output redaction cannot prevent encoded or network exfiltration. JavaScript retains its existing runner and does not acquire these Python/Shell OS isolation guarantees.

Validation: `pnpm test:sandbox`, `pnpm test`, `pnpm build`. macOS and the Windows ACL backend have been exercised locally; Linux has a CI job and still needs native execution results before being considered release-ready.

Windows 的 Shell 使用 CMD（`/d` 禁用 AutoRun），多行代码写入私有临时目录的批处理文件执行，避免 inline 参数中的引号被 CMD 破坏。受限令牌由随 Harness 运行时提供的 `dsh-sandbox-windows-acl` runner 派生；它沿用调用者的读取权限，不修改系统 ACL、用户或机器策略，也不添加防火墙豁免。Setup 失败会明确阻断；旧版 Windows PowerShell 在 AppContainer 中的磁盘发现缺陷不适用于该后端。
