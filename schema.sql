create table if not exists users(id serial primary key,tenant uuid not null default gen_random_uuid(),email text unique not null,secret text not null,role text not null default 'admin');
create table if not exists sessions(hash text primary key,actor int references users,expires timestamptz not null);
create table if not exists audit(id serial primary key,actor int references users,action text not null,created timestamptz default now());
create table if not exists contacts(id serial primary key,tenant uuid not null,email text not null,name text,bucket text,proof text,blocked boolean default false,unique(tenant,email));
create table if not exists drafts(id serial primary key,tenant uuid not null,subject text not null,body text not null,bucket text not null);
create table if not exists segments(id serial primary key,tenant uuid not null,label text not null,bucket text not null,domain text not null,unique(tenant,label));

create table if not exists organizations(tenant uuid primary key, name text not null default 'My organization');
alter table users add column if not exists mfa text,add column if not exists pending text,add column if not exists pending_until timestamptz,add column if not exists last_step bigint default 0,add column if not exists recovery text;
