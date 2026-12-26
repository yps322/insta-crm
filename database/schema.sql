-- InsureFlow schema for PostgreSQL 15 or newer.
-- Works on an empty database AND on one that already has these tables. Safe to run again.
-- Run as the database owner (e.g. postgres). Everything happens in one transaction:
-- if any step fails, nothing is changed. Take a backup first if the database holds real data.

begin;

create or replace function public.current_agent() returns uuid language sql stable as $$
  select nullif(current_setting('app.agent_id', true), '')::uuid
$$;

-- ---------- tables (skipped if you already have them) ----------
create table if not exists public.profiles (
  id uuid primary key, email text, password_hash text, full_name text, phone text, created_at timestamptz);
create table if not exists public.leads (
  id uuid primary key, agent_id uuid, name text, phone text, email text, city text, product text, source text,
  stage text, expected_premium numeric(12,2), next_followup date, notes text, whatsapp_opt_in boolean,
  created_at timestamptz);
create table if not exists public.clients (
  id uuid primary key, agent_id uuid, lead_id uuid, name text, phone text, email text, city text,
  date_of_birth date, notes text, whatsapp_opt_in boolean, created_at timestamptz);
create table if not exists public.policies (
  id uuid primary key, agent_id uuid, client_id uuid, insurer text, plan_name text, policy_number text,
  product text, sum_assured numeric(14,2), premium_amount numeric(12,2), frequency text,
  first_due_date date, anchor_no int, premium_end_date date, grace_days int, status text,
  created_at timestamptz);
create table if not exists public.premiums (
  id uuid primary key, agent_id uuid, policy_id uuid, installment_no int, due_date date,
  amount numeric(12,2), status text, paid_on date, payment_mode text, receipt_ref text);
create table if not exists public.activities (
  id uuid primary key, agent_id uuid, lead_id uuid, kind text, body text, created_at timestamptz);
create table if not exists public.message_templates (
  id uuid primary key, agent_id uuid, title text, body text, meta_template_name text,
  meta_language text, meta_params text);
create table if not exists public.messages (
  id uuid primary key, agent_id uuid, lead_id uuid, client_id uuid, phone text, body text, channel text,
  status text, provider_id text, error text, created_at timestamptz);

alter table public.profiles add column if not exists token_version int;  -- used to sign agents out

-- ---------- remove old links and access rules; they are recreated below ----------
do $$
declare r record;
begin
  for r in select conrelid::regclass as tbl, conname from pg_constraint
            where contype = 'f' and connamespace = 'public'::regnamespace
              and conrelid::regclass::text in ('leads','clients','policies','premiums','activities',
                    'message_templates','messages','profiles') loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
  for r in select tablename, policyname from pg_policies where schemaname = 'public'
              and tablename in ('leads','clients','policies','premiums','activities',
                    'message_templates','messages','profiles') loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- ---------- tidy existing rows so they pass the rules ----------
update public.profiles set email = lower(trim(email));
update public.leads set product = lower(product), stage = lower(stage);
update public.policies set product = lower(product), frequency = lower(frequency), status = lower(status);
update public.premiums set status = lower(status);

-- the app stores numbers as +91XXXXXXXXXX
do $$
declare t text;
begin
  foreach t in array array['leads','clients'] loop
    execute format($q$
      update public.%I set phone = case
        when regexp_replace(phone, '\D', '', 'g') ~ '^0?[6-9]\d{9}$'
          then '+91' || right(regexp_replace(phone, '\D', '', 'g'), 10)
        else '+' || regexp_replace(phone, '\D', '', 'g') end
      where phone !~ '^\+\d+$' and regexp_replace(phone, '\D', '', 'g') ~ '^(0?[6-9]\d{9}|91\d{10})$'
    $q$, t);
  end loop;
end $$;

