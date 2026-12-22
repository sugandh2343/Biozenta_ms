alter table workflows add column if not exists graph jsonb;
alter table workflow_versions add column if not exists graph jsonb;
create or replace function record_workflow_version() returns trigger language plpgsql as $$
begin
insert into workflow_versions(workflow,revision,tenant,label,segment,delay_minutes,action,value,steps,graph)
values(new.id,new.revision,new.tenant,new.label,new.segment,new.delay_minutes,new.action,new.value,new.steps,new.graph);
return new;
end $$;
