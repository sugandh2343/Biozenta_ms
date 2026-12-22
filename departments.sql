create table if not exists departments(tenant uuid not null,label text not null,scope text not null check(scope in ('standard','audience','reports')),primary key(tenant,label));
alter table users add column if not exists department text;
