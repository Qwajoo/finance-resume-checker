const PROJECT_ID = "prj_d07b3370-854";

function nonNegInt(value) {
  return Number.isInteger(value) && value >= 0 ? value : null;
}

function isoOrNull(value) {
  if (typeof value !== "string" || !value) return null;
  return Number.isFinite(Date.parse(value)) ? value : null;
}

export async function trialEventId(projectId, stableJobId) {
  const bytes = new TextEncoder().encode(JSON.stringify(["trial_task", projectId, stableJobId]));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  return `evs_${hex.slice(0, 16)}`;
}

// Server-only settlement writer. Unknowns stay null; never inferred from
// lane, copy, price or current plan. Idempotent by the deterministic evs_ id.
export async function recordTrialTask(env, task) {
  if (!env?.DB) return false;
  if (env.SHIPSITE_PROJECT_ID && env.SHIPSITE_PROJECT_ID !== PROJECT_ID) return false;
  const jobId = typeof task?.jobId === "string" ? task.jobId : "";
  if (!jobId) return false;
  const id = await trialEventId(PROJECT_ID, jobId);
  const access = task.access === "free" || task.access === "paid" ? task.access : null;
  const outcome = task.outcome === "ok" || task.outcome === "error" ? task.outcome : null;
  const props = JSON.stringify({
    id,
    project_id: PROJECT_ID,
    access,
    outcome,
    cost_micros: nonNegInt(task.cost_micros),
    allowance: nonNegInt(task.allowance),
    hit: task.hit === 0 || task.hit === 1 ? task.hit : null,
    covered_from: isoOrNull(task.covered_from),
  });
  try {
    await env.DB.prepare(
      "INSERT OR IGNORE INTO shipsite_events (name, path, props, sid, created_at) VALUES ('trial_task', '/', ?, NULL, ?)",
    ).bind(props, Date.now()).run();
    return true;
  } catch {
    // If the partial unique index has not reached this database yet, still
    // avoid a duplicate write for the same deterministic event id.
    try {
      const existing = await env.DB.prepare(
        "SELECT 1 AS x FROM shipsite_events WHERE name = 'trial_task' AND json_extract(props, '$.id') = ? LIMIT 1",
      ).bind(id).first();
      if (existing) return true;
      await env.DB.prepare(
        "INSERT INTO shipsite_events (name, path, props, sid, created_at) VALUES ('trial_task', '/', ?, NULL, ?)",
      ).bind(props, Date.now()).run();
      return true;
    } catch {
      return false;
    }
  }
}
