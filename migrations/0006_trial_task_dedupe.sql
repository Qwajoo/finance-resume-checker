-- One server-only trial_task row per logical job: dedupe INSERT OR IGNORE on
-- the deterministic evs_ id stored in props.id, leaving existing rows intact.
CREATE UNIQUE INDEX IF NOT EXISTS shipsite_events_trial_task_id
  ON shipsite_events (json_extract(props, '$.id'))
  WHERE name = 'trial_task';
