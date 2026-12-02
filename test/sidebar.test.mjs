import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8');
const slot = 'sidebar.workspaces';
const shippedModule = '@deepseek-ai/dsh-client-ui-workspace';
const actualSlotFile = process.env.DSH_SLOT_CORE_FILE;
const ActualSlotCore = actualSlotFile ? (await import(pathToFileURL(actualSlotFile))).SlotCore : undefined;

const turn = () => new Promise(resolve => setImmediate(resolve));
const snapshot = value => {
  const listeners = new Set();
  return {
    getSnapshot: () => value,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(next) {
      value = next;
      for (const listener of listeners) listener();
    },
  };
};
const element = (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity) });

function hookRenderer() {
  let component;
  let index = 0;
  const scopes = new Map();
  const useState = initial => {
    const owner = component;
    const key = index++;
    if (!owner.has(key)) owner.set(key, typeof initial === 'function' ? initial() : initial);
    return [owner.get(key), value => owner.set(key, value)];
  };
  const api = {
    createElement: element,
    useState,
    useId: () => useState(`id-${scopes.size}-${index}`)[0],
    useRef: initial => useState(() => ({ current: initial }))[0],
    useEffect() {},
  };
  function render(node, path = '0') {
    if (!node || typeof node !== 'object') return node;
    if (typeof node.type === 'function') {
      const name = node.type.name;
      const key = `${path}:${name}:${node.props.key ?? ''}`;
      component = scopes.get(key) ?? new Map();
      scopes.set(key, component);
      index = 0;
      return render(node.type(node.props), key);
    }
    return { ...node, children: node.children.map((child, i) => render(child, `${path}/${child?.props?.key ?? i}`)) };
  }
  return { api, render };
}

function fixtureLedger() {
  if (ActualSlotCore) {
    const core = new ActualSlotCore();
    core.register({ name: 'root', children: {
      [slot]: { kind: 'single', scope: 'root' }, 'shell.overlay': { kind: 'list', scope: 'root' },
    } }, () => null);
    return core;
  }
  const ledgers = new Map();
  const get = key => {
    if (!ledgers.has(key)) ledgers.set(key, snapshot([]));
    return ledgers.get(key);
  };
  return {
    entries: key => get(key).getSnapshot(),
    entriesOfSlot: key => get(key).getSnapshot().slice(0, 1),
    subscribe: (key, callback) => get(key).subscribe(callback),
    register({ name, ...opts }, component) {
      const state = get(name);
      const entry = { ...opts, options: opts, component };
      state.set([...state.getSnapshot(), entry].sort((a, b) => (a.options.priority ?? 0) - (b.options.priority ?? 0)));
      return () => state.set(state.getSnapshot().filter(row => row !== entry));
    },
  };
}

