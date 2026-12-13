-- The first release or rejection resolves the hold. A unique index also
-- serializes competing reviewers. Existing audit records are never rewritten.
create unique index if not exists review_actions_one_resolution
  on public.review_actions (invoice_id);
