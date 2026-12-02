alter table public.feedback_messages
add column if not exists source_event_id uuid;

create unique index if not exists feedback_messages_source_event_idx
on public.feedback_messages(source_event_id)
where source_event_id is not null;

create or replace function public.record_customer_feedback_reply(
    p_installation_id uuid,
    p_event_id uuid,
    p_report_id uuid,
    p_author_id text,
    p_author_name text,
    p_message text
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
    v_installation public.registered_installations%rowtype;
    v_message_id uuid;
begin
    if p_event_id is null or p_report_id is null
       or p_author_id is null or p_message is null
       or length(trim(p_message)) not between 1 and 20000 then
        raise exception 'Invalid feedback reply'
            using errcode = '22023';
    end if;

    select * into v_installation
    from public.registered_installations
    where id = p_installation_id;

    if not found or v_installation.company_id is null then
        raise exception 'Installation not authorized'
            using errcode = '42501';
    end if;

    perform 1
    from public.feedback_reports
    where id = p_report_id
      and installation_id = p_installation_id
      and company_id = v_installation.company_id
      and application_id = v_installation.application_id
      and reporting_user_id = p_author_id;

    if not found then
        raise exception 'Report not authorized'
            using errcode = '42501';
    end if;

    perform pg_advisory_xact_lock(
        hashtextextended(p_event_id::text, 0)
    );

    select m.id into v_message_id
    from public.feedback_messages m
    join public.telemetry_events e
      on e.event_id = m.source_event_id
    where m.source_event_id = p_event_id
      and m.report_id = p_report_id
      and m.author_type = 'CUSTOMER'
      and m.author_id = p_author_id
      and m.message = trim(p_message)
      and e.installation_id = p_installation_id
      and e.company_id = v_installation.company_id
      and e.application_id = v_installation.application_id
      and e.event_type = 'FEEDBACK_REPLY';

    if found then
        return v_message_id;
    end if;

    insert into public.telemetry_events (
        event_id,
        event_type,
        application_id,
        company_id,
        branch_id,
        installation_id,
        payload
    )
    values (
        p_event_id,
        'FEEDBACK_REPLY',
        v_installation.application_id,
        v_installation.company_id,
        v_installation.branch_id,
        p_installation_id,
        jsonb_build_object(
            'report_id', p_report_id,
            'author_id', p_author_id
        )
    );

    insert into public.feedback_messages (
        report_id,
        author_type,
        author_id,
        author_name,
        message,
        source_event_id
    )
    values (
        p_report_id,
        'CUSTOMER',
        p_author_id,
        p_author_name,
        trim(p_message),
        p_event_id
    )
    returning id into v_message_id;

    return v_message_id;
end;
$$;

revoke all on function public.record_customer_feedback_reply(
    uuid, uuid, uuid, text, text, text
) from public, anon, authenticated;

grant execute on function public.record_customer_feedback_reply(
    uuid, uuid, uuid, text, text, text
) to service_role;