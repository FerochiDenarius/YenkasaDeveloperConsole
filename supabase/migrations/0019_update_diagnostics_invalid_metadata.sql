ALTER TABLE public.update_diagnostic_events
  DROP CONSTRAINT update_diagnostic_events_error_code_check,
  ADD CONSTRAINT update_diagnostic_events_error_code_check
  CHECK (error_code IN ('UNKNOWN','NETWORK','HTTP_ERROR','SIGNATURE_INVALID','HASH_MISMATCH','DISK_SPACE','ACCESS_DENIED','BACKEND_FAILURE','HANDOFF_FAILURE','HEALTH_FAILURE','INVALID_METADATA'));
