import assert from "node:assert/strict";
import test from "node:test";
import {
  applyClassification,
  assignSession,
  createGroup,
  createWorkspaceState,
  planClassification,
  undoRebalance,
} from "../src/classification.mjs";

function ready(...ids) {
  return ids.map((id) => ({ id, hasContent: true }));
}

function suggest(sessionId, groupId, confidence = 0.9) {
  return { sessionId, groupId, confidence };
}

test("initial grouping ignores empty sessions and leaves uncertain sessions in the workspace", () => {
  const state = createWorkspaceState();
  const firstSession = { id: "machine-events", hasContent: false };
  assert.equal(planClassification(state, [firstSession]), null);

  const initial = planClassification(state, [firstSession, ...ready("trip", "rail", "unclear", "omitted", "trip")]);
  assert.equal(initial.mode, "initial");
  assert.deepEqual(initial.sessionIds, ["trip", "rail", "unclear", "omitted"]);
  const next = applyClassification(state, initial, {
    groups: [{ id: "travel", label: "旅行" }, { id: "spurious", label: "闲聊" }],
    assignments: [suggest("trip", "travel"), suggest("rail", "travel", 0.7), suggest("unclear", "spurious", 0.69)],
  });

  assert.deepEqual(next.groups, [{ id: "topic-1", label: "旅行" }]);
  assert.deepEqual(next.assignments, { trip: "topic-1", rail: "topic-1", unclear: null, omitted: null });
  assert.equal(next.sinceRebalance, 0);
  assert.equal(planClassification(next, [firstSession, ...ready("trip", "rail", "unclear", "omitted")]), null);
});

test("a newly attached ready session and a previously empty session enter the same deduplicated queue", () => {
  const state = createWorkspaceState();
  const waiting = { id: "schedule-run", hasContent: false };
  const initial = planClassification(state, [waiting, ...ready("first")]);
  const grouped = applyClassification(state, initial, {
    groups: [{ id: "ops", label: "Ops" }],
    assignments: [suggest("first", "ops")],
  });

  const sessions = [...ready("first", "schedule-run", "already-complete-at-attach", "already-complete-at-attach")];
  const incremental = planClassification(grouped, sessions);
  assert.equal(incremental.mode, "incremental");
  assert.deepEqual(incremental.sessionIds, ["schedule-run", "already-complete-at-attach"]);
  const updated = applyClassification(grouped, incremental, {
    groups: [{ id: "tmp", label: "ＯＰＳ" }],
    assignments: [suggest("schedule-run", "topic-1"), suggest("already-complete-at-attach", "tmp")],
  });
  assert.deepEqual(updated.groups, grouped.groups);
  assert.equal(updated.assignments["schedule-run"], "topic-1");
  assert.equal(updated.assignments["already-complete-at-attach"], "topic-1");
  assert.equal(updated.sinceRebalance, 2);
  assert.equal(planClassification(updated, sessions), null);
});

test("manual IDs and direct placement survive grouping and ready manual sessions can be counted without the model", () => {
  const first = createGroup(createWorkspaceState(), "编程");
  const second = createGroup(first.state, "  编程  ");
  assert.strictEqual(second.state, first.state);
  const assigned = assignSession(assignSession(first.state, "__proto__", first.group.id), "blocked", null);
  const initial = planClassification(assigned, ready("__proto__", "blocked"));
  assert.equal(initial.mode, "initial");
  assert.deepEqual(initial.sessionIds, []);
  assert.deepEqual(initial.pinnedGroupIds, [first.group.id]);

  const updated = applyClassification(assigned, initial, { groups: [], assignments: [] });
  assert.ok(Object.hasOwn(updated.assignments, "__proto__"));
  assert.equal(updated.assignments.__proto__, first.group.id);
  assert.equal(updated.assignments.blocked, null);
  assert.equal(planClassification(updated, ready("__proto__", "blocked")), null);
  assert.throws(() => assignSession(updated, "another", "missing"), /does not exist/);
});

