# 知言 · G-LLM Client

[简体中文](./README.md) | [繁體中文](./README.zh-TW.md) | [English](./README.en-US.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | [Español](./README.es-ES.md) | [Português (Brasil)](./README.pt-BR.md) | [Deutsch](./README.de-DE.md) | [Français](./README.fr-FR.md) | [Русский](./README.ru-RU.md) | [العربية](./README.ar.md) | [हिन्दी](./README.hi-IN.md) | [Bahasa Indonesia](./README.id-ID.md)

Current code version: [V2.0.47](docs/releases/v2.0.47.md)

> A self-developed, cross-platform desktop AI workspace: bring your own models and API keys, and handle conversations, file understanding, knowledge references, screenshot questions, and workspace tasks in one local-first client.

[Download](https://llm.gprophet.com/download) · [Microsoft Store](https://apps.microsoft.com/detail/9MVD547V4ZN9) · [Mac App Store](https://apps.apple.com/app/id6830715482) · [GitHub Releases](https://github.com/filwu8/G-LLM-Client/releases)

## Why choose it

- **Consistent on all three desktop platforms, fully self-developed**: one experience across Windows / macOS / Linux, with the Windows tray and floating quick chat; macOS builds are Developer ID signed and notarized by Apple, and the app is not a re-skinned upstream client.
- **Your models, your data**: bring your own API key. Supports the G-LLM gateway, OpenAI-compatible providers, and native Anthropic / Gemini protocols; conversations, assistants, knowledge bases, and memory are stored locally first — chats, API keys, files, screenshots, and knowledge-base content are never collected.
- **Assistant-first, more than chat**: create or pick assistants per scenario, and the orchestrator assistant "Weiwo" can split complex tasks across multiple specialist assistants working in parallel.
- **A hands-on workspace agent**: reads and edits files, runs scripts, and drives a controlled browser inside authorized directories; Windows ships an OS-level write-isolation sandbox, every action is approved individually, and remembered permission rules are inspectable and revocable.

## Who it's for / who it's not for

- **For**: individuals and teams who want to bring their own models, care about local data and privacy, and want one desktop experience across all three platforms; and enterprises that need white-labeling, OEM, or self-hosted deployment (see [commercial licensing](./COMMERCIAL_LICENSE.md)).
- **Not for**: users who expect zero configuration and a hosted chat service from a single vendor — this project requires you to provide your own model provider and API key.

## License and versions

Since V1.1.0 the project is licensed under [BUSL-1.1](./LICENSE): free for personal use and internal business use; white-labeling, OEM, resale, distribution by competitors, and providing hosted or managed services to third parties require a [commercial license](./COMMERCIAL_LICENSE.md). Each version's conversion date is defined by the `LICENSE` shipped with that version. The current public Microsoft Store version is V2.0.46 (V2.0.47 is in certification); see the [Store listing](https://apps.microsoft.com/detail/9MVD547V4ZN9).

## Interface Preview

The workspace agent can read and modify files inside a user-authorized directory while showing its actions in the conversation. Eligible paid G-LLM users can also enable the exclusive gold theme.

![Business-plan assistant and workspace agent in the gold theme](./docs/images/gllm-gold-workspace.png)

Local file tools can generate, modify, and compress files in a conversation. Light and dark themes are available to every user.

| Dark theme | Light theme |
| --- | --- |
| ![PDF compression task in the dark theme](./docs/images/gllm-dark-file-tools.png) | ![PDF compression task in the light theme](./docs/images/gllm-light-file-tools.png) |

## V2.0.47 Workspace Script Search Fix

- Fixed a main-process freeze where a workspace script searching an authorized linked folder looped forever at the drive root until the whole window stopped responding; searches now use the linked folder as their own scope and reject paths outside it.
- Approval grant keys are canonicalized through real paths so short file names and path aliases no longer drop saved "always allow" rules; dependency security updates included.

## V2.0.46 Signed and Notarized macOS Releases

- GitHub Releases again publish x64 / arm64 macOS DMG and ZIP packages signed with `Developer ID Application: GPROPHET LIMITED (AYSK9XHCD8)` and notarized by Apple, so double-clicking the downloaded app no longer shows an "unidentified developer" warning. Mac App Store remains a separate channel.
- Releases fail closed when Apple credentials are missing or when the unpacked `.app` fails Developer ID identity, stapled ticket or Gatekeeper `spctl --assess` `accepted` verification; unsigned packages are never published as a fallback.
- In-app update messaging distinguishes notarized GitHub builds (version check and manual download) from Mac App Store builds (Store-managed updates).

## V2.0.45 Scalable Assistant Delegation, Scoped Approvals and Grant Revocation

- The built-in orchestrator "Weiwo" breaks complex tasks into independent, persisted child conversations owned by each target assistant. Results, failures and approval sources stay on their own branch, visible in the sidebar with direct navigation; parallel dispatch lets one sibling fail without cancelling the others.
- Very large assistant rosters are handled in three layers: a searchable, grouped delegate selector with no authorization cap; a compact orchestrator prompt plus a read-only paginated directory tool that never leaks system prompts or credentials; and configurable per-run call budget, parallel batch limit and delegation depth, with cycle detection preserved.
- Delegated approvals carry their own conversation and source labeling. "Always allow" defaults to the child assistant only, with an explicit option for the whole folder, while manually configured deny rules always take precedence.
- Settings → Personalization now lists every remembered allow rule grouped by workspace with its scope, supporting single-rule revocation or a two-step clear-all. Revoking takes effect immediately without editing configuration files or deleting an assistant.

## V2.0.44 Reliable Message Delivery, Graded Editing and Mac App Store

- Messages inserted while the assistant is replying are no longer lost: queued messages are delivered one at a time and merged with the authoritative transcript persisted by the main process, so history is never overwritten by stale snapshots or delivered twice.
- When several user messages are sent in a row, only the latest one can be edited and resent, protecting turns that already had side effects. Queued, unsent messages can be freely edited, removed, reordered or copied back to the draft.
- macOS is signed and updated exclusively through the Mac App Store. In-app update checks and the About dialog open the Store directly instead of unsigned downloads, and GitHub Releases no longer publish macOS assets, so double-clicking to launch no longer triggers a Gatekeeper warning.
- Research uses the built-in web search instead of navigating the controlled browser to Google Search, avoiding reCAPTCHA image challenges; sign-in, captchas and payments remain manual.

## V2.0.43 Smoother Browser Collaboration and Self-Recovery

- Slow-loading pages are polled on the client (up to 6 checks, 800ms apart) until content and controls are actually ready, without spending extra model turns. When an external portal is temporarily unavailable, Zhiyan retries a different route automatically instead of stopping for manual intervention.
- Snapshots filter out hidden dialogs and invisible subtrees in reverse index order, so a hidden sign-in layer is no longer mistaken for the active page. Custom buttons and hidden file-upload inputs are recognised reliably, and the takeover card retracts briefly before a click so it never covers the target button.
- The takeover status stays a compact single row that expands on demand, without covering page buttons or duplicating the workspace status banner. Models without vision capability consistently use control references instead of coordinate clicks.
- Continues the "never end on an unfinished task" principle: when information is genuinely missing or confirmation is required, Zhiyan pauses with a structured question and resumes the same run after your reply. Dependency security auditing is tightened as well.

## V2.0.42 Browser Takeover and First-Run Experience

- Fixed an overlay `connecting` resync recursion, and Chrome crash-restore flags are now cleared before launching the dedicated or user-managed browser so the "Restore pages?" bubble no longer appears.
- The composer's takeover indicator is now one compact row ("Zhiyan is taking over pages" / "知言正在接管页面") showing the active page, status and page count, with the full list on demand. Chinese and English copy are aligned, and the duplicate "working in workspace" banner beside the activity log is removed.
- Non-vision models are told explicitly to use snapshot control refs rather than screenshot coordinates, reducing wasted turns; browser chords, hover, double-click and Windows pointer actions were strengthened.
- First run offers both sign-in and "Continue without signing in". Connecting an official G-LLM account unlocks the gold theme, and the post-login offer is gated on actual entitlement.

## V2.0.41 Web Search and Status Improvements

- In automatic web-search mode, the configured model now decides whether external evidence is needed. Entity-fact questions such as "what is company X" are no longer skipped just for lacking trigger words like "latest" or "official site", and paid models can take part in the decision. Failed or non-JSON decisions fall back conservatively instead of forcing a search.
- Plain-text decisions (需要/不需要, true/false, yes/no) are now recognised instead of being treated as parse errors. Web research reads candidate page content and the answer cites the sources actually used.
- All "still working" labels now share one soft shimmer component. Message action buttons no longer flicker between opacity levels when the pointer only crosses the message text; they brighten only when hovered directly.

## V2.0.39 Quieter Local Experience

- macOS secrets now use a local AES-256-GCM key file instead of the login keychain. Ad-hoc-signed builds no longer prompt for keychain access after an upgrade, and values sealed by the retired backend are reported unavailable instead of triggering a dialog.
- The top workspace panel shows only authorized folders, capability badges and the Open working folder button. It no longer enumerates thousands of child files; full browsing stays in the OS file manager.
- Agent settings select-all now drives every checkbox, including execution, network, Harness and variable injection. Saving stores the whole set as the current assistant's defaults, which new conversations inherit while other assistants stay unchanged.

## V2.0.38 Codex-Grade Windows Sandbox Base

- The Windows workspace sandbox moves from a bare AppContainer token to a write-restricted token plus ACLs. The built-in Agent and the delegated engine now share the same OS-enforced write boundary; writes outside the workspace are refused by the OS.
- Sandbox setup failures block the command with a readable reason instead of silently falling back to host execution. Diagnostics and UI copy now state the real boundary: this backend enforces writes, inherits the caller's read access, and does not claim network isolation.
- CI runtime preparation, timeout cleanup and cross-platform regression assertions were added so a backend that cannot start on some Windows builds is no longer reported as a failing user command.

## V2.0.37 Workspace Grants, Unattended Runs and Model Autonomy

- Folder grants are now bound to an assistant or conversation: multiple authorised directories, drag-and-drop folder import from File Explorer, and per-folder unlink from the workspace panel. Full access is quiet by default instead of raising repeated dialogs.
- Space settings no longer bind external directories by hand; data lives in one managed directory, shown in the UI with a button to open it. Deleting a space requires typing its name to confirm.
- Controlled `git clone` is available: only https/ssh URLs and empty targets inside the workspace are accepted; inline credentials, local paths and non-empty targets are rejected. Host mode keeps the local PATH so git and similar tools work.
- Unattended phase 1: redacted resume snapshots, automatic continuation after a restart, system notifications at key points, and a run-history panel in settings.
- Model autonomy: provider failures and stalled steps now inject a "change route" instruction and continue on their own (at most twice per blocker) instead of opening a dialog. When the question budget is exhausted the instruction is fed back to the model instead of ending the run. Stall, failure, self-check and per-turn tool-call limits were relaxed accordingly.

## V2.0.36 Retry Routing and Task Progress

- A failed plain chat is no longer retried as a workspace task. The engine is chosen from what the failed message actually did, not from whether the conversation happens to have a workspace bound. A chat timeout followed by six resends used to be rejected every time with "conversation or workspace has changed" before any run started.
- Regeneration drops the half-written assistant draft left by a stream timeout. Replaying it polluted the context and made the workspace freshness guard treat the retry as stale.
- A genuine workspace retry restores an unfinished goal to running so that goalId and its checkpoint survive instead of silently starting over. Answer receipts are no longer treated as new user requests, which could rewrite the plan, checkpoint key and artifact contract.
- A leftover workspaceArtifactRoot from the old mis-routing no longer counts on its own, so already-broken conversations can return to a normal chat retry.

## V2.0.35 Continuous Development Loop, Cross-platform Browser and Context Fidelity

- Changed source now must pass a project self-check: after editing source the agent runs type checks and the relevant tests, and only a passing run counts as done; when a toolchain is missing (no npm installed) it says so plainly instead of retrying with different commands.
- The task plan is maintained by the model and persisted across turns: the agent organises work as a 2–8 step plan that restores after a resume, runs consecutive read-only calls in the same turn concurrently, and can finish with a plain answer once every checklist item is ticked.
- "Retry this step" actually retries: it used to be a dead end; it now clears the failure counters and tries a different approach, and a script error names the exact step that is wrong instead of a vague "unsupported environment".
- Question-and-answer loop: the question card says why it is asking and what it needs with options on one line; your answer is persisted into the chat and the same task continues afterwards; git sync is now a single call.
- History compaction is more faithful: truncation no longer splits surrogate pairs such as emoji; the history summary keeps user instructions faithful (the limit rises from 900 to 4000 characters) and counts tool-activity length, so compaction no longer fires late and silently overshoots the budget.
- Cross-platform browser control: browser_window upgrades from Windows-only to cross-platform CDP control that reads pages, fills forms, clicks, scrolls, switches tabs and uploads a workspace file (such as a video to publish) onto a page; it uses a dedicated persistent browser profile whose sign-in survives across tasks.

## V2.0.34 MCP Servers, Native Protocols and Asking When Blocked

- MCP servers now reach the workspace agent: local Stdio, Streamable HTTP and SSE servers configured in the tool centre are called for real, the tool list is fetched before every run, and a failed fetch falls back to the last cached list with a stated reason, so the model sees "cannot connect" instead of inventing tools. A local Stdio process runs outside the workspace sandbox, so every call is confirmed individually and "Always allow" is not offered; timeouts and JSON-RPC errors are not retried, to avoid repeating side effects.
- Native Anthropic Messages and Google Gemini protocols call Claude and Gemini endpoints directly, and internal calls such as search planning, project memory and goal judging use the same protocol. The knowledge base retrieves with keywords and vectors together, and automatic retrieval can be switched off in settings.
- A run no longer ends with "task incomplete": when information is missing, progress stalls, a tool keeps failing, acceptance fails, a background job hangs or the turn ceiling is reached, the agent pauses and asks, then continues the same run from the answer — at most three questions, never the same one twice. A model request that finally fails because of quota or an outage becomes a question too, since switching models or retrying is the user's decision.
- Retry feedback collapses into one line, "retrying the model (attempt N) · host · seconds", with a light sweep; clicking it reveals the target service, total attempts, latest reason and when the wait started. The plain-chat countdown names the host too.
- Fixed very long content breaking the chat panel: long JSON could stretch it past 5000 pixels and push the model picker and send button out of the window. Long code now scrolls inside its block, the toolbar stays on one row, and paid and free models are distinguished by colour.
- Deleting a project now removes its conversations, notes, memories, tools, skills, assistants and assistant ordering instead of leaving records on disk forever.
- Fixed the packaged About panel showing the launch moment as the build code: the code is injected at bundle time, and when no trustworthy value exists the label shows the version alone.
- Dependencies and release tooling: two moderate advisories are fixed, the third-party notice file regains 632 production dependencies it had been missing, and the build no longer depends on `pnpm licenses list`, which cannot work in a clean environment.

## V2.0.33 File Deletion, Always Allow and Stricter Approval

- The workspace agent can delete a single file by moving it to the system recycle bin, so it can be restored; directories, symbolic links, out-of-scope paths and protected locations such as .env, .git and .ssh are refused.
- The approval dialog gains an "Always allow" answer that saves a durable rule, so similar operations in the same folder stop asking. Script execution, Git writes and desktop control never offer it, and a hand-written deny outranks any saved grant.
- Fixes repeated prompting after a refusal: denying one command used to make every later command in the same task ask again, including a read-only ls. Refusals are now keyed by the specific command.
- Approval is driven by two independent dimensions: the sandbox confinement an operation actually has, and how it is approved. Full access does not mean no sandbox, and an unconfined operation always needs an explicit approval.
- Tasks delegated to the Harness engine are treated as code execution and now require approval.
- The agent can no longer read or rewrite the client own approval configuration files.

## V2.0.32 Agent Permission Modes and Task Reliability

- The workspace toolbar adds an agent permission mode switch with three icon states: ask for each action, read-only with writes allowed inside authorized folders, and full access. A conversation started in full access keeps that mode instead of dropping back to per-action approval.
- Full access still stops at the folders the user authorized: writes are limited to those folders, everything outside is read-only, and host scripts or out-of-scope writes are still confirmed each time.
- The unfinished-task notice gains a Cancel action that discards saved progress while keeping files already changed.
- Fixes several causes of interrupted tasks: the repository root argument was rejected as out of scope, Git index-lock contention failed repeatedly, transient progress-save errors aborted a task, and a request not to modify any file was misread as a write action.
- Lowers the first-click latency of the workspace toolbar.
- Updates dependencies to i18next 27, react-i18next 18, React 19.3, mermaid 12 and lucide-react 1.73; @napi-rs/canvas is unified on 1.1.1 so installers no longer carry a duplicate native binary.

## V2.0.31 Workspace Task Continuation and Recovery

- The workspace agent checks verified results against the user's goal to decide when a task is complete. Long tasks compact their context automatically and can retry temporary service failures. Reloaded conversations reattach to active work, and tasks can resume from saved progress after the app restarts.
- The workspace name, permissions, and actions share one row when space allows and wrap on narrower screens.

## V2.0.30 Windows Browser Takeover and App Control (Available in Private Flight)

- Enable browser takeover and Windows app control separately in Computer & Browser → Agent Settings. The assistant can operate a selected existing browser or desktop window, with confirmation before each action. Models with image input can use a window screenshot to locate controls.
- This version includes the `2.0.29` personal account setup and allowance features. Windows x64 package `2.0.30.0` is available in the Microsoft Store private flight. See the [Windows release record](docs/releases/v2.0.30.md).

## V2.0.29 Automatic Setup After Registration / Sign-In (Available in Windows Private Flight)

- First use offers “Register / sign in to get started” for the official provider. Browser authorization saves the user's own credential, activates the official service and selects an available chat model. Waiting, cancellation and retries are supported; other providers retain manual configuration.
- Only the main process queries the fixed official account endpoint. Allowance is displayed in server-defined billing units rather than model tokens. Zero allowance and revoked tokens have clear messages; query failures are retryable and do not erase credentials or block chat.
- Provider credentials use OS-backed encryption without plaintext fallback. Legacy records migrate when the OS credential store is available; device migration or a locked credential store may require unlocking or reconnection.
- Allowance is issued only under server registration rules. Signing in, reinstalling and repeated callbacks do not issue extra allowance. No recharge or purchase entry is added.
- If authorization exchange or allowance lookup is rate limited, the client displays the retry time and pauses the affected requests until then. The Windows candidate package version is `2.0.29.0`. See [Windows release status](docs/releases/v2.0.29.md) for installed-app validation and submission status.

## V2.0.27 Projects, Files, and Authorization (Public)

- Bind projects directly to folders; create a workspace in the data directory when no folder is selected. Drop or upload files into the workspace while retaining originals, and browse and process them in the conversation file panel.
- Check all running tasks before migrating data, verify copied files, and update workspace, attachment, and artifact paths. Fix migration failures caused by Chromium singleton links on macOS.
- Give the assistant the actual host OS. Computer and browser actions require separate grants and approval for every operation. Supported settings and skill changes can be previewed and approved through conversation.
- Move extensions and skills into Settings. Fix overlapping workspace controls and missing task modules after development builds.
- Use the application icon in the AI browser, and provide a conversation control to bring its existing window forward. Each conversation currently has one page without tabs; MCP servers and HTTP extensions both run; plugin execution is still unavailable.
- Windows, macOS, and Linux automated checks passed. Microsoft Store version `2.0.27.0` is publicly available, and installation and protocol activation were verified on Windows. See [release notes and validation](docs/releases/v2.0.27.md).

## V2.0.26 Store Update Link Fix (Public)

- Open the product page directly in the native Windows Microsoft Store app. Private products otherwise show “Product not found” at the public website link.
- Keep the “知言 · G-LLM Client” display name and existing identity and storage compatibility.
- Version 2.0.26 passed Store certification and Microsoft-signed installation acceptance, and was published for free on 2026-10-21. That older package does not include the 2.0.27 improvements.

## V2.0.25 Application Rename (Private Testing)

- Change the display name to “知言 · G-LLM Client” across app windows, default-space branding, loading text, About, shortcuts, and the MSIX manifest. Sidebar branding wraps to fit while custom space names are preserved.
- Preserve application and Store IDs, executable names, the gllm protocol, and storage paths for existing installations and user data.
- Correct Store update instructions and button labels to identify Microsoft Store as the update manager.
- Versions 2.0.24 and 2.0.25 passed private Store certification and installation; their subsequent fixes were publicly released in 2.0.26.

## V2.0.24 Security Fixes (Private Testing)

- Add Microsoft Store MSIX packaging and Store-managed updates. Private certification and Microsoft-signed installation have passed; full acceptance is ongoing. See [MSIX instructions](docs/msix-store.md).

- Update Mermaid, DOMPurify, fast-uri, and KaTeX, and replace Mammoth's CLI parser dependency to remove the vulnerable sprintf-js dependency chain.
- Full production, development, and packaging dependency audit reports zero vulnerabilities. Update archive, CSS, build, and browser-data dependencies and remove the legacy got cache and sprintf-js download chains.
- Regression checks cover math rendering security, Word conversion, and download integrity, cache reuse, and tamper rejection. CI and release workflows reject dependency advisories at every severity.
- Build tools require Node.js 22.12.0 or newer; CI uses Node.js 24. Proxy configuration uses HTTP_PROXY, HTTPS_PROXY, and NO_PROXY instead of GLOBAL_AGENT_*.
- These fixes were publicly released in Microsoft Store 2.0.26; the latest GitHub stable release remains 2.0.23.


## V2.0.23 Install Assistant Skills Through Conversation

Upload a Markdown document in the main window or Quick Chat and send “Install the uploaded Skill for the current assistant”. You can also send “Install Skill https://…/SKILL.md” or “Bind the existing skill named …”. The client imports the rules, enables the skill, and binds it to the current assistant in the current space. Subsequent chats and workspace tasks use these rules. A model API key and a workspace folder authorization are not required.

Skills retain the existing space and assistant configuration structure. Installation does not create an assistant by default, and folders are not a requirement for binding skills to conversations. Importing the same name and rules reuses the existing record. The skill, assistant binding, and successful conversation receipt are saved together. Results synchronize between the main window and Quick Chat. Questions about installation do not trigger an installation.

Supported sources are a single `.md` / `.markdown` file (including `SKILL.md`), a Markdown code block in the message, an HTTPS document link (including GitHub file pages), or an existing skill in this space. Documents are limited to 1 MB and rules to 50,000 characters. Whole directories, ZIP archives, scripts, dependencies, and resources are not installed with the rules; referenced resources are called out in the receipt. An explicitly named assistant must already exist in the current space. Create new assistants through the assistant center.

Users choose a skill combination by switching assistants. Enabled rules bound to the selected assistant participate together in subsequent replies. Conversation installation allows up to 20 enabled skills and reports when this limit is reached. Remove unwanted bindings in assistant settings.

Use the [meeting notes example](./docs/examples/conversation-skill/SKILL.md) to try the installation flow.

URI and network transitive dependencies are updated to patched versions required by the release workflow's high-severity dependency audit.

## V2.0.22 Better Mermaid Preview and Copying

- Mermaid diagrams adapt to the conversation area, with a more compact action bar and clear copy-success feedback.
- Improves copying Mermaid source, PNG, and SVG. Large PNGs are captured in viewport-sized tiles and stitched with a full-size check to prevent clipping or distortion.

## V2.0.21 More Reliable Workspace Agent Runs

- Workspace Agent now assembles streamed Chat Completions tool calls by index, waits for complete arguments before execution, and continues with the original call IDs, tool definitions, and conversation context.
- Connection/header wait, first stream byte, stream-idle, and whole-run timeouts are distinguished. SSE heartbeats refresh transport activity without appearing as model text, so an active but quiet stream is not mistaken for a hang.
- Local tool failures are returned to the model for recovery. Interrupted generation requests are not blindly replayed, side-effecting tools are deduplicated, and goals that do not meet delivery checks are not marked successful.
- Windows workspace execution improves Python/AppContainer probing, helper startup, and UTF-8 error reporting. Unreadable source material is reported explicitly instead of being treated as inspected.
- Workspace document reading now supports standard `.xlsx` spreadsheets. Scanned PDFs still require OCR, and unreadable content is reported as such.
- Updates patched transitive XML/YAML dependencies flagged by the production security audit.
- Mermaid previews now have a compact toolbar attached below the diagram to copy the source, PNG image, or SVG image.
- Also fixes Quick Chat navigation timing and the model list's constrained layout.

## V2.0.20 Local Agents, Sandboxing, and Context Efficiency

- Authorized workspaces can enable Python/Shell with OS sandboxing by default. Ask for approval, Approve for me, and Full authorization share one policy; conversations without a folder grant do not show workspace approvals.
- Root `AGENTS.md` is loaded automatically. Models declare variable names while users enter values locally for encrypted storage; descriptions appear on hover. Values can be reused within one workspace, with injection permissions controlled per conversation.
- Agent settings exercise Python, Shell, temporary file writeback, folder isolation, and enabled DNS/TCP networking. macOS Shell Python selection and sandbox DNS permissions are corrected.
- FastCtx-inspired file-range batches, focused search, shared output budgets, and recoverable logs reduce unnecessary context. Known models use reference tokenization and unknown models use byte budgets; provider usage remains the billing reference.
- Background jobs and incremental logs stay within the active run. Batch text edits require previews and version checks.
- Python/Shell remains opt-in after upgrading; sandbox networking defaults to off. Linux needs Bubblewrap and user namespaces, while Windows needs an AppContainer-readable Python installation. Sandbox failures never fall back to host execution. See [Agent setup and compatibility](./docs/agent-execution.md).

Windows Shell uses system CMD batch syntax; macOS/Linux use sh. Python runs directly.

## V2.0.19 More Reliable Image Workflows and On-Device Insights

- Image orchestration now distinguishes explicit creation requests from feedback, questions, and criticism about an image, reducing accidental generation.
- Follow-up image requests carry forward the latest original requirements and reference images. Providers that expose only `/images/generations` now report their reference-editing limitation clearly.
- Save Image As suggestions include a local millisecond timestamp to prevent accidental overwrites, while sent images use a compact preview that still opens at full size.
- Explicit requests for a brief or one-sentence answer no longer receive a forced three-part structure, and the model-wait shimmer moves at a calmer pace.
- On-device usage insights now count successfully generated images from regular chats and workspace tools, including compatible historical local records.

## V2.0.18 Image Tools and Clearer Model Selection

- `gpt-6-astra`, GPT 5.4/5.5, and GPT 5.6 Sol/Terra/Luna chat models can invoke the hosted `image_generation` tool through the Responses API, while dedicated image models continue to use the direct Image API.
- Regular chat and workspace assistants recognize explicit image-generation requests and automatically choose an available Image API or Responses image-tool route.
- Model badges now distinguish direct image generation from the image-generation tool, with improved detection for GPT vision, reasoning effort, and upstream capability metadata.
- The model picker now uses two clear steps: choose a model, then choose its reasoning effort. Selected, hovered, and unsupported states are visually distinct, and the current effort remains visible in the bottom-right selector.
- While a model is responding, its selector shows an activity animation and remains disabled. Responsive layouts are shared across the main window and Quick Chat at narrow and wide sizes.
- Generated and previewed images can be downloaded with the new Save Image As context action. A model selected before the first message is also persisted instead of reverting to the default model.

## V2.0.17 Smarter Goals and Seamless Conversations

- Starting a goal now carries over the unsent composer request and offers Smart, Full context, Relevant history, and Isolated goal modes. Related work can continue naturally while unrelated goals stay clean.
- Each goal can control web access and source scope independently: search the web, prioritize likely official sources, or restrict research to specified domains. Likely-official results are clearly marked as unverified, and user-provided domains are never presented as certified official sites.
- Workspace runs receive the real current date and time in the user's configured timezone, reducing stale report years, incorrect freshness judgments, and outdated delivery metadata.
- On Windows, minimizing the main window and clicking the mascot or tray icon restores the same window. Closing the main window or hiding Quick Chat preserves the intended entry behavior, while drafts and active conversations survive window changes.
- The GitHub project is now available in 13 languages so more users can quickly understand the product's value, core capabilities, and download options.
- The production URI parser dependency is upgraded to clear high-severity security findings from the release gate.

## V2.0.16 Autonomous Goals and Workspace Delivery

- Autonomous Goal mode captures a final objective, acceptance criteria, authorized folder, access policy, turn limit, and run-time limit, then lets the assistant plan, use tools, modify files, and verify the result.
- Goal state and execution plans persist locally with the conversation. Work can be inspected and resumed after a limit is reached, the app restarts, or the user pauses it.
- Codex-inspired controls clearly separate pause, resume, and cancel. Cancel stops the active run and removes the goal while preserving chat history, generated files, and workspace authorization.
- The main window and Quick Chat now share a compact active-goal card, green step indicators, continuous activity feedback, live generated-file links, and a shortcut to open the workspace folder.
- The regular stop control correctly pauses an active goal, preventing stopped execution from remaining labeled as running.
- Model management adds search by model name or identifier for faster navigation through large catalogs.

## V2.0.15 On-Device Insights and Cross-Platform Settings UI

- A dedicated Data Insights tab after Personalization brings together usage from this device and imported local data without uploading chat content.
- It summarizes total tokens, peak daily tokens, longest chat duration, current streak, and longest streak, plus a 12-week token activity heatmap.
- Rankings for models, assistants, and tools, together with completed tool-call totals, make real usage patterns easier to understand.
- The Data Storage tab no longer duplicates the overview, keeping data location, import/export, and usage insights clearly separated.
- The Windows settings drawer now flows behind the native title bar and uses unified segmented navigation; macOS drawers receive safe spacing for the inset title bar.

## V2.0.14 Assistant Workflows, Skills, and Model Capabilities

- Assistants can plan around a user goal, update execution progress, use workspace and extension tools, and delegate bounded work to explicitly authorized assistants.
- The Extension Tool Center can create or upload Markdown Skills. Skills retain versions, evaluation cases, and rollback history, with clearer ownership and status metadata.
- Improved delegated-assistant, extension-tool, and personalization layouts. Deleting an assistant automatically removes stale delegation references.
- Completed responses show total working time, while model and research waits provide continuous animated feedback.
- Models ending in `:free` receive a Free badge only on the official G-LLM endpoint; other official models receive a Paid badge, without applying that assumption to third-party APIs.
- A capable chat model can turn an image request into a complete prompt and hand it to a real image-generation model from the same provider. Vision input is never mistaken for image generation.

## V2.0.13 Self-Hosted Models, Workspace Agent, and Update Reliability

- Local and LAN OpenAI-compatible services can connect without an API key or send a custom or placeholder Bearer token; strict compatible servers receive exactly one leading `system` message.
- The workspace agent now recognizes development, build, packaging, and deployment requests. When a reasoning model exhausts its output budget without an answer or tool call, the client switches to direct tool execution and retries automatically.
- When no maximum-output limit is enabled, workspace requests no longer force `max_tokens: 4096`; self-hosted services can use the output budget appropriate for their model.
- After research finishes, the main window and Quick Chat show an animated, elapsed-time status while the model composes its answer, so a slow response no longer looks frozen.
- Windows automatic updates now download the full installer and retry transient network failures without showing 100% prematurely. JSZip is bundled into the main process to prevent packaged workspace tasks from failing to load it from ASAR.

## V2.0.12 Cross-Platform Icons and Quick Chat Search Progress

- The Windows tray icon now uses the same complete monochrome logo as the macOS menu bar and automatically selects a black or white version based on the actual system taskbar appearance.
- Native 16–64 pixel Windows icon frames improve edge quality at different DPI scales, while a slightly larger visual footprint keeps the logo from appearing undersized beside other tray icons.
- macOS now uses a dedicated Dock icon with a safe-area inset, correcting the oversized appearance on older MacBooks while retaining a balanced size on newer devices.
- Quick Chat now shows search planning, query progress, results, and sources just like the main window, without a duplicate thinking placeholder while research is active.

## V2.0.11 Quick Chat Stability and Conversation Handoff

- Fixed Quick Chat's waiting status being squeezed into a one-character-wide vertical column by a legacy animation selector, and stabilized unfinished bold, strikethrough, and inline-code markers during streaming.
- Quick Chat now uses the same Markdown content layout as the main window, reducing early line jumps and reflow in the narrow conversation view.
- Windows Quick Chat now provides an always-available vertical scrollbar with reserved space and visible contrast in dark and gold themes.
- Opening the main window from Quick Chat first saves the current content and hands off the exact space, assistant, and conversation IDs so the same context remains selected.

## V2.0.10 Model Stability, Document Delivery, and Diagnostics

- Workspace model requests now retry temporary network and upstream failures and correctly handle responses that contain only reasoning, omit a final answer, or never perform the required file operation.
- Busy, timeout, and upstream-routing failures now use clear guidance to switch models and retry instead of exposing opaque gateway JSON.
- Added native PDF generation and artifact-contract verification for the requested Word/PDF format, filename, single final file, and editable Word-table requirements.
- Regular chat and workspace tasks now keep a local structured run history; Settings can export a credential-redacted diagnostic report covering retries, tools, verification, tokens, and terminal states.
- Fixed unrendered Markdown emphasis when Chinese or English text touches a closing bold delimiter, without confusing multiple bold spans in the same paragraph.

## V2.0.9 Stability, Documents, and Cross-Platform Experience

- Fixed workspace authorization disappearing after a model change, repeated blank conversations, stop indicators that kept spinning, overflowing edit fields, and requests that appeared not to send.
- Added native interactive region capture and permission diagnostics on macOS; sent images now render larger and open in a full-size preview.
- Word generation now converts Markdown tables into real editable DOCX tables, validates document structure, honors the requested output format, and keeps one final deliverable.
- Web search now offers global Auto / On / Off modes, defaults to Off, and remembers the user's choice; search planning also gains timeout fallbacks and recovery when sources are insufficient.
- Long conversations and workspace tool results compact older context and show the saved percentage, reducing token usage while preserving the latest instruction and verifiable results.
- Improved the gold theme, model picker, message editor, screenshot preview, and web-search menu for alignment, contrast, and narrow-window layouts.

## V2.0.8 Edit and Resend

- Sent user messages in the main chat and Quick Chat can now be edited in place and resent, with `Command/Ctrl + Enter` to submit and `Escape` to cancel.
- Resending preserves the earlier context and replaces the old reply branch after the edited message; affected project memories are also cleared so stale answers do not contaminate the new branch.
- The original images, files, quotes, and knowledge references are preserved, and conversations with authorized folders continue to use the workspace agent.
- The new request keeps the conversation's current provider, model, reasoning effort, and web-search setting.

## V2.0.7 Performance and Long-Reasoning Stability

- Screenshots, attachments, file tasks, the workspace agent, and window renderers now load on demand, while conversation saves use incremental synchronization to reduce startup and switching overhead.
- Historical Markdown avoids unrelated reparsing, streaming fragments render in batches, and the floating assistant is created only when needed with a capped frame rate.
- The workspace agent now supports single-newline SSE, Nemotron `reasoning_content`, fragmented tool calls, and `[DONE]` responses whose connections close late.
- Streaming uses response-header and per-chunk idle timeouts, so long reasoning that keeps sending content or heartbeats is no longer limited by a fixed 120-second total timeout.

## V2.0.6 Windows Automatic Updates and Reasoning-Model Compatibility

- V2.0.6 continues the existing certificate-free distribution model, so Windows and macOS may show unknown-publisher or security warnings.
- V2.0.6 is the automatic-update bridge release and must still be installed manually once. Later Windows releases are checked and downloaded in the background, then installed on restart or app exit.
- Electron requires a signed macOS app for automatic installation, so macOS continues to check versions and direct users to a manual download until a Developer ID certificate is available.
- OpenAI-compatible streams that place reasoning output in `reasoning_content` are now supported, fixing the indefinite waiting state with `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning`.
- Fixed the model label becoming inconsistent after stopping a response and switching models.

## V2.0.5 Model Availability and Background Conversations

- The official G-LLM model catalog now refreshes automatically, so removed models and models without an available route are no longer shown or requested.
- When a request reports that its model has no available channel, the client refreshes the catalog immediately, switches to a currently available model, retries once, and explains the fallback.
- You can switch to another conversation while a response continues in the background. Assistant and conversation lists show responding, completed, and failed states.
- Drafts, attachments, references, web-search settings, and workspace activity are isolated per conversation so switching does not overwrite in-progress work.

## V2.0.4 Web Research and Conversation UI Fixes

- Web retrieval now searches Google, Bing, and DuckDuckGo concurrently, with Google News added for time-sensitive questions. Google automatically falls back when a firewall, CAPTCHA, JavaScript gate, or consent page blocks access.
- Added query planning, source deduplication, freshness and applicability evaluation, conflict preservation, and an evidence audit to reduce repetitive, stale, context-poor, or user-mismatched results.
- Search progress, query tags, and source cards now appear incrementally, while the model's final answer is streamed again.
- Fixed incorrect main-chat colors in the gold theme, overflowing LLM citation cards, and abnormal safety labels being displayed as assistant answers.

## V2.0.3 Sidebar Organization and Update Readiness

- Windows and macOS remain manual-download releases. The automatic-update implementation is ready but will not download or execute packages until platform signing and macOS notarization are configured.
- Assistants and conversations can be pinned; unpinned items follow recent activity, and conversation rows now expose timestamps and quick actions.
- Releases now use three-platform packaging, SHA-256 manifests, and GitHub provenance verification; platform signing and macOS notarization will be enabled after certificates are configured.
- Improved drawer positioning below the Windows native title bar so top controls remain interactive.

## V2.0.2 Installer License Metadata Fix

- Aligned installer agreements, bundled license files, and version metadata so the installer no longer displays a stale version number.

## V2.0.1 Browser Launch and Gold Theme

- G-LLM Web can securely start or wake G-LLM Client from Chat and automatically select the gold theme.
- Deep links carry only a short-lived, single-use handoff code and never expose the API key; cold and running-state activation both focus the main window.
- New users can use the gold theme during the initial observation period; official-channel usage ratio is evaluated only after the observation threshold.
- Improved protocol registration, single-instance handling, and uninstalled-client fallback coordination across macOS, Windows, and Linux.

## V2.0.0 Independent Identity and Browser Authorization

- That release unified the client, installers, default workspace, and built-in assistants under **G-LLM Client**. V2.0.25 changes the display name to **知言 · G-LLM Client** while preserving internal identifiers.
- Signed-in G-LLM Web users can launch the client from Chat and configure their API key through a single-use authorization code that expires after 90 seconds.
- Windows, macOS, and Linux support cold and running-state `gllm://` activation while preserving a single app instance and focusing the main window.
- Fixed AI-content overflow in narrow windows and the model picker appearing behind the sidebar.

## V1.2.4 Floating Assistant and Settings Experience

- The floating assistant visibility preference is now persisted and synchronized across the main window, Quick Chat, the tray, and the floating assistant.
- Improved floating-assistant behavior when minimizing, closing, and reopening the main window on Windows, preventing inconsistent visibility after state changes.
- Increased the floating hint area with wrapping for longer messages, while assistant-setting actions now adapt to narrow windows and longer translations.

## Features

- Cross-platform desktop client built with Electron, React, and TypeScript, with Windows, macOS, and Linux packaging.
- Assistant workflow with built-in assistants for general chat, documents, contracts, code, business analysis, and learning, plus creation, editing, drag reordering, pinning, hiding, restoring, and deletion.
- Chinese and English UI with system-language detection or manual selection across the main window, Quick Chat, and native menus.
- Multi-provider and multi-model setup with the default G-LLM gateway plus OpenAI-compatible, Anthropic Messages, Google Gemini generateContent and local provider templates.
- Model management with connection tests, protocol-aware `/models` fetching (OpenAI-compatible, Anthropic and Gemini authentication and response formats), capability detection, and default model selection.
- Unified model selection across chat, global defaults, assistant settings, and quick chat, with capability labels and natural name sorting.
- Streaming chat, starter prompts, Markdown rendering, conversation history, local persistence, and editing and resending sent messages. Long conversations preserve the latest instruction while compacting older context, and the main window and Quick Chat show total/input/output tokens plus the request's context-saving percentage.
- Intelligent conversation search across spaces using topics, people, tasks, or conclusions, with direct navigation back to the original conversation.
- Local-first features including a local knowledge base that splits notes into chunks and retrieves them per question with hybrid keyword and vector search (falling back to keywords when the provider has no embedding model), plus assistant memory, persistent project memory, local data storage, and data import/export.
- Attachments and visual inputs including files, images, pasted clipboard content, system screenshots, and image copy to the system clipboard.
- Local file tasks that compress images or PDFs to a requested byte limit with approval, PDF rasterization warnings, non-destructive output, and per-file verification.
- Conversation workspaces that grant a single conversation controlled access to inspect, search, create, and modify files. Large text is read in ranges, while completed older tool payloads become verifiable summaries and the newest read result remains verbatim.
- Project file workspaces: bind an existing folder when creating a workspace, using its folder name by default, or automatically create a folder named for the workspace. New chats share its files; older chats retain their existing folders. Running file tasks check folder ownership to prevent concurrent writes. The main file panel supports dropping or adding files, browsing folders and referencing originals. External files are copied into `incoming/` without overwriting same-name files; files already inside the workspace are referenced directly. Supported documents can be read from the full originals and processed into deliverables without copying their text manually; scanned documents still require OCR.
- Manage extensions and skills under Settings → Extensions & skills. Chat can change common app settings and create, update and bind instruction skills. Every change requires an explicit approval preview, updates the UI after saving and retains skill revisions for rollback. These tools cannot change credentials or execution permissions. HTTP function tools and MCP servers (local stdio, Streamable HTTP, SSE) can run, and an MCP server started as a local process needs approval on every call; plugin runtimes are not connected yet.
- Automatic chat workspaces: regular chat does not require selecting a project folder; files persist per chat under `agent-workspaces/`. Data-folder changes check running and cleaning-up tasks, copy and verify files, update conversation/attachment/artifact/project/Skill/file-link references and encrypted variable bindings, and switch immediately. External project folders stay in place; original data is retained as a backup.
- Computer & browser: open Agent settings from the button beside the message input, with or without a project folder. On Windows, enable **Connect to open browsers** or **Control Windows apps** separately. The assistant can read pages, click, fill ordinary forms, navigate and switch tabs in a selected Chrome, Edge or 360 browser window. It can also click, type, press keys and scroll in a selected desktop window. Models with image input can locate controls in a window screenshot. Approved window content is sent to the current model provider.
- Host commands and the built-in AI browser have separate switches. Host commands can inspect the environment, install software and run automation scripts. The built-in browser gives each conversation a separate single-page session. Every computer or browser operation requires approval, including in Full authorization mode. Enter passwords and handle OS elevation manually. Scripted automation on macOS may require OS Automation or Accessibility permission, which can be checked in settings.
- Data migration and archives exclude Chromium runtime locks such as `SingletonCookie`, `SingletonLock` and `SingletonSocket`, along with symbolic links, preventing dangling links from breaking macOS migration.
- Agent runtime persistence for both regular chat and workspace tasks, recording model requests, retries, tools, approvals, artifact verification, and terminal states locally. An app restart marks unfinished runs as interrupted instead of leaving a false running state. Upstream retries collapse into one notice that names the host being called, so a wait is never unattributable.
- Asking when blocked: missing information, stalled progress, a repeatedly failing tool, failed acceptance, a hanging background job, the turn ceiling or a finally failed model request pauses the task and asks the user. The answer resumes the same task, at most three questions, never repeated, with files already produced kept.
- Progressive multi-engine retrieval through Google, Bing, DuckDuckGo, and Google News, with query planning, source deduplication, evidence evaluation, and auditing before highly relevant material is organized into the conversation context.
- Automatic system light/dark theming with manual overrides, plus a gold theme unlocked by a valid official G-LLM API key.
- Frosted-glass modal backdrops and progressive entry animations, with reduced-motion preference support.
- Privacy-friendly anonymous telemetry. The client only sends anonymous metadata and does not collect chat content, API keys, file content, screenshot content, knowledge base content, or memory content. Users can disable telemetry in settings.
- Updates. Windows checks GitHub Releases and downloads updates in the background, then installs on restart or app exit. macOS GitHub builds are Developer ID signed and notarized with version checking and manual downloads; Mac App Store builds are updated by the Store; Linux keeps version checking with manual downloads.

## Desktop Resident Behavior

The client includes the following resident desktop behavior:

- A single click on the Windows tray icon, macOS menu-bar icon, or desktop pet opens Quick Chat; the context menu provides Open Main Window and the full set of actions.
- On Windows, closing the main window hides the app to the system tray instead of quitting.
- When the floating assistant is enabled, minimizing or closing the main window keeps the floating G-LLM logo available for quick access.
- The floating logo can be dragged and snaps to the screen edge.
- The floating logo and tray/menu-bar icon share the same right-click menu: open Quick Chat, open the main window, show/hide the floating logo, and quit G-LLM.
- The quick chat window is transparent, frameless, always-on-top, and designed for fast access.
- Quick Chat and the main window share message actions, full timestamps, time zones, and token usage details.
- The screenshot button hides the current app window before entering the Windows screenshot flow.
- Single-instance protection is enabled. Launching the shortcut again brings the existing app to the front instead of starting another process.
- Main-process logs are written to `%APPDATA%/G-LLM/logs/main.log`. Settings can also export a credential-redacted JSON diagnostic report with recent structured run timelines, token usage, retries, and failure categories.

> V2.0.6 is the first Windows automatic-update bridge release and must be installed manually once. Later Windows releases can update inside the client. Windows packages are not commercially code-signed yet; macOS GitHub builds are Developer ID signed and notarized, Mac App Store builds are re-signed by Apple, and Linux remains manual-download.

## Development

```bash
pnpm install
pnpm dev
```

Development uses `.electron-vite/` and production builds use `out/`, so building does not remove modules used by a running development instance. Start development with `pnpm dev`; restart it after changing main-process code.

For browser or G-LLM Web integration, follow the [G-LLM custom URL protocol contract](./docs/browser-deep-link.md). Automatic API-key setup puts only a single-use, 90-second handoff code in the URL—never the plaintext credential.

Build:

```bash
pnpm build
pnpm package:win
pnpm package:mac
pnpm package:linux
```

Build artifacts are written to `dist/`. GitHub Actions creates Windows, macOS, and Linux packages with updater metadata, SHA-256 manifests, and provenance; macOS releases fail closed unless Developer ID signing, a stapled notarization ticket, and Gatekeeper `accepted` are verified. Windows supports in-app updates, while macOS GitHub builds and Linux remain manual-download. See [Automatic updates and releases](./docs/secure-auto-update.md) for the enforced controls.

## API Contract

The client calls an OpenAI-compatible streaming Chat Completions endpoint:

```http
POST {apiBaseUrl}/chat/completions
Authorization: Bearer {apiKey}
Content-Type: application/json
```

Example request body:

```json
{
  "model": "g-llm-chat",
  "messages": [],
  "temperature": 0.7,
  "max_tokens": 4096,
  "stream": true
}
```

The default provider is G-LLM:

```text
https://llm.gprophet.com/v1
```

Users provide their own API key on first use. Additional OpenAI-compatible providers can also be configured from templates.

Model fetching uses:

```http
GET {apiBaseUrl}/models
Authorization: Bearer {apiKey}
```

The client supports standard OpenAI `/models` responses and simple string-array model lists.

## Release QA

Before shipping, use [docs/release-qa-checklist.md](./docs/release-qa-checklist.md) for cross-platform QA, then verify the Environment, Rulesets, immutable Releases, checksums, and provenance controls described in [Automatic updates and releases](./docs/secure-auto-update.md).

## License

G-LLM Client is published by GPROPHET LIMITED. V1.1.0 and later releases use the [Business Source License 1.1](./LICENSE) included with each version, with an Additional Use Grant.

Personal use, research, evaluation, and internal business operations are free. Without a written commercial license from GPROPHET LIMITED, you may not white-label or OEM the client, resell or rent it, release or distribute it as a competing product, or provide it to third parties as a hosted, managed, outsourcing, service-bureau, or application service.

Each BUSL release automatically changes to AGPL-3.0-only on the Change Date specified in its `LICENSE`. V1.0.10 and earlier are unaffected and remain under the license included in each release tag.

See [LICENSE](./LICENSE) and [LICENSE_POLICY.md](./LICENSE_POLICY.md) for the controlling scope, [COMMERCIAL_LICENSE.md](./COMMERCIAL_LICENSE.md) for commercial licensing, and [CONTRIBUTING.md](./CONTRIBUTING.md) before contributing code.

For commercial licensing, OEM cooperation, enterprise deployment, or white-label authorization, contact:

```text
GPROPHET LIMITED
Email: licensing@gprophet.com
Website: https://llm.gprophet.com/
```

The source license does not grant rights to use "G-LLM", "G-LLM Client", related logos, icons, slogans, or brand assets. See [TRADEMARKS.md](./TRADEMARKS.md) for brand rules and [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) for third-party licenses.
