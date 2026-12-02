import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: {
  fixture: { type: 'string' },
  'launch-url-file': { type: 'string' },
  result: { type: 'string' },
  'keep-enabled': { type: 'boolean', default: false },
} });
const fixture = values.fixture ?? process.env.DSH_FIXTURE_DIR;
const launchFile = values['launch-url-file'] ?? (fixture && path.join(fixture, 'launch-url'));
assert.ok(launchFile, 'Pass --fixture DIR or --launch-url-file PATH for the isolated synthetic DSH host');
const launchUrl = (await readFile(launchFile, 'utf8')).trim();
let bootstrap;
try {
  bootstrap = new URL(launchUrl);
} catch {
  throw new Error('The launch URL file should contain exactly the isolated DSH launch URL');
}
assert.ok(bootstrap.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(bootstrap.hostname)
  && !bootstrap.username && !bootstrap.password, 'Use an isolated loopback DSH Web host');
const edgeBinary = process.env.EDGE_BINARY ?? '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge';
await access(edgeBinary);
const profile = await mkdtemp(path.join(tmpdir(), 'dsh-topics-edge-'));
const edge = spawn(edgeBinary, [
  '--headless=new',
  '--remote-debugging-address=127.0.0.1',
  '--remote-debugging-port=0',
  `--user-data-dir=${profile}`,
  '--disable-background-networking',
  '--disable-component-update',
  '--disable-default-apps',
  '--disable-extensions',
  '--no-default-browser-check',
  '--no-first-run',
  '--lang=en-US',
  '--window-size=1200,800',
  'about:blank',
], { stdio: 'ignore' });
let spawnFailure;
edge.on('error', error => { spawnFailure = error; });

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function until(label, predicate, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) {
    const outcome = await predicate();
    if (outcome) return outcome;
    if (Date.now() >= end) throw new Error(`Timed out waiting for ${label}`);
    await delay(150);
  }
}

function cdp(socket) {
  let counter = 0;
  const pending = new Map();
  const events = [];
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const resolver = pending.get(message.id);
      if (!resolver) return;
      pending.delete(message.id);
      if (message.error) resolver.reject(new Error(message.error.message));
      else resolver.resolve(message.result);
    } else events.push(message);
  });
  return {
    events,
    send(method, params = {}) {
      const id = ++counter;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
      });
    },
  };
}

let socket;
let bridge;
let stage = 'starting isolated browser';
try {
  const port = await until('Edge DevTools port', async () => {
    if (spawnFailure) throw spawnFailure;
    if (edge.exitCode !== null) throw new Error(`Isolated Edge exited with code ${edge.exitCode}`);
    const address = await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '');
    return address.split('\n')[0];
  });
  const info = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
  const page = info.find(entry => entry.type === 'page');
  assert.ok(page, 'Edge did not open a page');
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  bridge = cdp(socket);
  await bridge.send('Runtime.enable');
  await bridge.send('Page.enable');
  await bridge.send('Network.enable');
  const evaluate = async expression => {
    const result = await bridge.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description?.split('\n')[0] || 'Browser evaluation failed');
    return result.result.value;
  };
  const poll = (label, expression, ms) => until(label, () => evaluate(expression), ms);
  stage = 'booting the DSH Web client';
  await bridge.send('Page.navigate', { url: launchUrl });
  await poll('shipped Workspace sidebar', `Boolean(document.querySelector('[data-sidebar-workspace-header]'))`, 30000);
  console.log('Isolated DSH Web mounted its shipped Workspace sidebar');
  await run({ evaluate, poll, stage: value => { stage = value; } });
} catch (reason) {
  const redact = value => String(value).replaceAll(launchUrl, '[redacted URL]')
    .replace(/([?&]token=)[^\s&]+/g, '$1[redacted]');
  console.error(`${stage}: ${redact(reason.message)}`);
  if (bridge) {
    const relevant = bridge.events.filter(event => event.method === 'Runtime.exceptionThrown'
      || event.method === 'Runtime.consoleAPICalled' && (event.params.type === 'error' || event.params.type === 'warning'));
    for (const event of relevant.slice(-10)) {
      const line = event.params.exceptionDetails?.exception?.description
        ?? event.params.args?.map(arg => arg.value ?? arg.description).join(' ');
      if (line) console.error(redact(line).slice(0, 350));
    }
  }
  process.exitCode = 1;
} finally {
  socket?.close();
  if (edge.pid && edge.exitCode === null && edge.signalCode === null) {
    edge.kill();
    await Promise.race([once(edge, 'exit'), delay(1500)]);
  }
  await rm(profile, { recursive: true, force: true });
}