function setup(options = {}) {
  const { render, api } = hookRenderer();
  const ledger = fixtureLedger();
  const dispose = [];
  const menus = new Map();
  const requests = [];
  const opens = [];
  const models = [{ id: 'configured-test', label: 'Synthetic classifier' }];
  const modelWorkspace = {
    workspaceId: 'workspace-a', enabled: false, modelId: options.invalidSavedModel ? 'retired' : null,
    groups: [], assignments: {}, manual: {}, canUndo: false, running: false, error: null,
  };
  const secondWorkspace = {
    ...modelWorkspace,
    workspaceId: 'workspace-b',
    groups: [{ id: 'local', label: 'Second topic' }],
    assignments: { second: 'local' },
  };
  const settings = [modelWorkspace, secondWorkspace];
  const listedWorkspaces = snapshot({
    phase: 'ready',
    items: [
      { workspaceId: 'workspace-a', path: '/synthetic/agent-hub', title: 'agent-hub',
        sessionIds: ['selected', 'direct', 'blank', 'child', 'side', 'fork', 'archived'] },
      { workspaceId: 'workspace-b', path: '/synthetic/other', title: 'other', sessionIds: ['second'] },
    ],
    archivedSessionIds: ['archived'],
    pinnedSessionIds: ['fork'],
  });
  const row = (id, fields = {}) => ({ id, title: id, retainedBy: {}, updatedAt: 1, blank: false, ...fields });
  const byId = {
    selected: row('selected', { retainedBy: { mainView: 1 } }),
    direct: row('direct', { origin: 'agent' }),
    blank: row('blank', { blank: true }),
    child: row('child', { origin: 'subagent', parentId: 'selected' }),
    side: row('side', { origin: 'side', parentId: 'selected' }),
    fork: row('fork', { parentId: 'selected' }),
    archived: row('archived'),
    second: row('second'),
    unattached: row('unattached'),
  };
  const sessions = snapshot({ ids: Object.keys(byId), byId });
  const selected = () => Object.values(sessions.getSnapshot().byId).find(item => item.retainedBy.mainView)?.id;
  const Native = () => element('div', { 'data-native-id': selected() });
  const nativeDisposer = ledger.register({ name: slot, module: shippedModule }, Native);
  if (options.withoutNative) nativeDisposer();
  const contextMenus = {
    register(contribution) {
      menus.set(contribution.target, contribution);
      return () => menus.delete(contribution.target);
    },
    notify() {},
  };
  const modelGate = options.disableGate;
  async function request(url, init) {
    assert.equal(url, 'api/dsh-workspace-topics');
    assert.equal(init.method, 'POST');
    const body = JSON.parse(init.body);
    requests.push(body);
    const ws = settings.find(setting => setting.workspaceId === body.workspaceId);
    if (body.op === 'setEnabled') {
      if (body.enabled && body.modelId === 'retired') {
        return { ok: true, json: async () => ({ ok: false, error: 'Configure a different model' }) };
      }
      if (!body.enabled && modelGate) await modelGate;
      ws.enabled = body.enabled;
      if (body.modelId) ws.modelId = body.modelId;
      if (ws.enabled && ws.groups.length === 0) {
        ws.groups = [{ id: 'engineering', label: 'Engineering' }];
        ws.assignments = { selected: 'engineering', fork: 'engineering', child: 'engineering', archived: 'engineering' };
      }
    }
    if (body.op === 'assign') {
      ws.manual[body.sessionId] = body.groupId;
      ws.assignments[body.sessionId] = body.groupId;
    }
    return { ok: true, json: async () => ({ ok: true, value: structuredClone({
      workspaces: settings,
      models: body.includeModels || requests.some(entry => entry.includeModels) ? models : [],
    }) }) };
  }
  let loaded;
  let dictionary;
  const document = {
    head: { append() {} },
    createElement() { return { dataset: {}, remove() {} }; },
    addEventListener() {},
    removeEventListener() {},
    hidden: false,
  };
  vm.runInNewContext(source, {
    window: { __ModuleLoader__: { load(entry) { loaded = entry; } } },
    document,
    AbortController,
    fetch: options.carrier ? () => assert.fail('Ambient fetch was called despite selected carrier') : request,
    __DSH_TRANSPORT__: options.carrier ? { fetch: request } : undefined,
    setInterval: () => 0,
    clearInterval() {},
  });
  assert.equal(loaded.id, 'dsh-workspace-topics');
  const plugin = loaded.factory(name => {
    assert.equal(name, 'react');
    return api;
  });
  const onStop = fn => {
    dispose.push(fn);
    return fn;
  };
  const fixtureContext = {
    slots: {
      entries: key => ledger.entries(key),
      subscribe: (...args) => ledger.subscribe(...args),
      register: (opts, component) => ledger.register({ module: 'dsh-workspace-topics', ...opts }, component),
      inject: (_key, setup) => {
        const cleanup = setup();
        return onStop(cleanup);
      },
    },
    workspaces: { list: listedWorkspaces },
    sessions: { list: sessions },
    uiWorkspace: { openSession: id => opens.push(id), startSession: id => opens.push(id) },
    connection: { generation: snapshot(undefined) },
    contextMenus,
    locale: {
      register(_locale, translations) {
        dictionary = translations.en;
        return () => {};
      },
      bind() { return key => dictionary[key]; },
    },
    effect: start => onStop(start()),
  };
  plugin.apply({ inject: (_deps, start) => start(fixtureContext) });

  const lookup = (target, id, value) => {
    const action = menus.get(target).resolve(value).find(candidate => candidate.id === id);
    assert.ok(action, `missing action ${target}:${id}`);
    return action;
  };
  const t = (key, params = {}) => dictionary[key].replace(/{([^}]+)}/g, (_, token) => params[token]);
  const component = name => {
    const entry = ledger.entriesOfSlot(name)[0];
    const injected = entry?.inject?.() ?? {};
    const hook = source => select => select(source.getSnapshot());
    return entry && render(element(entry.component, {
      wide: true, expandSidebar() {}, useSectionScroller: () => ({}),
      useSessions: hook(sessions), useWorkspaces: hook(listedWorkspaces),
      useSessionStatus: () => new Map(), usePanelInfo: select => select({ activePanelId: null }),
      useWorkspaceAccess: workspaceId => {
        assert.ok(workspaceId);
        return true;
      },
      useContextMenu: () => ({ getTriggerProps: () => ({}) }),
      renderFactorySlot: (_factory, options) => element('button', { 'data-menu-target': options.target.kind }, options.label),
      useTopicsState: injected.hooks && hook(injected.hooks.topicsState),
      useDialogState: injected.hooks && hook(injected.hooks.dialogState),
      actions: injected.actions, t,
    }));
  };
  const menu = (workspaceId, id) => lookup('workspace', id, { workspaceId });
  async function pickModel(workspaceId) {
    await menu(workspaceId, 'enable').run();
    await turn();
    const model = find(component('shell.overlay'), node => node.type === 'select');
    model.props.onChange({ target: { value: 'configured-test' } });
    await find(component('shell.overlay'), node => node.type === 'form').props.onSubmit({ preventDefault() {} });
    await turn();
  }
  return { component, menus, menu, lookup, ledger, requests, opens, settings, Native, pickModel,
    close: () => dispose.reverse().forEach(fn => fn?.()) };
}