test("the tenth newly ready session rebalances all ready members and one undo keeps subsequent work", () => {
  const state = createWorkspaceState();
  const kept = ["pinned", "move", "merge", "ungrouped"];
  const initial = planClassification(state, ready(...kept, "detached"));
  const grouped = applyClassification(state, initial, {
    groups: [{ id: "a", label: "系统" }, { id: "b", label: "工具" }, { id: "c", label: "散记" }],
    assignments: [suggest("pinned", "a"), suggest("move", "a"), suggest("merge", "b"), suggest("detached", "c")],
  });
  const pinned = assignSession(assignSession(grouped, "pinned", "topic-1"), "ungrouped", null);
  const additions = Array.from({ length: 9 }, (_, index) => `new-${index + 1}`);
  const incremental = planClassification(pinned, ready(...kept, ...additions));
  assert.equal(incremental.mode, "incremental");
  const updated = applyClassification(pinned, incremental, { groups: [], assignments: [] });
  assert.equal(updated.sinceRebalance, 9);

  const membership = ready(...kept, ...additions, "new-10");
  const rebalance = planClassification(updated, membership);
  assert.equal(rebalance.mode, "rebalance");
  assert.deepEqual(rebalance.sessionIds, membership.map((session) => session.id));
  assert.deepEqual(rebalance.newSessionIds, ["new-10"]);
  const rebalanced = applyClassification(updated, rebalance, {
    groups: [{ id: "split", label: "应用" }],
    assignments: [
      suggest("move", "split"), suggest("merge", "topic-1"), suggest("new-10", "split"),
      suggest("pinned", "split"), suggest("ungrouped", "split"),
    ],
  });
  assert.deepEqual(rebalanced.groups.map((group) => group.id), ["topic-1", "topic-4"]);
  assert.equal(rebalanced.assignments.pinned, "topic-1");
  assert.equal(rebalanced.assignments.ungrouped, null);
  assert.equal(rebalanced.assignments.move, "topic-4");
  assert.equal(rebalanced.assignments.merge, "topic-1");
  assert.equal(rebalanced.sinceRebalance, 0);
  const reattached = planClassification(rebalanced, ready("detached"));
  assert.equal(reattached.mode, "incremental");
  assert.deepEqual(reattached.sessionIds, ["detached"]);
  assert.deepEqual(reattached.newSessionIds, []);

  const laterMembership = [...membership, ...ready("later")];
  const later = applyClassification(rebalanced, planClassification(rebalanced, laterMembership), {
    groups: [{ id: "later-group", label: "实验" }],
    assignments: [suggest("later", "later-group")],
  });
  const changedManually = assignSession(later, "merge", "topic-5");
  const restored = undoRebalance(JSON.parse(JSON.stringify(changedManually)));
  assert.deepEqual(restored.groups.map((group) => group.id), ["topic-1", "topic-2", "topic-3", "topic-5"]);
  assert.equal(restored.assignments.move, "topic-1");
  assert.equal(restored.assignments.merge, "topic-5");
  assert.equal(restored.assignments.detached, "topic-3");
  assert.equal(restored.assignments.later, "topic-5");
  assert.equal(restored.assignments["new-10"], null);
  assert.equal(restored.sinceRebalance, 1);
  assert.equal(restored.previousRebalance, null);
  assert.equal(planClassification(restored, laterMembership), null);
  assert.equal(createGroup(restored, "后续").group.id, "topic-6");
});

test("an incomplete rebalance preserves omitted placements and an explicit null moves a session out", () => {
  const state = createWorkspaceState();
  const initialSessions = ready("preserve", "remove");
  const grouped = applyClassification(state, planClassification(state, initialSessions), {
    groups: [{ id: "kept", label: "上文" }, { id: "cleared", label: "散记" }],
    assignments: [suggest("preserve", "kept"), suggest("remove", "cleared")],
  });
  const additions = Array.from({ length: 10 }, (_, index) => `new-${index + 1}`);
  const rebalance = planClassification(grouped, [...initialSessions, ...ready(...additions)]);
  const changed = applyClassification(grouped, rebalance, {
    groups: [], assignments: [{ sessionId: "remove", groupId: null }],
  });
  assert.equal(changed.assignments.preserve, "topic-1");
  assert.equal(changed.assignments.remove, null);

  const revived = createGroup(changed, "散记");
  assert.equal(revived.group.id, "topic-2");
  const restored = undoRebalance(revived.state);
  assert.deepEqual(restored.groups, [
    { id: "topic-1", label: "上文" }, { id: "topic-2", label: "散记", manual: true },
  ]);
  assert.equal(restored.assignments.remove, "topic-2");
});

test("malformed, out-of-workspace and duplicate model assignments never commit", () => {
  const state = createWorkspaceState();
  const initial = planClassification(state, ready("valid"));
  const groups = [{ id: "group", label: "测试" }];
  const invalid = [
    { groups, assignments: [suggest("other", "group")] },
    { groups, assignments: [suggest("valid", "group"), suggest("valid", "group")] },
    { groups, assignments: [suggest("valid", "missing")] },
    { groups, assignments: [{ sessionId: "valid", groupId: "group" }] },
    { groups: [...groups, groups[0]], assignments: [] },
    { groups: [{ id: "group", label: "\n" }], assignments: [] },
  ];

  for (const proposal of invalid) assert.throws(() => applyClassification(state, initial, proposal));
  assert.deepEqual(state, createWorkspaceState());
});
