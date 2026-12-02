export const REBALANCE_THRESHOLD = 10;
export const MINIMUM_CONFIDENCE = 0.7;

export function createWorkspaceState() {
  return {
    initialized: false,
    groups: [],
    assignments: {},
    manual: {},
    seen: [],
    sinceRebalance: 0,
    nextGroupId: 1,
    previousRebalance: null,
  };
}

export function planClassification(state, sessions) {
  const memberIds = [...new Set(sessions.map((session) => session.id))];
  const readyIds = [...new Set(sessions.filter((session) => session.hasContent).map((session) => session.id))];
  const seen = new Set(state.seen);
  const newSessionIds = readyIds.filter((sessionId) => !seen.has(sessionId));
  const pendingSessionIds = readyIds.filter((sessionId) => (
    !seen.has(sessionId) || !Object.hasOwn(state.assignments, sessionId)
  ));
  const manualAssignments = state.manual;
  const pinnedGroupIds = [...new Set(Object.values(manualAssignments).filter(Boolean))];

  if (pendingSessionIds.length === 0) return null;

  let mode = "incremental";
  let sessionIds = pendingSessionIds.filter((sessionId) => !Object.hasOwn(manualAssignments, sessionId));
  if (!state.initialized) {
    mode = "initial";
  } else if (state.sinceRebalance + newSessionIds.length >= REBALANCE_THRESHOLD) {
    mode = "rebalance";
    sessionIds = readyIds;
  }

  return {
    mode,
    sessionIds,
    newSessionIds,
    memberIds,
    groups: state.groups,
    manualAssignments,
    pinnedGroupIds,
  };
}

export function createGroup(state, label) {
  const normalizedLabel = validateLabel(label);
  const existing = state.groups.find((group) => labelKey(group.label) === labelKey(normalizedLabel));
  if (existing) return { state, group: existing };

  const previous = state.previousRebalance?.groups.find((group) => labelKey(group.label) === labelKey(normalizedLabel));
  const group = { id: previous?.id ?? `topic-${state.nextGroupId}`, label: previous?.label ?? normalizedLabel, manual: true };
  return {
    state: { ...state, groups: [...state.groups, group], nextGroupId: state.nextGroupId + Number(!previous) },
    group,
  };
}

export function assignSession(state, sessionId, groupId) {
  if (typeof sessionId !== "string" || sessionId.length === 0) {
    throw new Error("A session ID is required.");
  }
  if (groupId !== null && !state.groups.some((group) => group.id === groupId)) {
    throw new Error("The selected topic does not exist in this workspace.");
  }

  return {
    ...state,
    assignments: { ...state.assignments, [sessionId]: groupId },
    manual: { ...state.manual, [sessionId]: groupId },
  };
}

export function applyClassification(state, plan, proposal) {
  const suggestions = validateProposal(plan, proposal);
  const groups = [...state.groups];
  const groupByLabel = new Map(groups.map((group) => [labelKey(group.label), group]));
  const previousGroups = new Map(state.previousRebalance?.groups.map((group) => [labelKey(group.label), group]));
  const assignments = new Map(Object.entries(state.assignments));
  const seen = new Set([...state.seen, ...plan.newSessionIds]);
  let nextGroupId = state.nextGroupId;

  for (const sessionId of plan.sessionIds) {
    if (Object.hasOwn(state.manual, sessionId)) continue;
    if (plan.mode === "rebalance" && !suggestions.has(sessionId) && assignments.has(sessionId)) continue;

    const suggestion = suggestions.get(sessionId);
    if (!suggestion) {
      assignments.set(sessionId, null);
      continue;
    }

    const key = labelKey(suggestion.label);
    let group = suggestion.id ? suggestion : groupByLabel.get(key);
    if (!group) {
      group = previousGroups.get(key);
      if (!group) {
        group = { id: `topic-${nextGroupId}`, label: suggestion.label };
        nextGroupId += 1;
      }
      groups.push(group);
      groupByLabel.set(key, group);
    }
    assignments.set(sessionId, group.id);
  }

  const result = {
    ...state,
    initialized: true,
    groups,
    assignments: Object.fromEntries(assignments),
    seen: [...seen],
    sinceRebalance: state.sinceRebalance + plan.newSessionIds.length,
    nextGroupId,
  };
  if (plan.mode === "initial") return { ...result, sinceRebalance: 0 };
  if (plan.mode === "incremental") return result;

  const activeGroupIds = new Set(plan.memberIds.map((sessionId) => assignments.get(sessionId)));
  for (const groupId of Object.values(state.manual)) activeGroupIds.add(groupId);

  const retainedGroups = groups.filter((group) => group.manual || activeGroupIds.has(group.id));
  const retainedIds = new Set(retainedGroups.map((group) => group.id));
  const affectedSessionIds = new Set(plan.sessionIds);

  // A detached session will be reconsidered if it returns after its group was removed.
  for (const [sessionId, groupId] of assignments) {
    if (groupId === null || retainedIds.has(groupId)) continue;
    assignments.delete(sessionId);
    affectedSessionIds.add(sessionId);
  }

  return {
    ...result,
    groups: retainedGroups,
    assignments: Object.fromEntries(assignments),
    seen: [...seen],
    sinceRebalance: 0,
    previousRebalance: {
      groups: state.groups,
      assignments: state.assignments,
      affectedSessionIds: [...affectedSessionIds],
    },
  };
}

