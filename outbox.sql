create table if not exists deliveries(
id uuid primary key default gen_random_uuid(),tenant uuid not null,draft integer references drafts,contact integer references contacts,
subject text not null,body text not null,status text default 'queued',token uuid unique default gen_random_uuid(),unique(draft,contact));
