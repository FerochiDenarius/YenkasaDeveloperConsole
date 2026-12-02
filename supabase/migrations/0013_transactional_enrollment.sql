create or replace function public.register_installation_atomic(
    p_payload jsonb,
    p_token_hash text,
    p_credential_hash text
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
    v_application_id uuid;
    v_company_id uuid;
    v_branch_id uuid;
    v_installation_id uuid;
    v_token_id uuid;
    v_application_key text;
    v_source_company text;
    v_installation_key text;
    v_platform text;
begin
    v_application_key := p_payload->>'application_key';
    v_source_company := p_payload#>>'{company,source_company_id}';
    v_installation_key := p_payload#>>'{installation,installation_id}';
    v_platform := p_payload#>>'{installation,platform}';

    if nullif(v_source_company, '') is null
       or nullif(v_installation_key, '') is null
       or nullif(p_payload#>>'{company,company_name}', '') is null
       or v_platform is null
       or v_platform not in ('windows','macos','android','ios')
       or p_token_hash is null
       or p_credential_hash is null then
        raise exception 'Invalid enrollment payload'
            using errcode = '22023';
    end if;

    select id into v_application_id
    from public.applications
    where application_key = v_application_key
      and is_active = true;

    if not found then
        raise exception 'Application not registered'
            using errcode = '42501';
    end if;

    perform pg_advisory_xact_lock(
        hashtextextended(
            v_application_id::text || ':' || v_source_company, 0
        )
    );

    select public.consume_enrollment_token(
        p_token_hash,
        v_application_id,
        v_source_company
    ) into v_token_id;

    if v_token_id is null then
        raise exception 'Invalid enrollment token'
            using errcode = '42501';
    end if;

    select company_id into v_company_id
    from public.company_applications
    where application_id = v_application_id
      and source_company_id = v_source_company
      and status = 'ACTIVE';

    if v_company_id is null then
        insert into public.registered_companies (
            application_id,
            company_key,
            company_name,
            industry,
            country,
            contact_email
        )
        values (
            v_application_id,
            v_application_key || ':' || v_source_company,
            p_payload#>>'{company,company_name}',
            p_payload#>>'{company,industry}',
            p_payload#>>'{company,country}',
            p_payload#>>'{company,contact_email}'
        )
        returning id into v_company_id;

        insert into public.company_applications (
            company_id,
            application_id,
            source_company_id
        )
        values (
            v_company_id,
            v_application_id,
            v_source_company
        );
    end if;

    if nullif(p_payload#>>'{branch,source_branch_id}', '') is not null then
        insert into public.registered_branches (
            company_id, branch_key, branch_name
        )
        values (
            v_company_id,
            p_payload#>>'{branch,source_branch_id}',
            coalesce(
                p_payload#>>'{branch,branch_name}',
                p_payload#>>'{branch,branch_code}',
                'Branch'
            )
        )
        on conflict (company_id, branch_key)
        do update set branch_name = excluded.branch_name
        returning id into v_branch_id;
    end if;

    insert into public.registered_installations (
        installation_key,
        application_id,
        company_id,
        branch_id,
        platform,
        version,
        device_hostname,
        operating_system,
        operating_system_version,
        system_architecture,
        last_metadata_at,
        last_seen_at
    )
    values (
        v_installation_key,
        v_application_id,
        v_company_id,
        v_branch_id,
        v_platform,
        p_payload->>'application_version',
        p_payload#>>'{installation,hostname}',
        coalesce(p_payload#>>'{installation,operating_system}', v_platform),
        coalesce(
            p_payload#>>'{installation,operating_system_version}',
            p_payload#>>'{installation,platform_version}'
        ),
        p_payload#>>'{installation,architecture}',
        now(),
        now()
    )
    returning id into v_installation_id;

    insert into public.registration_credentials (
        installation_id, credential_hash
    )
    values (
        v_installation_id, p_credential_hash
    );

    insert into public.installation_heartbeats (
        installation_id,
        last_seen_at,
        application_version,
        platform,
        health_status
    )
    values (
        v_installation_id,
        now(),
        p_payload->>'application_version',
        v_platform,
        'OK'
    );

    insert into public.installation_heartbeat_history (
        installation_id,
        received_at,
        application_version,
        platform,
        health_status
    )
    values (
        v_installation_id,
        now(),
        p_payload->>'application_version',
        v_platform,
        'OK'
    );

    insert into public.registration_events (
        event_id,
        event_type,
        application_id,
        company_id,
        branch_id,
        installation_id,
        source_company_id,
        source_branch_id,
        payload
    )
    values (
        gen_random_uuid(),
        'ENROLLMENT',
        v_application_id,
        v_company_id,
        v_branch_id,
        v_installation_id,
        v_source_company,
        p_payload#>>'{branch,source_branch_id}',
        p_payload - 'enrollment_token'
    );

    return jsonb_build_object(
        'central_company_id', v_company_id,
        'central_branch_id', v_branch_id,
        'installation_id', v_installation_id
    );
end;
$$;

revoke all on function public.register_installation_atomic(
    jsonb,text,text
) from public, anon, authenticated;

grant execute on function public.register_installation_atomic(
    jsonb,text,text
) to service_role;