-- ---------- defaults and required columns ----------
do $$
declare r record;
begin
  for r in select * from (values
    ('profiles','token_version','1'), ('profiles','full_name',$d$''$d$), ('profiles','phone',$d$''$d$),
    ('profiles','created_at','now()'),
    ('leads','product',$d$'life'$d$), ('leads','stage',$d$'new'$d$), ('leads','whatsapp_opt_in','false'),
    ('leads','created_at','now()'),
    ('clients','whatsapp_opt_in','false'), ('clients','created_at','now()'),
    ('policies','product',$d$'life'$d$), ('policies','status',$d$'active'$d$), ('policies','anchor_no','1'),
    ('policies','created_at','now()'),
    ('premiums','status',$d$'pending'$d$),
    ('activities','kind',$d$'note'$d$), ('activities','created_at','now()'),
    ('messages','created_at','now()')
  ) as v(tbl, col, def) loop
    execute format('alter table public.%I alter column %I set default %s', r.tbl, r.col, r.def);
    execute format('update public.%I set %I = default where %I is null', r.tbl, r.col, r.col);
    execute format('alter table public.%I alter column %I set not null', r.tbl, r.col);
  end loop;

  for r in select unnest(array['profiles','leads','clients','policies','premiums','activities',
                               'message_templates','messages']) as tbl loop
    execute format('alter table public.%I alter column id set default gen_random_uuid()', r.tbl);
    if not exists (select 1 from pg_constraint where conrelid = ('public.' || r.tbl)::regclass and contype = 'p') then
      execute format('alter table public.%I add primary key (id)', r.tbl);
    end if;
    if r.tbl <> 'profiles' then
      execute format('alter table public.%I alter column agent_id set default public.current_agent()', r.tbl);
      execute format('alter table public.%I alter column agent_id set not null', r.tbl);
    end if;
  end loop;

  alter table public.message_templates alter column meta_language set default 'en';

  for r in select * from (values
    ('profiles','email'), ('profiles','password_hash'),
    ('leads','name'), ('leads','phone'),
    ('clients','name'), ('clients','phone'),
    ('policies','client_id'), ('policies','insurer'), ('policies','plan_name'), ('policies','policy_number'),
    ('policies','premium_amount'), ('policies','frequency'), ('policies','first_due_date'),
    ('premiums','policy_id'), ('premiums','installment_no'), ('premiums','due_date'), ('premiums','amount'),
    ('activities','lead_id'), ('activities','body'),
    ('message_templates','title'), ('message_templates','body'),
    ('messages','phone'), ('messages','body'), ('messages','channel'), ('messages','status')
  ) as v(tbl, col) loop
    execute format('alter table public.%I alter column %I set not null', r.tbl, r.col);
  end loop;
end $$;

-- ---------- rules and links ----------
do $$
declare r record;
begin
  -- "u" = unique, "c" = check. Named if_* so a rerun can tell they exist.
  for r in select * from (values
    ('profiles','if_profiles_email','unique (email)'),
    ('leads','if_leads_agent','unique (id, agent_id)'),
    ('leads','if_leads_product',$d$check (product in ('life','term','health','motor','investment','other'))$d$),
    ('leads','if_leads_stage',$d$check (stage in ('new','contacted','meeting','proposal','documents','won','lost'))$d$),
    ('leads','if_leads_premium','check (expected_premium >= 0)'),
    ('clients','if_clients_agent','unique (id, agent_id)'),
    ('clients','if_clients_lead','unique (lead_id)'),
    ('policies','if_policies_agent','unique (id, agent_id)'),
    ('policies','if_policies_number','unique (agent_id, insurer, policy_number)'),
    ('policies','if_policies_product',$d$check (product in ('life','term','health','motor','investment','other'))$d$),
    ('policies','if_policies_amount','check (premium_amount > 0 and sum_assured >= 0)'),
    ('policies','if_policies_frequency',$d$check (frequency in ('monthly','quarterly','half_yearly','yearly','single'))$d$),
    ('policies','if_policies_grace','check (grace_days between 0 and 90)'),
    ('policies','if_policies_status',$d$check (status in ('active','lapsed','matured','surrendered','cancelled'))$d$),
    ('premiums','if_premiums_installment','unique (policy_id, installment_no)'),
    ('premiums','if_premiums_values',$d$check (amount > 0 and status in ('pending','paid'))$d$),
    ('activities','if_activities_kind',$d$check (kind in ('note','call','meeting','whatsapp','stage'))$d$),
    ('messages','if_messages_values',$d$check (channel in ('link','cloud_api') and status in ('opened','accepted','failed'))$d$)
  ) as v(tbl, name, def) loop
    if not exists (select 1 from pg_constraint where conrelid = ('public.' || r.tbl)::regclass and conname = r.name) then
      execute format('alter table public.%I add constraint %I %s', r.tbl, r.name, r.def);
    end if;
  end loop;

  for r in select unnest(array['leads','clients','policies','premiums','activities',
                               'message_templates','messages']) as tbl loop
    execute format('alter table public.%I add foreign key (agent_id) references public.profiles(id) on delete cascade', r.tbl);
  end loop;
