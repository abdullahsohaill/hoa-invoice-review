create extension if not exists pgcrypto;

create table if not exists public.associations (
  hoa_code text primary key,
  association_name text not null,
  city text not null,
  units integer not null check (units > 0),
  streets text,
  manager_approval_limit numeric(12, 2) check (manager_approval_limit is null or manager_approval_limit >= 0)
);

create table if not exists public.vendors (
  canonical_vendor_id text primary key,
  canonical_name text not null,
  insurance_expires date,
  created_at timestamptz not null default now()
);

create table if not exists public.vendor_source_records (
  vendor_id text primary key,
  canonical_vendor_id text not null references public.vendors(canonical_vendor_id) on delete restrict,
  vendor_name text not null,
  trade text not null,
  phone text not null,
  email text not null,
  service_cities text not null,
  insurance_expires date
);
create index if not exists vendor_source_records_canonical_idx on public.vendor_source_records(canonical_vendor_id);

create table if not exists public.work_orders (
  work_order_id text primary key,
  hoa_code text not null references public.associations(hoa_code) on delete restrict,
  vendor_id text not null references public.vendors(canonical_vendor_id) on delete restrict,
  description text not null,
  approved_amount numeric(12, 2) not null check (approved_amount >= 0),
  approved_by text not null,
  status text not null check (lower(status) in ('open', 'completed', 'closed', 'in progress')),
  completed_date date
);

