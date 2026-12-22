create table if not exists business_accounts(
 id serial primary key,tenant uuid not null,kind text not null check(kind in ('distributor','customer','institution')),
 name text not null,territory text not null default '',created timestamptz default now(),unique(tenant,kind,name)
);
create table if not exists calendar_events(
 id serial primary key,tenant uuid not null,title text not null,starts timestamptz not null,created_by int references users
);