function all(node, predicate) {
  if (!node || typeof node !== 'object') return [];
  return [...(predicate(node) ? [node] : []), ...node.children.flatMap(child => all(child, predicate))];
}
function find(node, predicate) {
  const result = all(node, predicate)[0];
  assert.ok(result, 'expected rendered element');
  return result;
}

test(`topic folders preserve Session IDs, current selection and native restoration (${ActualSlotCore ? 'official alpha.3 SlotCore' : 'contract fixture'})`, async () => {
  let releaseDisable;
  const disableGate = new Promise(resolve => { releaseDisable = resolve; });
  const fixture = setup({ disableGate, carrier: true });
  try {
    const { component, menu, pickModel, opens, ledger, settings, Native } = fixture;
    await turn();
    assert.equal(ledger.entriesOfSlot(slot)[0].component, Native);
    assert.equal(component(slot).props['data-native-id'], 'selected');
    assert.equal(fixture.requests[0].includeModels, false);

    await pickModel('workspace-a');
    assert.notEqual(ledger.entriesOfSlot(slot)[0].component, Native);
    let ui = component(slot);
    const section = find(ui, node => node.props['data-workspace-id'] === 'workspace-a');
    const group = find(section, node => node.props['data-topic-id'] === 'engineering');
    assert.equal(all(ui, node => node.props['data-topic-id']).length, 1);
    assert.equal(all(group, node => node.props['data-topic-id']).length, 1);
    assert.deepEqual(all(group, node => node.props['data-session-id']).map(node => node.props['data-session-id']), ['fork', 'selected']);
    assert.equal(all(group, node => node.props['aria-current'] === 'true').length, 1);
    assert.equal(all(ui, node => node.props['data-session-id'] === 'direct').length, 1);
    assert.equal(all(ui, node => ['child', 'side', 'archived', 'blank'].includes(node.props['data-session-id'])).length, 0);

    const topicButton = find(group, node => node.type === 'button');
    assert.equal(topicButton.props['aria-expanded'], true);
    topicButton.props.onClick();
    ui = component(slot);
    assert.equal(all(ui, node => node.props['data-session-id'] === 'selected').length, 0);
    const closed = find(find(ui, node => node.props['data-topic-id'] === 'engineering'), node => node.type === 'button');
    assert.equal(closed.props['aria-description'], 'Current session');
    closed.props.onClick();

    const direct = find(component(slot), node => node.props['data-session-id'] === 'direct');
    find(direct, node => node.type === 'button').props.onClick();
    assert.deepEqual(opens, ['direct']);

    const disable = menu('workspace-a', 'disable').run();
    assert.equal(ledger.entriesOfSlot(slot)[0].component, Native, 'unseats synchronously before the Host response');
    assert.equal(component(slot).props['data-native-id'], 'selected');
    releaseDisable();
    await disable;
    assert.equal(settings[0].assignments.selected, 'engineering');

    await menu('workspace-a', 'enable').run();
    ui = component(slot);
    assert.equal(all(ui, node => node.props['aria-current'] === 'true').length, 1);
    assert.deepEqual(opens, ['direct'], 'switching grouping never navigates');

    await pickModel('workspace-b');
    ui = component(slot);
    assert.equal(all(ui, node => node.props['data-topic-id']).length, 2);
    await menu('workspace-a', 'disable').run();
    ui = component(slot);
    assert.deepEqual(all(ui, node => node.props['data-topic-id']).map(node => node.props['data-topic-id']), ['local']);
    assert.equal(all(ui, node => node.props['aria-current'] === 'true').length, 1);
    await menu('workspace-b', 'disable').run();
    assert.equal(ledger.entriesOfSlot(slot)[0].component, Native);
  } finally {
    fixture.close();
  }
});