create table if not exists public.reviewers (
  reviewer_id uuid primary key references auth.users(id) on delete cascade,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.invoices (
  invoice_id text primary key,
  source_file text not null unique,
  source_sha256 text not null check (source_sha256 ~ '^[a-f0-9]{64}$'),
  invoice_number text,
  invoice_date date,
  service_date date,
  raw_vendor_name text,
  canonical_vendor_id text references public.vendors(canonical_vendor_id) on delete restrict,
  vendor_phone text,
  vendor_email text,
  bill_to_name text,
  bill_to_hoa_code text references public.associations(hoa_code) on delete restrict,
  work_order_reference text,
  matched_work_order_id text references public.work_orders(work_order_id) on delete restrict,
  stated_total numeric(12, 2) check (stated_total is null or stated_total >= 0),
  recomputed_total numeric(12, 2) check (recomputed_total is null or recomputed_total >= 0),
  approved_amount numeric(12, 2) check (approved_amount is null or approved_amount >= 0),
  extraction_mode text not null check (extraction_mode in ('deterministic_text', 'ai_candidate')),
  extraction_notes jsonb not null default '[]'::jsonb check (jsonb_typeof(extraction_notes) = 'array'),
  suspicious_text text,
  requests_payment_change boolean not null default false,
  raw_text text not null,
  duplicate_of text references public.invoices(invoice_id) on delete restrict,
  automated_decision text not null check (automated_decision in ('approve', 'hold', 'reject')),
  decision_reason text not null,
  generated_at timestamptz not null default now(),
  check (duplicate_of is null or duplicate_of <> invoice_id)
);
create index if not exists invoices_decision_idx on public.invoices(automated_decision, source_file);
create index if not exists invoices_vendor_number_idx on public.invoices(canonical_vendor_id, invoice_number);

create table if not exists public.invoice_line_items (
  invoice_id text not null references public.invoices(invoice_id) on delete cascade,
  line_number smallint not null check (line_number > 0),
  description text not null,
  quantity numeric(12, 3) check (quantity is null or quantity > 0),
  unit_price numeric(12, 2) check (unit_price is null or unit_price >= 0),
  line_amount numeric(12, 2) check (line_amount is null or line_amount >= 0),
  primary key (invoice_id, line_number)
);

create table if not exists public.invoice_rule_results (
  invoice_id text not null references public.invoices(invoice_id) on delete cascade,
  rule_key text not null,
  label text not null,
  status text not null check (status in ('pass', 'fail', 'unknown')),
  reason text not null,
  primary key (invoice_id, rule_key)
);

create table if not exists public.review_actions (
  review_action_id bigint generated always as identity primary key,
  invoice_id text not null references public.invoices(invoice_id) on delete restrict,
  reviewer_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in ('release', 'reject')),
  note text check (note is null or length(note) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists review_actions_invoice_created_idx on public.review_actions(invoice_id, created_at desc, review_action_id desc);

create or replace function public.guard_review_action()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is null or new.reviewer_id <> auth.uid() then
    raise exception 'Reviewer identity must match the authenticated user';
  end if;
  if not exists (
    select 1 from public.reviewers r
    where r.reviewer_id = auth.uid() and r.active
  ) then
    raise exception 'Reviewer is not authorized';
  end if;
  if not exists (
    select 1 from public.invoices i
    where i.invoice_id = new.invoice_id and i.automated_decision = 'hold'
  ) then
    raise exception 'Review actions are only allowed for held invoices';
  end if;
  return new;
end;
$$;

drop trigger if exists review_actions_guard on public.review_actions;
create trigger review_actions_guard before insert on public.review_actions
for each row execute function public.guard_review_action();

create or replace function public.prevent_review_action_mutation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'Review actions are append-only';
end;
$$;
drop trigger if exists review_actions_immutable on public.review_actions;
create trigger review_actions_immutable before update or delete on public.review_actions
for each row execute function public.prevent_review_action_mutation();

alter table public.associations enable row level security;
alter table public.vendors enable row level security;
alter table public.vendor_source_records enable row level security;
alter table public.work_orders enable row level security;
alter table public.reviewers enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_line_items enable row level security;
alter table public.invoice_rule_results enable row level security;
alter table public.review_actions enable row level security;

drop policy if exists "Case data is readable" on public.associations;
create policy "Case data is readable" on public.associations for select to anon, authenticated using (true);
drop policy if exists "Vendor data is readable" on public.vendors;
create policy "Vendor data is readable" on public.vendors for select to anon, authenticated using (true);
drop policy if exists "Vendor source data is readable" on public.vendor_source_records;
create policy "Vendor source data is readable" on public.vendor_source_records for select to anon, authenticated using (true);
drop policy if exists "Work orders are readable" on public.work_orders;
create policy "Work orders are readable" on public.work_orders for select to anon, authenticated using (true);
drop policy if exists "Reviewers can read their own access" on public.reviewers;
create policy "Reviewers can read their own access" on public.reviewers for select to authenticated using (reviewer_id = auth.uid());
drop policy if exists "Invoices are readable" on public.invoices;
create policy "Invoices are readable" on public.invoices for select to anon, authenticated using (true);
drop policy if exists "Invoice lines are readable" on public.invoice_line_items;
create policy "Invoice lines are readable" on public.invoice_line_items for select to anon, authenticated using (true);
drop policy if exists "Rule results are readable" on public.invoice_rule_results;
create policy "Rule results are readable" on public.invoice_rule_results for select to anon, authenticated using (true);
drop policy if exists "Review history is visible to signed-in reviewers" on public.review_actions;
drop policy if exists "Review history is visible to authorized reviewers" on public.review_actions;
create policy "Review history is visible to authorized reviewers" on public.review_actions for select to authenticated using (
  exists (select 1 from public.reviewers r where r.reviewer_id = auth.uid() and r.active)
);
drop policy if exists "Reviewers may append their own held-invoice action" on public.review_actions;
create policy "Reviewers may append their own held-invoice action" on public.review_actions for insert to authenticated with check (
  reviewer_id = auth.uid()
  and exists (select 1 from public.reviewers r where r.reviewer_id = auth.uid() and r.active)
);

revoke insert, update, delete on public.associations, public.vendors, public.vendor_source_records, public.work_orders,
  public.invoices, public.invoice_line_items, public.invoice_rule_results from anon, authenticated;
revoke insert, update, delete on public.reviewers from anon, authenticated;
revoke update, delete on public.review_actions from anon, authenticated;
grant select on public.associations, public.vendors, public.vendor_source_records, public.work_orders,
  public.invoices, public.invoice_line_items, public.invoice_rule_results to anon, authenticated;
grant select on public.reviewers to authenticated;
grant select, insert on public.review_actions to authenticated;
grant usage, select on sequence public.review_actions_review_action_id_seq to authenticated;
grant select, insert, update, delete on public.associations, public.vendors, public.vendor_source_records, public.work_orders,
  public.invoices, public.invoice_line_items, public.invoice_rule_results to service_role;
grant select, insert, update, delete on public.reviewers to service_role;
grant select on public.review_actions to service_role;
grant usage, select on sequence public.review_actions_review_action_id_seq to service_role;
