alter table catalog add column if not exists erp_revision bigint;
create table if not exists operator_events(id bigserial primary key,tenant uuid not null references organizations,received integer not null,changed integer not null,created timestamptz default now());
