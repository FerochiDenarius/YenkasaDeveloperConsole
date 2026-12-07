CREATE TABLE public.update_diagnostic_events (
  installation_id uuid NOT NULL REFERENCES public.registered_installations(id) ON DELETE CASCADE,
  event_id uuid NOT NULL,
  attempt_id uuid NOT NULL,
  current_version text NOT NULL CHECK (current_version ~ '^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$'),
  target_version text CHECK (target_version ~ '^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$'),
  stage text NOT NULL CHECK (stage IN ('startup','check_manifest','check_feed','download','locate_installer','reconfirm_manifest','verify_installer_hashes','backend_shutdown','installer_handoff','backend_recovery','restart_health')),
  event text NOT NULL CHECK (event IN ('updater_initialized','stage_started','no_update','update_available','check_failed','library_download_completed','installer_hashes_verified','handoff_requested','installation_failed','backend_recovered','backend_recovery_failed','restart_confirmed','update_successful','interrupted')),
  error_code text CHECK (error_code IN ('UNKNOWN','NETWORK','HTTP_ERROR','SIGNATURE_INVALID','HASH_MISMATCH','DISK_SPACE','ACCESS_DENIED','BACKEND_FAILURE','HANDOFF_FAILURE','HEALTH_FAILURE')),
  occurred_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (installation_id,event_id)
);
CREATE INDEX update_diagnostic_attempt_idx ON public.update_diagnostic_events(installation_id,attempt_id,received_at);
CREATE INDEX update_diagnostic_retention_idx ON public.update_diagnostic_events(received_at);
ALTER TABLE public.update_diagnostic_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.update_diagnostic_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.update_diagnostic_events TO service_role;