end $$;

-- composite keys stop one agent linking to another agent's records
alter table public.clients add foreign key (lead_id, agent_id) references public.leads(id, agent_id) on delete set null (lead_id);
alter table public.policies add foreign key (client_id, agent_id) references public.clients(id, agent_id) on delete cascade;
alter table public.premiums add foreign key (policy_id, agent_id) references public.policies(id, agent_id) on delete cascade;
alter table public.activities add foreign key (lead_id, agent_id) references public.leads(id, agent_id) on delete cascade;
alter table public.messages add foreign key (lead_id, agent_id) references public.leads(id, agent_id) on delete set null (lead_id);
alter table public.messages add foreign key (client_id, agent_id) references public.clients(id, agent_id) on delete set null (client_id);

create index if not exists leads_followup on public.leads (agent_id, next_followup);
create index if not exists premiums_due on public.premiums (agent_id, status, due_date);
create index if not exists clients_name on public.clients (agent_id, name);
create index if not exists activities_lead on public.activities (lead_id, created_at desc);
create index if not exists messages_recent on public.messages (agent_id, created_at desc);

-- ---------- business rules ----------
create or replace function public.months_in(freq text) returns int language sql immutable as $$
  select case freq when 'monthly' then 1 when 'quarterly' then 3
                   when 'half_yearly' then 6 when 'yearly' then 12 else 0 end
$$;

create or replace function public.policy_defaults() returns trigger language plpgsql as $$
begin
  if new.grace_days is null then
    -- motor cover ends on expiry, so no default grace
    new.grace_days := case when new.product = 'motor' then 0
                           when new.frequency = 'monthly' then 15 else 30 end;
  end if;
  return new;
end $$;
drop trigger if exists policy_defaults on public.policies;
create trigger policy_defaults before insert or update on public.policies
  for each row execute function public.policy_defaults();

create or replace function public.policy_first_premium() returns trigger language plpgsql as $$
begin
  insert into public.premiums (agent_id, policy_id, installment_no, due_date, amount)
  values (new.agent_id, new.id, 1, new.first_due_date, new.premium_amount);
  return new;
end $$;
drop trigger if exists policy_first_premium on public.policies;
create trigger policy_first_premium after insert on public.policies
  for each row execute function public.policy_first_premium();

-- editing amount or next due date on a policy updates the unpaid installment
create or replace function public.policy_sync() returns trigger language plpgsql as $$
declare pending_no int;
begin
  select installment_no into pending_no from public.premiums
   where policy_id = new.id and status = 'pending';
  if pending_no is null then return new; end if;
  if new.premium_amount <> old.premium_amount then
    update public.premiums set amount = new.premium_amount
     where policy_id = new.id and status = 'pending';
  end if;
  if new.first_due_date <> old.first_due_date then
    update public.premiums set due_date = new.first_due_date
     where policy_id = new.id and status = 'pending';
    update public.policies set anchor_no = pending_no where id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists policy_sync on public.policies;
