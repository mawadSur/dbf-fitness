-- ============================================================================
-- 20261012100000_revenuecat_webhook.sql
--
-- RevenueCat in-app subscriptions replace "payments outside the app" (owner
-- decision 2026-10). The revenuecat-webhook Edge Function maps each RevenueCat
-- event to an intended write (supabase/functions/revenuecat-webhook/logic.ts)
-- and persists it with ONE call to public.apply_revenuecat_event(), so the row
-- and its ledger entry land together or not at all.
--
-- Entitlement is unchanged: public.subscription_state_row() (20260919150000)
-- still decides active/grace/expired from public.subscriptions. This migration
-- only adds a second writer of that row (provider = 'revenuecat').
--
-- Adds:
--   * subscription_events.provider_event_id + a unique partial index, so a
--     replayed webhook (RevenueCat retries on any non-2xx, and redelivers on
--     demand) is a no-op instead of a second ledger row.
--   * the append-only trigger now also pins provider_event_id.
--   * public.apply_revenuecat_event(...) -- service-role only.
--
-- Privileges: SECURITY DEFINER, gated INSIDE the body on is_privileged_writer()
-- (42501 for everyone else). `revoke all ... from public` only -- EXECUTE is
-- never revoked from anon/authenticated on this Postgres (SIGSEGV, see
-- 20260919150000's header).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Idempotency key on the ledger
-- ---------------------------------------------------------------------------

alter table public.subscription_events
  add column if not exists provider_event_id text;

alter table public.subscription_events
  drop constraint if exists subscription_events_provider_event_id_bounds;
alter table public.subscription_events
  add constraint subscription_events_provider_event_id_bounds check (
    provider_event_id is null or (length(provider_event_id) between 1 and 200)
  );

comment on column public.subscription_events.provider_event_id is
  'Payment-provider event id (RevenueCat event.id) for kind=webhook rows. Unique when set, which makes webhook replays no-ops.';

create unique index if not exists subscription_events_provider_event_id_key
  on public.subscription_events (provider_event_id)
  where provider_event_id is not null;

-- Same guard as 20260921130000, plus provider_event_id in the list of columns
-- the actor-cleanup UPDATE must leave untouched. Without it that one permitted
-- UPDATE could rewrite the idempotency key.
create or replace function public.subscription_events_append_only()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.profiles p where p.id = old.member_id) then
      return old;
    end if;
  elsif tg_op = 'UPDATE' then
    if old.actor_id is not null
       and new.actor_id is null
       and not exists (select 1 from public.profiles p where p.id = old.actor_id)
       and new.id = old.id
       and new.member_id = old.member_id
       and new.kind = old.kind
       and new.created_at = old.created_at
       and new.previous_status is not distinct from old.previous_status
       and new.new_status is not distinct from old.new_status
       and new.previous_period_end is not distinct from old.previous_period_end
       and new.new_period_end is not distinct from old.new_period_end
       and new.amount_cents is not distinct from old.amount_cents
       and new.currency is not distinct from old.currency
       and new.note is not distinct from old.note
       and new.provider_event_id is not distinct from old.provider_event_id
    then
      return new;
    end if;
  end if;

  raise exception using
    errcode = '42501',
    message = 'subscription_events_append_only',
    detail  = format('%s on public.subscription_events is not permitted; the ledger is append-only.', tg_op);
end;
$$;

revoke all on function public.subscription_events_append_only() from public;

-- ---------------------------------------------------------------------------
-- 2. apply_revenuecat_event
-- ---------------------------------------------------------------------------

-- Parameters are the pre-mapped write from logic.ts planEvent():
--   p_status              'active' | 'past_due' | 'canceled'
--   p_period_end          the new current_period_end (may be null with p_keep_period_end)
--   p_keep_period_end     keep the existing row's end when there is one (BILLING_ISSUE)
--   p_extend_only         never move the end backwards (activating events out of order)
--   p_cancel_at_period_end
--
-- Outcomes (never raised, so the webhook can answer 200 and RevenueCat does not
-- retry-storm on something a retry cannot fix):
--   applied            row upserted (provider='revenuecat') + one 'webhook' ledger row
--   duplicate          p_event_id already in the ledger; nothing written
--   not_a_member       no profile, or the profile is a coach/admin; nothing written
--   manual_period_kept the row was paid manually up to a LATER date than this event
--                      would leave it at: the row is untouched, the event is still
--                      ledgered (so the replay guard and the audit trail hold)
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
  p_note text default null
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
  v_sub_id uuid;
  v_event_id uuid;
  v_new_end timestamptz;
  v_amount integer;
  v_currency text;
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

  select s.id, s.status, s.current_period_end, s.provider
    into v_sub_id, v_prev_status, v_prev_end, v_prev_provider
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

  -- Never shorten a manually paid period: an admin recorded money for it.
  if v_prev_provider = 'manual' and v_prev_end > v_new_end then
    insert into public.subscription_events
      (member_id, actor_id, kind, previous_status, new_status,
       previous_period_end, new_period_end, amount_cents, currency, note, provider_event_id)
    values
      (p_member, null, 'webhook', v_prev_status, v_prev_status,
       v_prev_end, v_prev_end, v_amount, v_currency,
       left(coalesce(p_note, 'revenuecat') || ' [manual period kept]', 2000), p_event_id)
    on conflict (provider_event_id) where provider_event_id is not null do nothing
    returning id into v_event_id;

    subscription_id := v_sub_id;
    event_id := v_event_id;
    applied := false;
    outcome := 'manual_period_kept';
    return next;
    return;
  end if;

  insert into public.subscriptions as s
    (member_id, status, current_period_end, cancel_at_period_end, provider, provider_ref)
  values
    (p_member, p_status, v_new_end, p_cancel_at_period_end, 'revenuecat', left(p_provider_ref, 200))
  on conflict (member_id) do update
    set status               = excluded.status,
        current_period_end   = excluded.current_period_end,
        cancel_at_period_end = excluded.cancel_at_period_end,
        provider             = 'revenuecat',
        provider_ref         = coalesce(excluded.provider_ref, s.provider_ref)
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

comment on function public.apply_revenuecat_event(text, uuid, text, timestamptz, boolean, boolean, boolean, text, integer, text, text) is
  'Service-role only (revenuecat-webhook): atomically upsert public.subscriptions (provider=revenuecat) and append one kind=webhook ledger row keyed by provider_event_id. Outcomes: applied / duplicate / not_a_member / manual_period_kept / missing_period. Errors: 42501 service role required, 22023 invalid_event.';

revoke all on function public.apply_revenuecat_event(text, uuid, text, timestamptz, boolean, boolean, boolean, text, integer, text, text) from public;
