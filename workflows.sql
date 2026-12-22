create table if not exists workflows(
 id serial primary key,tenant uuid not null,label text not null,segment int references segments,
 delay_minutes int not null check(delay_minutes between 0 and 525600),
 action text not null check(action in ('tag','task')),value text not null,
 enabled boolean not null default true,created_at timestamptz default now(),unique(tenant,label));
create table if not exists workflow_runs(
 id serial primary key,tenant uuid not null,workflow int references workflows,contact int references contacts,
 due timestamptz not null,state text not null default 'waiting',finished timestamptz,unique(workflow,contact));
create index if not exists runs_due on workflow_runs(due) where state='waiting';
create table if not exists followups(
 id serial primary key,tenant uuid not null,contact int references contacts,run int unique references workflow_runs,
 title text not null,stage text not null default 'New',created_at timestamptz default now(),owner int references users,due timestamptz);
create or replace function enroll_created_contact() returns trigger language plpgsql as $$
begin
insert into workflow_runs(tenant,workflow,contact,due)
select new.tenant,w.id,new.id,now()+w.delay_minutes*interval '1 minute'
from workflows w where w.tenant=new.tenant and enabled and
(w.segment is null or exists(select 1 from segment_matches m where m.tenant=w.tenant and m.segment=w.segment and m.contact=new.id))
on conflict do nothing;
return new;
end $$;
create or replace trigger enroll_created after insert on contacts for each row execute function enroll_created_contact();