create trigger policy_sync after update of premium_amount, first_due_date on public.policies
  for each row execute function public.policy_sync();

-- mark paid and create the next installment in one transaction
create or replace function public.pay_premium(p_id uuid, p_paid_on date, p_mode text, p_ref text)
returns public.premiums language plpgsql security invoker set search_path = public as $$
declare pr premiums; po policies; next_due date;
begin
  select * into pr from premiums where id = p_id for update;
  if not found then raise exception 'Premium not found'; end if;
  if pr.status = 'paid' then raise exception 'Premium is already marked paid'; end if;
  update premiums set status = 'paid', paid_on = p_paid_on, payment_mode = p_mode, receipt_ref = p_ref
   where id = p_id returning * into pr;

  select * into po from policies where id = pr.policy_id;
  if po.frequency <> 'single' and po.status in ('active','lapsed') then
    -- counted from the anchor so 31 Jan -> 28 Feb -> 31 Mar does not drift
    next_due := (po.first_due_date + make_interval(
                   months => (pr.installment_no + 1 - po.anchor_no) * months_in(po.frequency)))::date;
    if po.premium_end_date is null or next_due <= po.premium_end_date then
      insert into premiums (agent_id, policy_id, installment_no, due_date, amount)
      values (po.agent_id, po.id, pr.installment_no + 1, next_due, po.premium_amount)
      on conflict (policy_id, installment_no) do nothing;
    end if;
    if po.status = 'lapsed' then update policies set status = 'active' where id = po.id; end if;
  end if;
  return pr;
end $$;

create or replace function public.convert_lead(p_lead uuid)
returns public.clients language plpgsql security invoker set search_path = public as $$
declare l leads; c clients;
begin
  select * into l from leads where id = p_lead for update;
  if not found then raise exception 'Lead not found'; end if;
  select * into c from clients where lead_id = p_lead;
  if not found then
    insert into clients (agent_id, lead_id, name, phone, email, city, notes, whatsapp_opt_in)
    values (l.agent_id, l.id, l.name, l.phone, l.email, l.city, l.notes, l.whatsapp_opt_in)
    returning * into c;
  end if;
  update leads set stage = 'won', next_followup = null where id = p_lead;
  return c;
end $$;

create or replace function public.log_stage_change() returns trigger language plpgsql as $$
begin
  if new.stage is distinct from old.stage then
    insert into public.activities (agent_id, lead_id, kind, body)
    values (new.agent_id, new.id, 'stage', 'Stage changed: ' || old.stage || ' → ' || new.stage);
  end if;
  return new;
end $$;
drop trigger if exists log_stage_change on public.leads;
create trigger log_stage_change after update of stage on public.leads
  for each row execute function public.log_stage_change();

-- starter templates for every new agent
create or replace function public.handle_new_agent() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into message_templates (agent_id, title, body) values
    (new.id, 'Lead follow-up', 'Namaste {name}, this is {agent_name}, your insurance advisor. Following up on our discussion. When would be a good time to talk?'),
    (new.id, 'Premium reminder', 'Dear {name}, the premium of {amount} for your {insurer} policy {policy_number} ({plan}) is due on {due_date}. Kindly pay on time to keep your cover active. - {agent_name} {agent_phone}'),
    (new.id, 'Premium overdue', 'Dear {name}, the premium of {amount} for policy {policy_number} was due on {due_date}. Last date without a break in cover: {grace_date}. Please pay at the earliest, or call me if that date has passed. - {agent_name} {agent_phone}'),
    (new.id, 'Premium reminder (Hindi)', 'नमस्ते {name} जी, आपकी {insurer} पॉलिसी {policy_number} का प्रीमियम {amount} दिनांक {due_date} को देय है। कृपया समय पर भुगतान करें। - {agent_name} {agent_phone}'),
    (new.id, 'Birthday wish', 'Happy Birthday {name}! Wishing you good health and happiness. - {agent_name}');
  return new;
