begin;

select plan(16);

insert into auth.users (id, aud, role, email)
values
  ('10000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'active@example.test'),
  ('10000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'not-allowed@example.test'),
  ('10000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'inactive@example.test');

insert into public.reviewers (reviewer_id, active)
values
  ('10000000-0000-4000-8000-000000000001', true),
  ('10000000-0000-4000-8000-000000000003', false);

insert into public.invoices (
  invoice_id,
  source_file,
  source_sha256,
  extraction_mode,
  raw_text,
  automated_decision,
  decision_reason
)
values
  ('inv_90', 'review-access-held.pdf', repeat('a', 64), 'deterministic_text', '', 'hold', 'Test hold'),
  ('inv_91', 'review-access-approved.pdf', repeat('b', 64), 'deterministic_text', '', 'approve', 'Test approval');

set local role anon;
select is((select count(*) from public.invoices where invoice_id in ('inv_90', 'inv_91')), 2::bigint, 'the read-only sample queue is available to anonymous users');
select throws_ok(
  $$insert into public.review_actions (invoice_id, reviewer_id, action) values ('inv_90', '10000000-0000-4000-8000-000000000002', 'release')$$,
  'P0001', 'Reviewer identity must match the authenticated user', 'anonymous users cannot record review actions'
);

reset role;
alter table public.review_actions disable trigger review_actions_guard;
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
select is((select count(*) from public.review_actions), 0::bigint, 'a signed-in account outside the allowlist cannot read review history');
select throws_ok(
  $$insert into public.review_actions (invoice_id, reviewer_id, action) values ('inv_90', '10000000-0000-4000-8000-000000000002', 'release')$$,
  '42501', null, 'row-level security denies an account outside the allowlist'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', true);
select throws_ok(
  $$insert into public.review_actions (invoice_id, reviewer_id, action) values ('inv_90', '10000000-0000-4000-8000-000000000003', 'reject')$$,
  '42501', null, 'row-level security denies a reviewer whose access was disabled'
);

reset role;
alter table public.review_actions enable trigger review_actions_guard;
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select lives_ok(
  $$insert into public.review_actions (invoice_id, reviewer_id, action, note) values ('inv_90', '10000000-0000-4000-8000-000000000001', 'release', 'Verified against the work order')$$,
  'an active allowlisted reviewer can record an action for a held invoice'
);
select is((select count(*) from public.review_actions), 1::bigint, 'the authorized action is visible to its reviewer');
select throws_ok(
  $$insert into public.review_actions (invoice_id, reviewer_id, action) values ('inv_90', '10000000-0000-4000-8000-000000000002', 'reject')$$,
  'P0001', 'Reviewer identity must match the authenticated user', 'a reviewer cannot attribute an action to another user'
);
select throws_ok(
  $$insert into public.review_actions (invoice_id, reviewer_id, action) values ('inv_91', '10000000-0000-4000-8000-000000000001', 'reject')$$,
  'P0001', 'Review actions are only allowed for held invoices', 'an approved invoice cannot receive a review action'
);
select throws_ok(
  $$update public.review_actions set note = 'changed' where invoice_id = 'inv_90'$$,
  '42501', 'permission denied for table review_actions', 'reviewers cannot edit actions through table grants'
);
select throws_ok(
  $$delete from public.review_actions where invoice_id = 'inv_90'$$,
  '42501', 'permission denied for table review_actions', 'reviewers cannot delete actions through table grants'
);

select throws_ok(
  $$insert into public.review_actions (invoice_id, reviewer_id, action) values ('inv_90', '10000000-0000-4000-8000-000000000001', 'reject')$$,
  '23505', null, 'a resolved hold cannot receive a conflicting decision'
);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
select is((select count(*) from public.review_actions where invoice_id = 'inv_90'), 0::bigint, 'an unlisted account cannot see an existing review');
reset role;
select throws_ok(
  $$update public.review_actions set note = 'changed' where invoice_id = 'inv_90'$$,
  'P0001', 'Review actions are append-only', 'the immutability trigger rejects edits even for the table owner'
);
select throws_ok(
  $$delete from public.review_actions where invoice_id = 'inv_90'$$,
  'P0001', 'Review actions are append-only', 'the immutability trigger rejects deletes even for the table owner'
);
select is((select count(*) from public.review_actions), 1::bigint, 'the original audit event remains after rejected mutations');

select * from finish();
rollback;