export function undoRebalance(state) {
  const previous = state.previousRebalance;
  if (previous === null) return state;

  const assignments = new Map(Object.entries(state.assignments));
  for (const sessionId of previous.affectedSessionIds) {
    if (Object.hasOwn(state.manual, sessionId)) continue;

    const groupId = Object.hasOwn(previous.assignments, sessionId) ? previous.assignments[sessionId] : null;
    assignments.set(sessionId, groupId);
  }

  const priorGroupIds = new Set(previous.groups.map((group) => group.id));
  const manuallyCreatedIds = new Set(state.groups.filter((group) => group.manual).map((group) => group.id));
  const usedGroupIds = new Set(assignments.values());
  const currentGroups = state.groups.filter((group) => (
    !priorGroupIds.has(group.id) && (group.manual || usedGroupIds.has(group.id))
  ));
  const restoredGroups = previous.groups.map((group) => (
    manuallyCreatedIds.has(group.id) ? { ...group, manual: true } : group
  ));

  return {
    ...state,
    groups: [...restoredGroups, ...currentGroups],
    assignments: Object.fromEntries(assignments),
    previousRebalance: null,
  };
}

function validateProposal(plan, proposal) {
  if (!Array.isArray(proposal?.groups) || !Array.isArray(proposal?.assignments)) {
    throw new Error("The model must return arrays named groups and assignments.");
  }

  const groupReferences = new Map(plan.groups.map((group) => [group.id, group]));
  const declaredIds = new Set();
  for (const entry of proposal.groups) {
    if (typeof entry?.id !== "string" || !entry.id.trim() || declaredIds.has(entry.id)) {
      throw new Error("The model returned an invalid or duplicate topic reference.");
    }

    const label = validateLabel(entry.label);
    declaredIds.add(entry.id);
    if (!groupReferences.has(entry.id)) groupReferences.set(entry.id, { label });
  }

  const eligible = new Set(plan.sessionIds);
  const suggestions = new Map();
  for (const entry of proposal.assignments) {
    if (!eligible.has(entry?.sessionId) || suggestions.has(entry.sessionId)) {
      throw new Error("The model returned an ineligible or duplicate session ID.");
    }
    if (entry.groupId === null) {
      suggestions.set(entry.sessionId, null);
      continue;
    }

    if (!groupReferences.has(entry.groupId)) {
      throw new Error("The model referred to an unknown topic.");
    }
    if (!Number.isFinite(entry.confidence) || entry.confidence < 0 || entry.confidence > 1) {
      throw new Error("A model assignment must include a confidence between zero and one.");
    }

    suggestions.set(entry.sessionId, entry.confidence >= MINIMUM_CONFIDENCE ? groupReferences.get(entry.groupId) : null);
  }
  return suggestions;
}

function validateLabel(label) {
  if (typeof label !== "string" || !label.trim() || label.trim().length > 80 || /[\r\n\t]/.test(label)) {
    throw new Error("A topic name must contain between 1 and 80 characters on one line.");
  }
  return label.trim();
}

function labelKey(label) {
  return label.normalize("NFKC").toLowerCase();
}
