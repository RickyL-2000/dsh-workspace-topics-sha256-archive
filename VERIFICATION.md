# 工作区主题分组验收记录

2026-12-02。环境为 macOS arm64、Node.js 26.13.1、官方 DeepSeek Harness npm 包 `0.2.3-alpha.3`、本机 Microsoft Edge。两次 Host 验收均使用独立的 `DSH_HOME`，浏览器使用单独的无头测试配置。本地 OpenAI 兼容模型替身按合成文本返回预定分类，分别建立了两个合成工作区。运行过程中未读取日常 DSH 会话或使用真实模型账号。

## 原生 DSH 验收

| 场景 | 实际结果 |
| --- | --- |
| 本地目录安装与压缩包安装 | 两种方式均通过官方 `dsh plugin --profile web add`，安装后启动官方 Web Host。浏览器加载了 Client 模块。未鉴权请求返回 HTTP 401，鉴权后读取到配置好的合成模型。 |
| 工作区菜单和侧栏切换 | 从原生菜单开启，选中同一条会话。主题只有一层，可折叠。另一个工作区保持平铺。关闭最后一个开关后，原生列表和选中态均恢复。再次开启复用了原主题 ID 与归属。 |
| 首次分类 | 六条合成会话得到两个主题。Energy systems 有三条，含一条原生分叉。Travel planning 有两条。独立的兰花会话留在工作区根层。另一个工作区的会话未进入本组。 |
| 成功轮次与迟挂接 | 新会话通过原生提示请求完成一轮后自动加入已有主题。另一条会话先完成一轮，再由隔离测试夹具调用原生 `Workspace.attachSession`，自动加入已有主题。挂接后无需新一轮对话。 |
| 临界点与撤销 | 初次分类后，第 10 条新达标会话触发重排。将 Solar 会话手动移至 Travel 后，重排及一次撤销都保留这项归属。触发重排的最后一条会话恢复到重排前的根层。 |

本地合成测试还覆盖了两个侧栏插件争用同一槽位、schedule 和 webhook 来源、子 Agent 和 side conversation 排除、重复通知去重、模型输出校验、关闭时丢弃正在进行的模型响应，以及本地持久化。侧栏契约测试另用目标版本的官方 SlotCore 模块通过。schedule 和 webhook 分别在 Host 适配器测试中覆盖，真实 Web 验收使用原生普通轮次。

桌面壳单独启动、与其它社区插件的双插件 GUI 共装，以及真实模型的主题质量还需实测。

## 复验

在仓库里运行纯合成测试。

```sh
npm test
```

真实环境复验只使用一个新的临时目录，不复用日常 DSH_HOME。使用已安装的官方 `0.2.3-alpha.3` CLI。以下命令从仓库根目录运行。

```sh
fixture_root="$(mktemp -d)"
cp -R verification "$fixture_root/fixture"
export DSH_HOME="$fixture_root/dsh-home"
export DSH_TELEMETRY_DISABLED=1
mkdir -p "$DSH_HOME"

dsh --profile web --dump-default-config >/dev/null
dsh plugin --profile web add "$PWD" --ignore-scripts --store-dir "$fixture_root/pnpm-store"
node "$fixture_root/fixture/model.mjs"
```

在另一个终端设置同样的 `DSH_HOME` 和 `DSH_TELEMETRY_DISABLED`，用上面生成的 `fixture_root` 启动 Web Host。模型替身使用环回端口 17874，Web Host 使用 17875。以下包含只供测试的迟挂接夹具。

```sh
dsh --profile web \
  --patch "$fixture_root/fixture/model.patch.yml" \
  --patch "$fixture_root/fixture/member.patch.yml" \
  --host 127.0.0.1 --port 17875 --no-open
```

将启动时打印的完整登录 URL 放入夹具目录的 `launch-url` 文件，权限设为 0600。该 URL 是隔离实例的登录凭据。随后运行以下命令。浏览器测试最后会留下该合成工作区为开启状态，供 Host 分类测试接着运行。

```sh
node "$fixture_root/fixture/seed.mjs" "$fixture_root/fixture/launch-url" initial
node "$fixture_root/fixture/sidebar-browser.mjs" --fixture "$fixture_root/fixture" --keep-enabled
node "$fixture_root/fixture/seed.mjs" "$fixture_root/fixture/launch-url" verify-initial
node "$fixture_root/fixture/seed.mjs" "$fixture_root/fixture/launch-url" incremental
node "$fixture_root/fixture/seed.mjs" "$fixture_root/fixture/launch-url" cadence
node "$fixture_root/fixture/seed.mjs" "$fixture_root/fixture/launch-url" late-attach
```

DOM 验收默认使用 macOS 上的 Microsoft Edge。也可以设置 `EDGE_BINARY` 指向其它 Chromium 可执行文件。请在复验完成后停止临时 Web Host 和模型替身。
