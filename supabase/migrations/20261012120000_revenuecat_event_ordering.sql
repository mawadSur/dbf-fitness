-- ============================================================================
-- 20261012120000_revenuecat_event_ordering.sql
--
-- Two holes in public.apply_revenuecat_event() (20261012100000):
--
-- 1. OUT-OF-ORDER DELIVERY. RevenueCat retries every non-2xx, and the webhook
--    answers 500 on apply_failed, so an old EXPIRATION / CANCELLATION can land
--    AFTER a newer INITIAL_PURCHASE / RENEWAL / UNCANCELLATION. Only activating
--    events were protected (extend-only), so the late retry wrote
--    status='canceled' with a past end and locked out a member who had just
--    paid. Now:
--      * subscriptions.provider_event_at remembers the newest RevenueCat
--        event_timestamp applied to the row;
--      * an event OLDER than that is 'stale': ledgered (replay guard + audit),
--        row untouched -- unless it is an activating event that still pushes
--        the paid period later (new money is never thrown away);
--      * an event with no timestamp falls back to "a non-activating event may
--        not shorten a RevenueCat period", except when it deliberately ends
--        access now (p_ends_now: refund, transfer away).
--
-- 2. MANUAL-PERIOD BYPASS. The guard was `prev_provider = 'manual' and
--    prev_end > new_end`. A BILLING_ISSUE (or a CANCELLATION without an
--    expiration) keeps the end, so new_end = prev_end slipped through, flipped
--    the row to provider='revenuecat' / past_due, and from then on the guard no
--    longer applied: the next EXPIRATION could cut a period an admin recorded as
--    paid. Now, while a manual period is still running, NO non-activating event
--    touches the row, and an activating event takes it over only with a
--    strictly later end.
--
-- The function gains two trailing parameters (p_event_at, p_ends_now), so the
-- 11-argument version is dropped first: two overloads with defaults would make
-- PostgREST's named-argument call ambiguous.
--
-- Privileges unchanged: SECURITY DEFINER, gated INSIDE the body on
-- is_privileged_writer() (42501 for everyone else). `revoke all ... from public`
-- only -- EXECUTE is never revoked from anon/authenticated on this Postgres
-- (SIGSEGV, see 20260919150000's header).
-- ============================================================================

alter table public.subscriptions
  add column if not exists provider_event_at timestamptz;

comment on column public.subscriptions.provider_event_at is
  'RevenueCat event_timestamp of the newest webhook event applied to this row. apply_revenuecat_event ignores (ledgers as stale) anything older.';

drop function if exists public.apply_revenuecat_event(
  text, uuid, text, timestamptz, boolean, boolean, boolean, text, integer, text, text);

-- Parameters are the pre-mapped write from logic.ts planEvent():
--   p_status              'active' | 'past_due' | 'canceled'
--   p_period_end          the new current_period_end (may be null with p_keep_period_end)
--   p_keep_period_end     keep the existing row's end when there is one (BILLING_ISSUE)
--   p_extend_only         an ACTIVATING event: never move the end backwards
--   p_cancel_at_period_end
--   p_event_at            RevenueCat event_timestamp_ms (null when the payload had none)
--   p_ends_now            the event deliberately ends access now (refund, transfer away)
--
-- Outcomes (never raised, so the webhook can answer 200 and RevenueCat does not
-- retry-storm on something a retry cannot fix):
--   applied            row upserted (provider='revenuecat') + one 'webhook' ledger row
--   duplicate          p_event_id already in the ledger; nothing written
--   not_a_member       no profile, or the profile is a coach/admin; nothing written
--   manual_period_kept a manually paid period wins: the row is untouched, the event is
--                      still ledgered (so the replay guard and the audit trail hold)
--   stale              older than the newest event already applied: row untouched,
--                      event ledgered
--   missing_period     no end could be determined (e.g. BILLING_ISSUE with no row)
--
-- Raised: 42501 service role required, 22023 invalid_event (bad arguments).
create or replace function public.apply_revenuecat_event(
  p_event_id text,
  p_member uuid,
  p_status text,
  p_period_end timestamptz,
  p_keep_period_end boolean default false,
  p_extend_only boolean default false,
  p_cancel_at_period_end boolean default false,
  p_provider_ref text default null,
  p_amount_cents integer default null,
  p_currency text default null,
  p_note text default null,
  p_event_at timestamptz default null,
  p_ends_now boolean default false
)
returns table (subscription_id uuid, event_id uuid, applied boolean, outcome text)
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_prev_status text;
  v_prev_end timestamptz;
  v_prev_provider text;
  v_prev_event_at timestamptz;
  v_sub_id uuid;
  v_event_id uuid;
  v_new_end timestamptz;
  v_amount integer;
  v_currency text;
  v_skip text;
begin
  if not public.is_privileged_writer() then
    raise exception 'service role required' using errcode = '42501';
  end if;

  if p_event_id is null or length(p_event_id) not between 1 and 200
     or p_member is null
     or p_status is null or p_status not in ('active', 'past_due', 'canceled') then
    raise exception using errcode = '22023', message = 'invalid_event';
  end if;

  if p_period_end is not null
     and (p_period_end <= timestamptz '2020-01-01 00:00:00+00'
          or p_period_end > now() + interval '800 days') then
    raise exception using errcode = '22023', message = 'invalid_event';
  end if;

  -- A timestamp outside sane bounds is treated as absent rather than raised (the
  -- no-timestamp fallback still protects the row).
  if p_event_at is not null
     and (p_event_at <= timestamptz '2020-01-01 00:00:00+00'
          or p_event_at > now() + interval '1 day') then
    p_event_at := null;
  end if;

  -- Out-of-range money is dropped, not raised: the ledger constraints would
  -- otherwise turn a cosmetic field into a failed (and retried) webhook.
  v_currency := case when p_currency ~ '^[A-Z]{3}$' then p_currency end;
  v_amount := case
    when v_currency is not null and p_amount_cents between 0 and 100000000 then p_amount_cents
  end;

  -- Same per-member lock as admin_mark_paid / admin_cancel_subscription, so an
  -- admin action and a webhook for one member serialise.
  perform pg_advisory_xact_lock(hashtext('public.admin_mark_paid'), hashtext(p_member::text));

  select e.id into v_event_id
    from public.subscription_events e
   where e.provider_event_id = p_event_id;
  if v_event_id is not null then
    subscription_id := (select s.id from public.subscriptions s where s.member_id = p_member);
    event_id := v_event_id;
    applied := false;
    outcome := 'duplicate';
    return next;
    return;
  end if;

  if not exists (select 1 from public.profiles p where p.id = p_member and p.role = 'member') then
    applied := false;
    outcome := 'not_a_member';
    return next;
    return;
  end if;

  select s.id, s.status, s.current_period_end, s.provider, s.provider_event_at
    into v_sub_id, v_prev_status, v_prev_end, v_prev_provider, v_prev_event_at
    from public.subscriptions s
   where s.member_id = p_member
   for update;

  v_new_end := case
    when p_keep_period_end and v_prev_end is not null then v_prev_end
    else p_period_end
  end;
  if p_extend_only and v_prev_end is not null and v_prev_provider = 'revenuecat' then
    v_new_end := greatest(v_new_end, v_prev_end);
  end if;

  if v_new_end is null then
    subscription_id := v_sub_id;
    applied := false;
    outcome := 'missing_period';
    return next;
    return;
  end if;

  -- A manually paid period wins: an admin recorded money for it.
  --   * never shortened, by any event;
  --   * while it is still running, a non-activating event (billing issue, cancel,
  --     expiration) does not touch it -- not even its status or provider, which is
  --     how the old guard was bypassed;
  --   * an activating event takes the row over only with a strictly later end.
  if v_prev_provider = 'manual' and (
       v_prev_end > v_new_end
    or (p_extend_only and v_prev_end >= v_new_end)
    or (not p_extend_only and v_prev_end >= now())
  ) then
    v_skip := 'manual_period_kept';
  -- Out of order: something newer already shaped this row.
  elsif p_event_at is not null and v_prev_event_at is not null and p_event_at < v_prev_event_at
        and not (p_extend_only and v_prev_end is not null and v_new_end > v_prev_end) then
    v_skip := 'stale';
  -- No timestamp to order by: a non-activating event may not cut a RevenueCat
  -- period short unless ending access now is the point (refund, transfer away).
  elsif p_event_at is null and not p_extend_only and not p_ends_now
        and v_prev_provider = 'revenuecat' and v_prev_end > v_new_end then
    v_skip := 'stale';
  end if;

  if v_skip is not null then
    insert into public.subscription_events
      (member_id, actor_id, kind, previous_status, new_status,
       previous_period_end, new_period_end, amount_cents, currency, note, provider_event_id)
    values
      (p_member, null, 'webhook', v_prev_status, v_prev_status,
       v_prev_end, v_prev_end, v_amount, v_currency,
       left(coalesce(p_note, 'revenuecat')
            || case v_skip when 'stale' then ' [stale, not applied]' else ' [manual period kept]' end,
            2000),
       p_event_id)
    on conflict (provider_event_id) where provider_event_id is not null do nothing
    returning id into v_event_id;

    subscription_id := v_sub_id;
    event_id := v_event_id;
    applied := false;
    outcome := v_skip;
    return next;
    return;
  end if;

  insert into public.subscriptions as s
    (member_id, status, current_period_end, cancel_at_period_end, provider, provider_ref, provider_event_at)
  values
    (p_member, p_status, v_new_end, p_cancel_at_period_end, 'revenuecat', left(p_provider_ref, 200), p_event_at)
  on conflict (member_id) do update
    set status               = excluded.status,
        current_period_end   = excluded.current_period_end,
        cancel_at_period_end = excluded.cancel_at_period_end,
        provider             = 'revenuecat',
        provider_ref         = coalesce(excluded.provider_ref, s.provider_ref),
        -- greatest() ignores nulls: an untimed event never rewinds the marker.
        provider_event_at    = greatest(s.provider_event_at, excluded.provider_event_at)
  returning s.id into v_sub_id;

  insert into public.subscription_events
    (member_id, actor_id, kind, previous_status, new_status,
     previous_period_end, new_period_end, amount_cents, currency, note, provider_event_id)
  values
    (p_member, null, 'webhook', v_prev_status, p_status,
     v_prev_end, v_new_end, v_amount, v_currency, left(p_note, 2000), p_event_id)
  returning id into v_event_id;

  subscription_id := v_sub_id;
  event_id := v_event_id;
  applied := true;
  outcome := 'applied';
  return next;
end;
$$;

comment on function public.apply_revenuecat_event(text, uuid, text, timestamptz, boolean, boolean, boolean, text, integer, text, text, timestamptz, boolean) is
  'Service-role only (revenuecat-webhook): atomically upsert public.subscriptions (provider=revenuecat) and append one kind=webhook ledger row keyed by provider_event_id. Outcomes: applied / duplicate / not_a_member / manual_period_kept / stale / missing_period. Errors: 42501 service role required, 22023 invalid_event.';

revoke all on function public.apply_revenuecat_event(text, uuid, text, timestamptz, boolean, boolean, boolean, text, integer, text, text, timestamptz, boolean) from public;
