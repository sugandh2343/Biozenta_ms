alter table drafts add column if not exists blocks jsonb;
alter table templates add column if not exists blocks jsonb;
alter table deliveries add column if not exists blocks jsonb;