test('the sidebar does not challenge an existing or late replacement', async () => {
  const fixture = setup();
  const Rival = () => element('div', { 'data-other-workspace-browser': true });
  const installRival = priority => fixture.ledger.register({ name: slot, module: 'another-plugin', priority }, Rival);
  try {
    const stop = installRival(-10);
    await turn();
    assert.equal(fixture.menu('workspace-a', 'occupied').disabled, true);
    assert.equal(fixture.ledger.entriesOfSlot(slot)[0].component, Rival);
    stop();
    await turn();
    await fixture.pickModel('workspace-a');
    const offRival = installRival(-10);
    await turn();
    assert.equal(fixture.ledger.entriesOfSlot(slot)[0].component, Rival);
    assert.equal(fixture.menu('workspace-a', 'occupied').disabled, true);
    offRival();
    await turn();
    assert.notEqual(fixture.ledger.entriesOfSlot(slot)[0].component, fixture.Native);
  } finally {
    fixture.close();
  }
  assert.equal(fixture.ledger.entriesOfSlot(slot)[0].component, fixture.Native);
  assert.equal(fixture.menus.size, 0);
});

test('manual setting writes use the captured workspace and ordinary Session', async () => {
  const fixture = setup();
  try {
    await turn();
    await fixture.pickModel('workspace-a');
    assert.deepEqual(Array.from(fixture.menus.get('session').resolve({ sessionId: 'child' })), []);
    assert.deepEqual(Array.from(fixture.menus.get('session').resolve({ sessionId: 'second' })), []);
    const assign = fixture.lookup('session', 'assign', { sessionId: 'direct' });
    await assign.run();
    const dialog = () => fixture.component('shell.overlay');
    find(dialog(), node => node.type === 'select').props.onChange({ target: { value: 'engineering' } });
    await find(dialog(), node => node.type === 'form').props.onSubmit({ preventDefault() {} });
    assert.deepEqual(fixture.requests.at(-1), {
      op: 'assign', workspaceId: 'workspace-a', sessionId: 'direct', groupId: 'engineering',
    });
    assert.equal(fixture.settings[0].manual.direct, 'engineering');
    assert.deepEqual(fixture.opens, []);
  } finally {
    fixture.close();
  }
});

test('a stale saved model opens the picker during re-enable', async () => {
  const fixture = setup({ invalidSavedModel: true });
  try {
    await turn();
    await fixture.pickModel('workspace-a');
    assert.deepEqual(
      fixture.requests.filter(entry => entry.op === 'setEnabled').map(entry => entry.modelId),
      ['retired', 'configured-test'],
    );
    assert.equal(fixture.settings[0].enabled, true);
    assert.equal(fixture.settings[0].modelId, 'configured-test');
  } finally {
    fixture.close();
  }
});
