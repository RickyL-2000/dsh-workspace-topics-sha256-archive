window.__ModuleLoader__.load({
  id: 'dsh-workspace-topics',
  factory(require) {
    const { createElement: h, useEffect, useId, useRef, useState } = require('react');
    const PACKAGE = 'dsh-workspace-topics';
    const SLOT = 'sidebar.workspaces';
    const NATIVE_MODULE = '@deepseek-ai/dsh-client-ui-workspace';
    const ROUTE = 'api/dsh-workspace-topics';
    const NS = 'workspaceTopics';
    const en = {
      section: 'Workspaces',
      ungrouped: 'Ungrouped',
      workspace: 'Default workspace',
      untitled: 'Untitled',
      newSession: 'New session',
      openSidebar: 'Expand the sidebar',
      search: 'Filter session titles',
      archived: 'Include archived',
      archiveNotice: 'Unarchive this session before opening it.',
      workspaceActions: 'Actions for {name}',
      sessionActions: 'Actions for {name}',
      enable: 'Group by topic',
      disable: 'Turn off topic grouping',
      model: 'Classification model',
      changeModel: 'Change classification model',
      noModels: 'Configure a model in DeepSeek Harness to enable grouping.',
      modelsLoading: 'Loading configured models…',
      modelConsent: 'The selected model receives conversation text from this workspace to determine topics.',
      newTopic: 'New topic',
      label: 'Topic name',
      move: 'Assign to topic',
      keepFlat: 'Keep directly under the workspace',
      undo: 'Undo last regrouping',
      retry: 'Retry topic classification',
      classifying: 'Classifying sessions…',
      classificationFailed: 'Topic classification failed. Retry from the workspace menu.',
      conflict: 'Another plugin owns the workspace list. Disable that replacement to use topic grouping.',
      activeSession: 'Current session',
      apply: 'Apply',
      cancel: 'Cancel',
      saveFailed: 'Topic settings could not be saved. Try again.',
      offline: 'The topic plugin is unavailable. Try again when the host is connected.',
      pin: 'Pinned',
      pending: 'Waiting for your input',
      running: 'Running',
      unread: 'Unread',
      failed: 'Failed',
      noSessions: 'No sessions',
      noMatches: 'No matching session titles',
    };
    const zh = {
      section: '工作区',
      ungrouped: '未分配工作区',
      workspace: '默认工作区',
      untitled: '未命名',
      newSession: '新建会话',
      openSidebar: '展开侧栏',
      search: '筛选会话标题',
      archived: '包括已归档',
      archiveNotice: '恢复归档后才能打开此会话。',
      workspaceActions: '{name}的操作',
      sessionActions: '{name}的操作',
      enable: '按主题分组',
      disable: '关闭主题分组',
      model: '分类模型',
      changeModel: '更换分类模型',
      noModels: '请先在 DeepSeek Harness 中配置模型，再开启分组。',
      modelsLoading: '正在读取已配置的模型…',
      modelConsent: '所选模型将收到本工作区的会话文本，用于判断主题。',
      newTopic: '新建主题',
      label: '主题名称',
      move: '指定主题',
      keepFlat: '直接放在工作区下',
      undo: '撤销上次重排',
      retry: '重试主题分类',
      classifying: '正在归类会话…',
      classificationFailed: '主题归类失败，可从工作区菜单重试。',
      conflict: '其他插件已接管工作区列表。停用该替换插件后即可使用主题分组。',
      activeSession: '当前会话',
      apply: '应用',
      cancel: '取消',
      saveFailed: '主题设置保存失败，请重试。',
      offline: '暂时无法连接主题插件，请在主机连接后重试。',
      pin: '已置顶',
      pending: '等待处理',
      running: '正在运行',
      unread: '未读',
      failed: '失败',
      noSessions: '暂无会话',
      noMatches: '没有匹配的会话标题',
    };
    const css = `
      .dsht-sidebar { color: inherit; display: flex; flex-direction: column; max-block-size: 100cqh; min-block-size: 0; font-size: 13px; }
      .dsht-sidebar * { box-sizing: border-box; }
      .dsht-toolbar { display: flex; align-items: center; gap: 8px; min-block-size: 36px; padding: 4px 8px; }
      .dsht-search { flex: 1; min-inline-size: 0; }
      .dsht-list { overflow: auto; padding: 0 8px; }
      .dsht-list > section { margin-block-end: 4px; }
      .dsht-row { display: flex; align-items: center; gap: 5px; min-block-size: 32px; padding-inline: 4px 8px; border-radius: 7px; }
      .dsht-row:hover { background: var(--dsw-alias-bg-hover, color-mix(in srgb, currentColor 7%, transparent)); }
      .dsht-row[data-selected] { background: var(--dsw-alias-bg-selected, color-mix(in srgb, currentColor 12%, transparent)); }
      .dsht-row[data-archived] { opacity: .58; }
      .dsht-row button, .dsht-rail { color: inherit; font: inherit; }
      .dsht-row-button { appearance: none; min-block-size: 32px; min-inline-size: 0; display: flex; align-items: center; flex: 1; gap: 6px; padding: 0 4px; border: 0; background: transparent; text-align: start; cursor: pointer; }
      .dsht-row-button:focus-visible, .dsht-rail:focus-visible, .dsht-icon:focus-visible { outline: 2px solid currentColor; outline-offset: -2px; border-radius: 5px; }
      .dsht-row-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .dsht-workspace .dsht-row-button { font-weight: 600; }
      .dsht-workspace-body { padding-inline-start: 12px; }
      .dsht-topic-body { padding-inline-start: 14px; }
      .dsht-topic .dsht-row-button { font-weight: 500; }
      .dsht-glyph { flex: 0 0 16px; display: inline-flex; justify-content: center; opacity: .72; }
      .dsht-count { opacity: .68; margin-inline-start: auto; font-size: 11px; }
      .dsht-icon, .dsht-rail { border: 0; padding: 0; min-inline-size: 26px; min-block-size: 26px; background: transparent; cursor: pointer; }
      .dsht-notice { margin: 3px 4px 5px; padding-inline-start: 6px; font-size: 12px; opacity: .8; }
      .dsht-rail { margin: 4px auto; inline-size: 36px; block-size: 36px; }
      .dsht-dialog { max-inline-size: min(90vw, 400px); inline-size: 100%; border-radius: 14px; padding: 18px; border: 1px solid color-mix(in srgb, currentColor 24%, transparent); color: var(--dsw-alias-text-primary, CanvasText); background: var(--dsw-alias-bg-primary, Canvas); font: inherit; }
      .dsht-dialog::backdrop { background: rgb(0 0 0 / .32); }
      .dsht-dialog h2 { font-size: 16px; margin: 0 0 12px; }
      .dsht-dialog p { font-size: 13px; margin: 8px 0; }
      .dsht-dialog label { display: grid; gap: 6px; font-size: 13px; }
      .dsht-input { color: inherit; background: var(--dsw-alias-bg-primary, Canvas); border: 1px solid color-mix(in srgb, currentColor 28%, transparent); border-radius: 6px; padding: 6px; inline-size: 100%; font: inherit; }
      .dsht-dialog-actions { display: flex; justify-content: flex-end; gap: 8px; margin-block-start: 16px; }
      .dsht-dialog-actions button { border-radius: 6px; padding: 5px 10px; font: inherit; cursor: pointer; }
      @media (pointer: coarse) { .dsht-search, .dsht-dialog input, .dsht-dialog select { font-size: 16px; } }
    `;

    const identity = value => value;
    const isOrdinary = session => session && session.origin !== 'subagent' && session.origin !== 'side';
    const own = (record, key) => record && Object.hasOwn(record, key) ? record[key] : undefined;
    const stateFor = (state, workspaceId) => state.workspaces.find(workspace => workspace.workspaceId === workspaceId);
    function createStore(initial) {
      let snapshot = initial;
      const listeners = new Set();
      return {
        getSnapshot: () => snapshot,
        subscribe(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        set(value) {
          if (value === snapshot) return;
          snapshot = value;
          for (const listener of [...listeners]) listener();
        },
      };
    }

    function currentRowId(list) {
      let current = Object.values(list.byId).find(row => row?.retainedBy?.mainView > 0);
      const seen = new Set();
      while (current && !isOrdinary(current) && current.parentId && !seen.has(current.id)) {
        seen.add(current.id);
        current = list.byId[current.parentId];
      }
      return isOrdinary(current) ? current.id : undefined;
    }

    function workspaceRows(list, members, current, pinned, archived, includeArchived, query) {
      return [...new Set(members)].flatMap(id => {
        const row = list.byId[id];
        if (!isOrdinary(row) || (row.blank && (id !== current || query))) return [];
        if (!includeArchived && archived.has(id)) return [];
        if (query && !String(row.title ?? '').toLocaleLowerCase().includes(query)) return [];
        return [row];
      }).sort((a, b) => (
        Number(b.blank) - Number(a.blank)
        || Number(pinned.has(b.id) && !archived.has(b.id)) - Number(pinned.has(a.id) && !archived.has(a.id))
        || (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
        || a.id.localeCompare(b.id)
      ));
    }

    function splitRows(rows, workspace, searching) {
      if (!workspace?.enabled || searching) return { direct: rows, groups: [] };
      const direct = [];
      const groups = new Map(workspace.groups.map(group => [group.id, { ...group, rows: [] }]));
      for (const row of rows) {
        const group = row.blank ? undefined : groups.get(own(workspace.assignments, row.id));
        if (group) group.rows.push(row);
        else direct.push(row);
      }
      return { direct, groups: [...groups.values()] };
    }

    function glyph(kind) {
      const paths = {
        folder: 'M2.5 4.5h4l1.2 1.3h5.8v6.1h-11z',
        open: 'M2.5 11.8V4.6h4l1.2 1.4h5.7v2M2.5 11.8l2-3.8h10l-1.7 3.8z',
        chat: 'M3 3.5h10v7.2H7l-3 2.1v-2.1H3z',
        pin: 'M5 3h6m-1 0v3l1.5 2H4.5L6 6V3m2 5v5',
        list: 'M4 4h9M4 8h9M4 12h9',
      };
      return h('span', { className: 'dsht-glyph', 'aria-hidden': true },
        h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.15, strokeLinecap: 'round', strokeLinejoin: 'round' },
          h('path', { d: paths[kind] })));
    }

    function SessionRow({ row, current, archived, pinned, status, actions, getTriggerProps, renderFactorySlot, t }) {
      const title = row.blank ? t('newSession') : row.title?.trim() || t('untitled');
      const target = row.blank ? undefined : { kind: 'session', value: { sessionId: row.id, displayTitle: row.title?.trim() ?? '' } };
      const opener = useId();
      const selected = row.id === current;
      const statusLabel = status?.pendingInteraction ? t('pending') :
        (status?.running ?? row.running) ? t('running') :
        status?.completionUnread ? t(status.completionFailed ? 'failed' : 'unread') : undefined;
      return h('div', {
        className: 'dsht-row dsht-session',
        'data-session-id': row.id,
        'data-selected': selected ? '' : undefined,
        'data-archived': archived ? '' : undefined,
        ...getTriggerProps(target, undefined, opener),
      },
      h('button', {
        className: 'dsht-row-button',
        type: 'button',
        title,
        'aria-current': selected ? 'true' : undefined,
        'aria-description': archived ? t('archiveNotice') : statusLabel,
        onClick: () => actions.openSession(row.id, archived),
      }, glyph('chat'), h('span', { className: 'dsht-row-title' }, title)),
      statusLabel ? h('span', { title: statusLabel, 'aria-hidden': true }, '●') : null,
      pinned && !archived ? h('span', { title: t('pin') }, glyph('pin')) : null,
      target ? renderFactorySlot('contextMenu.button', {
        target, label: t('sessionActions', { name: title }), size: 'row', opener,
      }) : null);
    }

    function TopicFolder({ group, current, renderRow, t }) {
      const containsCurrent = group.rows.some(row => row.id === current);
      const [closedFor, setClosedFor] = useState(undefined);
      const [collapsed, setCollapsed] = useState(false);
      const expanded = !collapsed || (containsCurrent && closedFor !== current);
      const bodyId = useId();
      return h('div', { className: 'dsht-topic', 'data-topic-id': group.id },
        h('div', { className: 'dsht-row', 'data-selected': containsCurrent && !expanded ? '' : undefined },
          h('button', {
            type: 'button',
            className: 'dsht-row-button',
            'aria-expanded': expanded,
            'aria-controls': bodyId,
            'aria-description': containsCurrent && !expanded ? t('activeSession') : undefined,
            title: group.label,
            onClick: () => {
              setCollapsed(expanded);
              setClosedFor(expanded && containsCurrent ? current : undefined);
            },
          }, glyph(expanded ? 'open' : 'folder'), h('span', { className: 'dsht-row-title' }, group.label),
          h('span', { className: 'dsht-count' }, group.rows.length))),
        h('div', { id: bodyId, className: 'dsht-topic-body', hidden: !expanded }, expanded ? group.rows.map(renderRow) : null));
    }

    function WorkspaceSection({
      workspace, state, rows, current, actions, renderRow, getTriggerProps, renderFactorySlot,
      canCreate, searching, t,
    }) {
      const id = workspace.workspaceId;
      const title = workspace.title || t(id ? 'workspace' : 'ungrouped');
      const opener = useId();
      const bodyId = useId();
      const containsCurrent = rows.some(row => row.id === current);
      const [closedFor, setClosedFor] = useState(undefined);
      const [collapsed, setCollapsed] = useState(null);
      const defaultOpen = Boolean(state?.enabled || !id);
      const open = (collapsed === null ? defaultOpen : !collapsed) || searching || (containsCurrent && closedFor !== current);
      const parts = splitRows(rows, state, searching);
      const target = id ? { kind: 'workspace', value: { workspaceId: id, path: workspace.path, displayTitle: title } } : undefined;
      return h('section', { 'data-workspace-id': id ?? '' },
        h('div', {
          className: 'dsht-row dsht-workspace',
          'data-selected': containsCurrent && !open ? '' : undefined,
          ...getTriggerProps(target, undefined, opener),
        },
        h('button', { type: 'button', className: 'dsht-row-button', title: workspace.path || title, 'aria-expanded': open,
          'aria-controls': bodyId, onClick: () => {
            setCollapsed(open);
            setClosedFor(open && containsCurrent ? current : undefined);
          } },
          glyph(open ? 'open' : 'folder'), h('span', { className: 'dsht-row-title' }, title)),
        id && canCreate ? h('button', { type: 'button', className: 'dsht-icon', title: t('newSession'),
          'aria-label': t('newSession'), onClick: () => actions.startSession(id) }, '+') : null,
        target ? renderFactorySlot('contextMenu.button', {
          target, label: t('workspaceActions', { name: title }), size: 'row', opener,
        }) : null),
        h('div', { id: bodyId, className: 'dsht-workspace-body', hidden: !open },
          open ? h('div', null,
            state?.running ? h('p', { className: 'dsht-notice', role: 'status' }, t('classifying')) : null,
            state?.error ? h('p', { className: 'dsht-notice', role: 'status' }, t('classificationFailed')) : null,
            rows.length === 0 && parts.groups.length === 0 ? h('p', { className: 'dsht-notice' }, t('noSessions')) : null,
            parts.direct.filter(row => row.blank).map(renderRow),
            parts.groups.map(group => h(TopicFolder, { key: group.id, group, current, renderRow, t })),
            parts.direct.filter(row => !row.blank).map(renderRow)) : null));
    }

    function RealWorkspaceSection({ useWorkspaceAccess, ...props }) {
      const canCreate = useWorkspaceAccess(props.workspace.workspaceId, 'session/create');
      return h(WorkspaceSection, { ...props, canCreate });
    }

    function TopicSidebar({
      wide, expandSidebar, useSectionScroller, useSessions, useWorkspaces, useSessionStatus, usePanelInfo,
      useWorkspaceAccess, useContextMenu, renderFactorySlot, useTopicsState, actions, t,
    }) {
      const list = useSessions(identity);
      const workspaces = useWorkspaces(identity);
      const statuses = useSessionStatus(identity);
      const panelActive = usePanelInfo(info => info.activePanelId != null);
      const topics = useTopicsState(identity);
      const { getTriggerProps } = useContextMenu();
      const { bindScrollerRef } = useSectionScroller();
      const [filter, setFilter] = useState('');
      const [includeArchived, setIncludeArchived] = useState(false);
      const current = currentRowId(list);
      const query = filter.trim().toLocaleLowerCase();
      if (!wide) {
        return h('button', { type: 'button', className: 'dsht-rail', 'aria-label': t('openSidebar'), onClick: expandSidebar }, glyph('list'));
      }
      const pinned = new Set(workspaces.pinnedSessionIds);
      const archived = new Set(workspaces.archivedSessionIds);
      const accounted = new Set(workspaces.items.flatMap(workspace => workspace.sessionIds));
      const stray = list.ids.filter(id => !accounted.has(id));
      const rowsFor = members => workspaceRows(list, members, current, pinned, archived, includeArchived, query);
      const renderRow = row => h(SessionRow, { key: row.id, row, current: panelActive ? undefined : current,
        archived: archived.has(row.id), pinned: pinned.has(row.id), status: statuses.get(row.id),
        actions, getTriggerProps, renderFactorySlot, t });
      const sections = workspaces.items.map(workspace => ({
        workspace, rows: rowsFor(workspace.sessionIds), state: stateFor(topics, workspace.workspaceId),
      })).filter(section => !query || section.rows.length > 0);
      const strayRows = rowsFor(stray);
      if (strayRows.length) sections.push({ workspace: {}, rows: strayRows });
      return h('div', { className: 'dsht-sidebar', 'data-workspace-topics': true },
        h('div', { className: 'dsht-toolbar' },
          h('input', { type: 'search', className: 'dsht-input dsht-search', value: filter,
            'aria-label': t('search'), placeholder: t('search'), onChange: event => setFilter(event.target.value) }),
          h('label', null, h('input', { type: 'checkbox', checked: includeArchived,
            onChange: event => setIncludeArchived(event.target.checked) }), t('archived'))),
        h('div', { className: 'dsht-list', ref: bindScrollerRef, 'aria-label': t('section') },
          sections.length === 0 ? h('p', { className: 'dsht-notice' }, t(query ? 'noMatches' : 'noSessions')) : null,
          sections.map(section => h(section.workspace.workspaceId ? RealWorkspaceSection : WorkspaceSection, {
            key: section.workspace.workspaceId ?? '', ...section,
            current: panelActive ? undefined : current, actions, renderRow, getTriggerProps,
            renderFactorySlot, useWorkspaceAccess, searching: query !== '', t }))));
    }

    function SettingsDialog({ useTopicsState, useDialogState, actions, t }) {
      const request = useDialogState(identity);
      const topics = useTopicsState(identity);
      return request === null ? null : h(SettingsForm, { key: request.serial, request, topics, actions, t });
    }

    function SettingsForm({ request, topics, actions, t }) {
      const formId = useId();
      const ref = useRef(null);
      const state = stateFor(topics, request.workspaceId);
      const creating = request.kind === 'group';
      const assigning = request.kind === 'assign';
      const [value, setValue] = useState(() => {
        if (creating) return '';
        if (assigning) return own(state?.assignments, request.sessionId) || '';
        return state?.modelId || '';
      });
      const [pending, setPending] = useState(false);
      const [error, setError] = useState(false);
      const groups = state?.groups ?? [];
      const validValue = creating ? value.trim().length > 0 :
        assigning ? state?.enabled && (value === '' || groups.some(group => group.id === value)) :
          topics.models.some(model => model.id === value);
      useEffect(() => {
        const dialog = ref.current;
        if (dialog && !dialog.open) dialog.showModal();
      }, []);
      const submit = async event => {
        event.preventDefault();
        if (!validValue || pending) return;
        setPending(true);
        setError(false);
        try {
          if (creating) {
            const { workspaceId, sessionId } = request;
            await actions.mutate('createGroup', { workspaceId, label: value.trim(), sessionId });
          } else if (assigning) {
            const { workspaceId, sessionId } = request;
            await actions.mutate('assign', { workspaceId, sessionId, groupId: value || null });
          } else {
            await actions.enable(request.workspaceId, value);
          }
          actions.closeDialog(request.serial);
        } catch {
          setError(true);
          setPending(false);
        }
      };
      return h('dialog', { ref, className: 'dsht-dialog', 'aria-labelledby': formId, onCancel: event => {
        event.preventDefault();
        if (!pending) actions.closeDialog(request.serial);
      } },
      h('form', { onSubmit: submit },
        h('h2', { id: formId }, t(creating ? 'newTopic' : assigning ? 'move' : state?.enabled ? 'changeModel' : 'enable')),
        creating ? h('label', null, t('label'), h('input', { className: 'dsht-input', autoFocus: true,
          required: true, maxLength: 48, value, onChange: event => setValue(event.target.value) })) :
          assigning ? h('label', null, t('label'), h('select', { className: 'dsht-input', value,
            onChange: event => setValue(event.target.value) },
          h('option', { value: '' }, t('keepFlat')),
          groups.map(group => h('option', { key: group.id, value: group.id }, group.label)))) :
          h('div', null,
            h('p', null, t('modelConsent')),
            h('label', null, t('model'), h('select', { className: 'dsht-input', required: true, value,
              onChange: event => setValue(event.target.value) },
              h('option', { value: '' }, '—'),
              topics.models.map(model => h('option', { key: model.id, value: model.id }, model.label)))),
            topics.models.length ? null : h('p', { role: 'status' }, t(
              topics.unavailable ? 'offline' : topics.modelsLoaded ? 'noModels' : 'modelsLoading',
            ))),
        error ? h('p', { role: 'alert' }, t('saveFailed')) : null,
        h('div', { className: 'dsht-dialog-actions' },
          h('button', { type: 'button', disabled: pending, onClick: () => actions.closeDialog(request.serial) }, t('cancel')),
          h('button', { type: 'submit', disabled: pending || !validValue }, t('apply')))));
    }

    async function request(operation, body, signal) {
      // The pinned Connection client resolves relative routes against the
      // selected transport's base. Desktop can supply its own HTTP carrier.
      const transport = globalThis.__DSH_TRANSPORT__;
      const send = transport?.fetch
        ? (path, options) => transport.fetch(path, options)
        : (path, options) => globalThis.fetch(path, options);
      const response = await send(ROUTE, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: operation, ...body }),
        signal,
      });
      if (!response.ok) throw new Error('Topic request failed');
      const result = await response.json();
      if (!result.ok) throw new Error(result.error || 'Topic request failed');
      return result.value;
    }

    function mount(ctx) {
      const { slots, contextMenus, uiWorkspace, workspaces, sessions, locale, connection } = ctx;
      const sidebar = createStore({ workspaces: [], models: [], ready: false, conflict: false });
      const dialogs = createStore(null);
      const controller = new AbortController();
      const t = key => locale.bind(NS)(key);
      let disposed = false;
      let requestVersion = 0;
      let runningWrites = 0;
      let dialogSerial = 0;
      const received = (value, includeModels = false) => {
        if (!value || !Array.isArray(value.workspaces) || !Array.isArray(value.models)) {
          throw new Error('Unexpected topic state');
        }
        sidebar.set({
          ...value,
          ready: true,
          modelsLoaded: includeModels || sidebar.getSnapshot().modelsLoaded,
          conflict: sidebar.getSnapshot().conflict,
        });
      };
      const read = async includeModels => {
        if (disposed || runningWrites > 0) return;
        const version = ++requestVersion;
        const state = await request('getState', { includeModels }, controller.signal);
        if (!disposed && version === requestVersion) received(state, includeModels);
      };
      ctx.effect(() => {
        const style = document.createElement('style');
        style.textContent = css;
        style.dataset.plugin = PACKAGE;
        document.head.append(style);
        return () => style.remove();
      }, 'workspace-topics: styles');
      ctx.effect(() => locale.register(NS, { en, zh }), 'workspace-topics: translations');
      const refresh = includeModels => read(includeModels).catch(() => {
        if (disposed) return;
        const snapshot = sidebar.getSnapshot();
        if (!snapshot.unavailable && (!snapshot.ready || includeModels)) {
          sidebar.set({ ...snapshot, unavailable: true });
        }
      });
      function showDialog(kind, workspaceId, sessionId) {
        dialogs.set({ kind, workspaceId, sessionId, serial: ++dialogSerial });
        if (kind === 'model') void refresh(true);
      }
      const actions = {
        openSession(sessionId, archived) {
          if (archived) {
            contextMenus.notify(t('archiveNotice'), false);
            return;
          }
          uiWorkspace.openSession(sessionId);
        },
        startSession: workspaceId => uiWorkspace.startSession(workspaceId),
        closeDialog(serial) {
          if (dialogs.getSnapshot()?.serial === serial) dialogs.set(null);
        },
        enable(workspaceId, modelId) {
          if (sidebar.getSnapshot().conflict) return Promise.reject(new Error('Workspace sidebar is occupied'));
          return actions.mutate('setEnabled', { workspaceId, enabled: true, modelId });
        },
        async mutate(operation, body) {
          if (runningWrites > 0) throw new Error('Topic settings write in progress');
          runningWrites++;
          ++requestVersion;
          const snapshot = sidebar.getSnapshot();
          if (operation === 'setEnabled' && body.enabled === false) {
            sidebar.set({ ...snapshot, workspaces: snapshot.workspaces.map(workspace =>
              workspace.workspaceId === body.workspaceId ? { ...workspace, enabled: false } : workspace) });
          }
          try {
            const value = await request(operation, body, controller.signal);
            if (!disposed) received(value);
          } catch (error) {
            if (!disposed) sidebar.set({ ...snapshot, conflict: sidebar.getSnapshot().conflict });
            throw error;
          } finally {
            runningWrites--;
          }
        },
      };
      const ink = () => ({ hooks: { topicsState: sidebar, dialogState: dialogs }, actions });
      const failure = () => t('saveFailed');
      ctx.effect(() => contextMenus.register({
        id: 'workspace-topics.settings',
        target: 'workspace',
        order: 160,
        observe: () => [sidebar],
        resolve({ workspaceId }) {
          const snapshot = sidebar.getSnapshot();
          const state = stateFor(snapshot, workspaceId);
          if (!snapshot.ready) {
            return [{ id: 'connection', label: t(snapshot.unavailable ? 'offline' : 'modelsLoading'), disabled: true }];
          }
          if (!state?.enabled) {
            const enable = async () => {
              if (state?.modelId) {
                try {
                  await actions.enable(workspaceId, state.modelId);
                  return;
                } catch {
                  if (disposed) return;
                }
              }
              showDialog('model', workspaceId);
            };
            return snapshot.conflict
              ? [{ id: 'occupied', label: t('conflict'), disabled: true }]
              : [{ id: 'enable', label: t('enable'), failureLabel: failure(), run: enable }];
          }
          const workspaceActions = [{
            id: 'disable', label: t('disable'), failureLabel: failure(),
            run: () => actions.mutate('setEnabled', { workspaceId, enabled: false }),
          }];
          if (snapshot.conflict) {
            workspaceActions.unshift({ id: 'occupied', label: t('conflict'), disabled: true });
            return workspaceActions;
          }
          workspaceActions.push(
            { id: 'model', label: t('changeModel'), run: () => showDialog('model', workspaceId) },
            { id: 'new-topic', label: t('newTopic'), run: () => showDialog('group', workspaceId) },
          );
          if (state.canUndo) workspaceActions.push({
            id: 'undo', label: t('undo'), failureLabel: failure(), run: () => actions.mutate('undo', { workspaceId }),
          });
          if (state.error) workspaceActions.push({
            id: 'retry', label: t('retry'), failureLabel: failure(), run: () => actions.mutate('retry', { workspaceId }),
          });
          return workspaceActions;
        },
      }), 'workspace-topics: workspace menu');

      ctx.effect(() => contextMenus.register({
        id: 'workspace-topics.assignment',
        target: 'session',
        order: 470,
        observe: () => [sidebar, workspaces.list],
        resolve({ sessionId }) {
          const row = sessions.list.getSnapshot().byId[sessionId];
          if (!isOrdinary(row) || row.blank) return [];
          const { items } = workspaces.list.getSnapshot();
          const workspace = items.find(item => item.sessionIds.includes(sessionId));
          const snapshot = sidebar.getSnapshot();
          const state = workspace && stateFor(snapshot, workspace.workspaceId);
          if (!state?.enabled || snapshot.conflict) return [];
          const workspaceId = workspace.workspaceId;
          return [{
            id: 'assign', label: t('move'), run: () => showDialog('assign', workspaceId, sessionId),
          }, {
            id: 'new-topic', label: t('newTopic'), run: () => showDialog('group', workspaceId, sessionId),
          }];
        },
      }), 'workspace-topics: session menu');
      ctx.slots.inject('shell.overlay', () => slots.register(
        { name: 'shell.overlay', id: 'workspace-topics.settings', locale: NS, inject: ink },
        SettingsDialog,
      ));

      ctx.effect(() => slots.inject(SLOT, () => {
        let disposeSidebar;
        let changing = false;
        const unseat = () => {
          const dispose = disposeSidebar;
          disposeSidebar = undefined;
          dispose?.();
        };
        const updateSlot = () => {
          if (changing) return;
          changing = true;
          try {
            const others = slots.entries(SLOT).filter(entry => entry.component !== TopicSidebar);
            const competing = others.length !== 1 || (
              others[0].module !== NATIVE_MODULE
              && !(others[0].module === undefined && others[0].locale === 'workspace'
                && Object.hasOwn(others[0].children ?? {}, 'sidebar.workspaces.directoryFlow'))
            );
            let current = sidebar.getSnapshot();
            if (current.conflict !== competing) {
              sidebar.set({ ...current, conflict: competing });
              current = sidebar.getSnapshot();
            }
            const liveWorkspaceIds = new Set(workspaces.list.getSnapshot().items.map(item => item.workspaceId));
            const shouldGroup = !competing && current.workspaces.some(
              workspace => workspace.enabled && liveWorkspaceIds.has(workspace.workspaceId),
            );
            if (!shouldGroup) unseat();
            else if (!disposeSidebar) {
              try {
                disposeSidebar = slots.register({ name: SLOT, priority: -30, locale: NS, inject: ink }, TopicSidebar);
              } catch {
                sidebar.set({ ...sidebar.getSnapshot(), conflict: true });
              }
            }
          } finally {
            changing = false;
          }
        };
        const cleanups = [sidebar.subscribe(updateSlot), slots.subscribe(SLOT, updateSlot), workspaces.list.subscribe(updateSlot)];
        updateSlot();
        return () => {
          for (const clean of cleanups) clean();
          unseat();
        };
      }), 'workspace-topics: grouping slot');

      ctx.effect(() => {
        const timer = setInterval(() => {
          if (!document.hidden) void refresh(dialogs.getSnapshot()?.kind === 'model');
        }, 3000);
        const onVisible = () => {
          if (!document.hidden) void refresh(dialogs.getSnapshot()?.kind === 'model');
        };
        const offGeneration = connection.generation.subscribe(onVisible);
        document.addEventListener('visibilitychange', onVisible);
        void refresh(false);
        return () => {
          disposed = true;
          controller.abort();
          offGeneration();
          clearInterval(timer);
          document.removeEventListener('visibilitychange', onVisible);
        };
      }, 'workspace-topics: host state');
    }

    const inject = ['slots'];
    function apply(root) {
      root.inject(['contextMenus', 'locale', 'uiWorkspace', 'workspaces', 'sessions', 'layout', 'uiSession.sessionStatus', 'connection'], mount);
    }
    return { inject, apply };
  },
});
