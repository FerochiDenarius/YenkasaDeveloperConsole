BEGIN;

DROP POLICY IF EXISTS "yk_active_developer_feedback_attachment_read"
ON storage.objects;

CREATE POLICY "yk_active_developer_feedback_attachment_read"
ON storage.objects
FOR SELECT
TO authenticated
USING (
    bucket_id = 'feedback-attachments'
    AND public.is_active_developer()
    AND EXISTS (
        SELECT 1
        FROM public.feedback_attachments a
        WHERE a.storage_path = storage.objects.name
    )
);

COMMIT;