async function run({ evaluate, poll, stage }) {
  const select = selector => `document.querySelector(${JSON.stringify(selector)})`;
  const click = selector => evaluate(`${select(selector)}?.click()`);
  const workspace = (key, grouped) => grouped ? `[data-workspace-id="${key}"] > .dsht-workspace` : `[data-row-key="workspace:${key}"]`;
  const session = (id, grouped) => grouped ? `[data-session-id="${id}"]` : `[data-row-key="session:${id}"]`;
  const ariaSelected = (id, grouped) => grouped
    ? `Boolean(${select(`${session(id, true)} [aria-current="true"]`)})`
    : `${select(session(id, false))}?.getAttribute('aria-selected') === 'true'`;
  const action = async (selector, label) => {
    await evaluate(`(() => {
      const target = ${select(selector)};
      if (!target) throw new Error('Workspace action target is missing');
      const { left, top } = target.getBoundingClientRect();
      target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: left + 6, clientY: top + 6 }));
    })()`);
    const labels = {
      'Group by topic': ['Group by topic', '按主题分组'],
      'Turn off topic grouping': ['Turn off topic grouping', '关闭主题分组'],
    };
    const expression = `[...document.querySelectorAll('[role="menuitem"],button')].find(node => node.offsetParent !== null && ${JSON.stringify(labels[label])}.includes(node.textContent.trim()))`;
    try {
      await poll(`workspace action ${label}`, `Boolean(${expression})`, 5000);
    } catch (error) {
      const count = await evaluate(`document.querySelectorAll('[role="menuitem"]').length`);
      console.error(`The menu rendered ${count} actions.`);
      throw error;
    }
    await evaluate(`(${expression})?.click()`);
  };

  const keyFromTitle = (kind, title) => `[...document.querySelectorAll('[data-row-key^="${kind}:"]')].find(node =>
    ${kind === 'workspace' ? `node.textContent.trim() === ${JSON.stringify(title)}` : `node.textContent.trim().includes(${JSON.stringify(title)})`}
  )?.getAttribute('data-row-key')?.slice(${kind.length + 1})`;
  stage('selecting a synthetic conversation');
  const workspaceId = await poll('synthetic main Workspace ID', keyFromTitle('workspace', 'Synthetic AgentHub'));
  const secondWorkspaceId = await poll('synthetic second Workspace ID', keyFromTitle('workspace', 'Synthetic Other Workspace'));
  const mockLabel = 'Topic Fixture · Synthetic Topic Model';
  const validFixture = await evaluate(`fetch('api/dsh-workspace-topics', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"op":"getState","includeModels":true}'
  }).then(response => response.json()).then(({ok, value}) => {
    if (!ok) return false;
    const model = value.models.find(row => row.label === ${JSON.stringify(mockLabel)});
    const workspace = value.workspaces.find(row => row.workspaceId === ${JSON.stringify(workspaceId)});
    return Boolean(model && !workspace?.enabled && (!workspace?.modelId || workspace.modelId === model.id));
  })`);
  assert.equal(validFixture, true, 'The isolated mock model must be configured, and the synthetic workspace must begin with grouping turned off');
  await poll('synthetic workspace', `Boolean(${select(workspace(workspaceId, false))})`);
  if (!await evaluate(keyFromTitle('session', 'Battery dispatch'))) {
    await click(workspace(workspaceId, false));
  }
  const selectedSessionId = await poll('synthetic selected Session ID', keyFromTitle('session', 'Battery dispatch'));
  await poll('synthetic conversation row', `Boolean(${select(session(selectedSessionId, false))})`);
  await click(session(selectedSessionId, false));
  await poll('native current Session', ariaSelected(selectedSessionId, false));

  stage('enabling grouping from the native Workspace menu');
  await action(workspace(workspaceId, false), 'Group by topic');
  const pickerOpened = await evaluate(`Boolean(document.querySelector('dialog[open]'))`);
  if (pickerOpened || !await evaluate(`Boolean(document.querySelector('[data-workspace-topics]'))`)) {
    const fixtureOption = `[...document.querySelectorAll('dialog[open] select option')].find(option => option.textContent.trim() === ${JSON.stringify(mockLabel)})`;
    await poll('configured synthetic model in the picker', `Boolean(${fixtureOption})`);
    await evaluate(`(() => {
      const select = document.querySelector('dialog[open] select');
      select.value = (${fixtureOption}).value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await poll('classification model apply button', `!document.querySelector('dialog[open] button[type=submit]')?.disabled`);
    await click('dialog[open] button[type=submit]');
  }
  await poll('topic sidebar', `Boolean(document.querySelector('[data-workspace-topics]'))`);
  await poll('retained grouped Session selection', ariaSelected(selectedSessionId, true));
  await poll('at least one qualified topic', `Boolean(${select(`[data-workspace-id="${workspaceId}"] [data-topic-id]`)})`, 30000);
  console.log('Synthetic AgentHub grouping is enabled and initial classification completed');

  stage('checking folder depth and the independent workspace');
  assert.equal(await evaluate(`Boolean(document.querySelector('[data-topic-id] [data-topic-id]'))`), false);
  assert.equal(await evaluate(`document.querySelectorAll('[data-workspace-id="${secondWorkspaceId}"] [data-topic-id]').length`), 0);
  const direct = await evaluate(`[...document.querySelectorAll(${JSON.stringify(`[data-workspace-id="${workspaceId}"] [data-session-id]`)})]
    .find(row => row.textContent.includes('Single unrelated conversation'))?.closest('[data-topic-id]') === null`);
  assert.equal(direct, true, 'the uncertain conversation is visible directly under the workspace');
  const folder = await evaluate(`${select(session(selectedSessionId, true))}?.closest('[data-topic-id]')?.getAttribute('data-topic-id')`);
  assert.ok(folder, 'the selected synthetic conversation belongs to a topic');
  const folderToggle = `[data-topic-id="${folder}"] > div > button`;
  await click(folderToggle);
  await poll('the selected topic collapsed', `${select(folderToggle)}?.getAttribute('aria-expanded') === 'false'`);
  assert.equal(await evaluate(`Boolean(${select(session(selectedSessionId, true))})`), false);
  await click(folderToggle);
  await poll('current conversation still selected after re-opening the folder', ariaSelected(selectedSessionId, true));

  stage('disabling grouping and restoring the original shipped slot');
  await action(workspace(workspaceId, true), 'Turn off topic grouping');
  await poll('original shipped sidebar', `Boolean(document.querySelector('[data-sidebar-workspace-header]')) && !document.querySelector('[data-workspace-topics]')`);
  await poll('retained native Session selection', ariaSelected(selectedSessionId, false));
  await action(workspace(workspaceId, false), 'Group by topic');
  await poll('previous topic restored on reenabling', `Boolean(${select(`[data-topic-id="${folder}"] ${session(selectedSessionId, true)}`)})`);
  await poll('retained native Session selection through reuse', ariaSelected(selectedSessionId, true));
  if (!values['keep-enabled']) {
    await action(workspace(workspaceId, true), 'Turn off topic grouping');
    await poll('final native restoration', `Boolean(document.querySelector('[data-sidebar-workspace-header]')) && (${ariaSelected(selectedSessionId, false)})`);
  }
  const report = {
    tool: 'Existing Microsoft Edge, isolated headless profile + DevTools Protocol',
    host: 'dsh-v0.2.3-alpha.3 on isolated local Web carrier',
    input: 'Synthetic fixture and synthetic local model',
    verified: [
      'shipped Workspace context-menu action and configured model picker',
      'same selected Session ID in native and grouped modes',
      'one level of collapsible topic folders',
      'other Workspace remains without topic folders',
      'uncertain conversation remains directly under the workspace',
      'restoration of the shipped Workspace browser and selection on off',
      'old topic ID and assignment reused on re-enable',
    ],
  };
  if (values.result) await writeFile(values.result, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
}
