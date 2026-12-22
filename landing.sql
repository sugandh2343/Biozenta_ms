alter table lead_forms add column if not exists blocks jsonb,add column if not exists questions jsonb not null default '[]';
alter table submissions add column if not exists answers jsonb not null default '[]';
