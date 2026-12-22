alter table drafts add column if not exists alternative text;
alter table deliveries add column if not exists variant text not null default 'Standard';