end $$;
drop trigger if exists on_agent_created on public.profiles;
create trigger on_agent_created after insert on public.profiles
  for each row execute function public.handle_new_agent();

-- ---------- fill gaps in existing data ----------
-- policies with no premium rows would never show up as due
insert into public.premiums (agent_id, policy_id, installment_no, due_date, amount)
select agent_id, id, 1, first_due_date, premium_amount from public.policies p
 where not exists (select 1 from public.premiums x where x.policy_id = p.id);
update public.policies set grace_days = case when product = 'motor' then 0
       when frequency = 'monthly' then 15 else 30 end where grace_days is null;

-- starter templates for agents who have none
insert into public.message_templates (agent_id, title, body)
select p.id, v.title, v.body from public.profiles p cross join lateral (values
    (p.id, 'Lead follow-up', 'Namaste {name}, this is {agent_name}, your insurance advisor. Following up on our discussion. When would be a good time to talk?'),
    (p.id, 'Premium reminder', 'Dear {name}, the premium of {amount} for your {insurer} policy {policy_number} ({plan}) is due on {due_date}. Kindly pay on time to keep your cover active. - {agent_name} {agent_phone}'),
    (p.id, 'Premium overdue', 'Dear {name}, the premium of {amount} for policy {policy_number} was due on {due_date}. Last date without a break in cover: {grace_date}. Please pay at the earliest, or call me if that date has passed. - {agent_name} {agent_phone}'),
    (p.id, 'Premium reminder (Hindi)', 'नमस्ते {name} जी, आपकी {insurer} पॉलिसी {policy_number} का प्रीमियम {amount} दिनांक {due_date} को देय है। कृपया समय पर भुगतान करें। - {agent_name} {agent_phone}'),
    (p.id, 'Birthday wish', 'Happy Birthday {name}! Wishing you good health and happiness. - {agent_name}')
) as v(agent_id, title, body)
 where not exists (select 1 from public.message_templates t where t.agent_id = p.id);

-- ---------- login and registration (the only access that works before sign-in) ----------
create or replace function public.find_login(p_email text)
returns table (id uuid, password_hash text, token_version int)
language sql stable security definer set search_path = public as $$
  select id, password_hash, token_version from profiles where email = lower(p_email)
$$;

create or replace function public.register_agent(p_email text, p_hash text, p_name text, p_phone text)
returns uuid language sql security definer set search_path = public as $$
  insert into profiles (email, password_hash, full_name, phone)
  values (lower(p_email), p_hash, p_name, p_phone) returning id
$$;

-- ---------- security: every agent sees only their own rows ----------
-- The backend connects as insureflow_app, which is bound by these rules.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'insureflow_app') then
    create role insureflow_app;
  end if;
end $$;

alter table public.profiles enable row level security;
create policy own_account on public.profiles for all to insureflow_app
  using (id = public.current_agent()) with check (id = public.current_agent());

do $$
declare t text;
begin
  foreach t in array array['leads','clients','policies','premiums','activities','message_templates','messages'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy own_rows on public.%I for all to insureflow_app
                    using (agent_id = public.current_agent()) with check (agent_id = public.current_agent())', t);
  end loop;
end $$;

revoke all on public.profiles, public.leads, public.clients, public.policies, public.premiums,
  public.activities, public.message_templates, public.messages from public;
revoke execute on function public.find_login(text), public.register_agent(text, text, text, text) from public;
grant usage on schema public to insureflow_app;
grant select on public.profiles to insureflow_app;
grant update (full_name, phone) on public.profiles to insureflow_app;
grant select, insert, update, delete on public.leads, public.clients, public.policies,
  public.premiums, public.activities, public.message_templates, public.messages to insureflow_app;
grant execute on function public.current_agent(), public.find_login(text), public.register_agent(text, text, text, text),
  public.pay_premium(uuid, date, text, text), public.convert_lead(uuid), public.months_in(text) to insureflow_app;

commit;
