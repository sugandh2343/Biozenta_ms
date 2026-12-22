alter table workflows add column if not exists revision integer not null default 1;
alter table workflow_runs add column if not exists revision integer not null default 1;
alter table organizations add column if not exists peer_review boolean not null default false;
create table if not exists workflow_versions(
 workflow int references workflows, revision int, tenant uuid not null, label text not null,segment int references segments,delay_minutes int not null,action text not null,value text not null,steps jsonb not null, published timestamptz default now(), primary key(workflow,revision));
insert into workflow_versions(workflow,revision,tenant,label,segment,delay_minutes,action,value,steps)
select id,revision,tenant,label,segment,delay_minutes,action,value,steps from workflows on conflict do nothing;
create or replace function record_workflow_version() returns trigger language plpgsql as $$
begin
insert into workflow_versions(workflow,revision,tenant,label,segment,delay_minutes,action,value,steps)
values(new.id,new.revision,new.tenant,new.label,new.segment,new.delay_minutes,new.action,new.value,new.steps);
return new;
end $$;
create or replace trigger workflow_version after insert or update of revision on workflows for each row execute function record_workflow_version();
create or replace function enroll_created_contact() returns trigger language plpgsql as $$
begin
insert into workflow_runs(tenant,workflow,contact,due,revision)
select new.tenant,w.id,new.id,now()+w.delay_minutes*interval '1 minute',w.revision
from workflows w where w.tenant=new.tenant and enabled and
(w.segment is null or exists(select 1 from segment_matches m where m.tenant=w.tenant and m.segment=w.segment and m.contact=new.id))
on conflict do nothing;
return new;
end $$;
create or replace trigger enroll_created after insert on contacts for each row execute function enroll_created_contact();