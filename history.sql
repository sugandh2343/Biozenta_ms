create table if not exists consent_history(id bigserial primary key,tenant uuid not null,contact integer references contacts,proof text,blocked boolean,created timestamptz default now());
create or replace function track_consent() returns trigger language plpgsql as $$
begin
if TG_OP='INSERT' or old.proof is distinct from new.proof or old.blocked is distinct from new.blocked then
 insert into consent_history(tenant,contact,proof,blocked) values(new.tenant,new.id,new.proof,new.blocked);
end if;
return new;
end $$;
create or replace trigger consent_event after insert or update on contacts for each row execute function track_consent();
insert into consent_history(tenant,contact,proof,blocked) select tenant,id,proof,blocked from contacts c where not exists(select 1 from consent_history h where h.contact=c.id);
