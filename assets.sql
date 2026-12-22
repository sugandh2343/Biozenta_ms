create table if not exists marketing_assets(
 id serial primary key,tenant uuid not null,title text not null,url text not null,
 category text not null,status text not null default 'pending' check(status in ('pending','approved','changes')),
 requester int not null references users,reviewer int references users,comment text,
 created timestamptz not null default now(),decided timestamptz
);
