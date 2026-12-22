alter table drafts add column if not exists paused boolean default false;
alter table drafts add column if not exists approved_by integer references users;
alter table drafts add column if not exists approved_at timestamptz;
alter table deliveries add column if not exists attempts integer default 0;
alter table deliveries add column if not exists due timestamptz default now();
alter table deliveries add column if not exists sender text;
alter table deliveries add column if not exists recipient text;
alter table deliveries add column if not exists reason text;
alter table deliveries add column if not exists processed timestamptz;
update deliveries set status='excluded', reason='Legacy queue requires reapproval' where status='queued' and sender is null;
create index if not exists pending_mail on deliveries(due) where status='queued';

alter table drafts add column if not exists revision integer not null default 1;
alter table drafts add column if not exists segment_id integer references segments;
create or replace view campaign_targets as
select d.tenant,d.id draft,c.id contact,c.email,c.name,c.proof from drafts d
join contacts c on c.tenant=d.tenant
left join segments s on s.id=d.segment_id and s.tenant=d.tenant
where not c.blocked and c.proof<>'' and (
(d.segment_id is null and c.bucket=d.bucket) or
(s.id is not null and (s.bucket='' or s.bucket=c.bucket) and (s.domain='' or split_part(c.email,'@',2)=s.domain)));

alter table drafts add column if not exists scheduled_at timestamptz;
create table if not exists templates(id serial primary key,tenant uuid not null,label text not null,subject text not null,body text not null,created timestamptz default now(),actor integer references users);

create table if not exists provider_events(tenant uuid not null, event_id text not null,delivery uuid references deliveries,kind text not null,received_at timestamptz default now(),primary key(tenant,event_id));
create index if not exists provider_delivery on provider_events(delivery,kind);
