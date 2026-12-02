# DSH 工作区主题分组

在原有 DSH 工作区菜单开启「按主题分组」。分组开启时，工作区下多出一层可折叠的主题文件夹。未确定主题的会话仍直接显示在工作区下。打开任何会话都会沿用原会话 ID 和 DSH 的打开逻辑。

## 安装

目标版本是 **DeepSeek Harness 0.2.3-alpha.3**。插件包以该版本的官方 Web 客户端和 Host 为准。其它 DSH 版本需要重新验证侧栏接口和渲染。

使用目标版本的 CLI 指向插件压缩包或本地源码目录，然后重启对应的 DSH profile。

```sh
dsh --version
dsh plugin --profile web add /absolute/path/dsh-workspace-topics-0.1.0.tgz
```

如果使用源码目录，将最后一个参数替换为该目录的绝对路径。DSH 的 Plugins 设置页也接受压缩包和本地路径。桌面壳的 profile 与 CLI 的 Web profile 分开管理，在桌面使用时从该桌面实例的 Plugins 页面选择本地包。

卸载用同一个 profile。

```sh
dsh plugin --profile web remove dsh-workspace-topics
```

## 使用

1. 展开侧栏，在工作区的操作菜单里选「按主题分组」。首次开启时选一个 DSH 已配置的模型。每个工作区独立开关和选模型。
2. 分类稳定后，点击主题行折叠或展开。会话菜单可以指定主题、新建主题并移入，或固定在工作区根层。工作区菜单也可以单独新建主题。
3. 工作区菜单可更换分类模型、重试失败的分类或撤销最近一次自动重排。更换模型用于之后的分类任务。关闭后重新开启会沿用已保存的分组。
4. 如果安装了其它替换工作区列表的插件，先停用该侧栏替换。冲突时本插件让出槽位。

## 分类规则

- 首次扫描工作区内原生独立显示的普通会话，有内容的会话作为整条记录一起分类。子 Agent 和 side conversation 继续在 DSH 原入口访问。归档会话在恢复归档后重新参与扫描。
- 工作区成员改变和普通会话成功结束的轮次都会调度检查。已有文字后才关联工作区的会话也会进入扫描。人工、独立 Agent、分叉、schedule 和 webhook 一律按会话 ID 去重。
- 初步内容门槛是至少 24 个字母或数字。增量优先使用已存在的主题，低于 0.70 置信度的自动归属留在根层。
- 初次归类后每累计 10 条新达标会话，重新评估当前工作区。手动归属和手动创建的主题受保护。「撤销上次重排」恢复受影响的自动归属并保留后续的手动调整。
- 模型收到选定工作区的用户和助手文字。长记录按整个时间跨度取样，既包含开头也包含后段。请求不附加工具输出、附件文件或推理块。极大工作区超过单请求输入上限时会显示失败并保留现有分类。
- 本地插件状态存放在 `$DSH_HOME/profiles/<profile>/workspace-topics.json`，包含模型选择、虚拟分组、会话 ID 和撤销快照。会话文本只在分类时读取和发送给所选模型。

## 侧栏兼容性

DSH 的 `sidebar.workspaces` 是整个列表的单槽。至少一个工作区启用时，插件用 DSH 的工作区与会话 store、打开会话动作及上下文菜单渲染该区。此时未启用的工作区依旧平铺。关闭最后一个工作区的开关即卸下替换组件，恢复 DSH 原生列表。工作区重排、目录浏览和其它原生列表专有控件以恢复原生后为准。

[官方侧栏槽位](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/packages/client/ui-sidebar/README.md) · [官方安装方式](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.2.3-alpha.3/docs/user/develop/basic/publish.md)

## 开发与验证

从源码目录运行合成测试，Node.js 22 或以上即可。源码已包含可直接加载的 Client 模块。

```sh
npm test
npm pack
```

真实 DSH 验收需使用互相隔离的运行环境。先将 `DSH_HOME` 设为一处空目录，再安装到其中的 `web` profile。用测试用工作区和会话验证菜单、选中态、关停恢复和分组状态。运行记录见 [VERIFICATION.md](VERIFICATION.md)。
