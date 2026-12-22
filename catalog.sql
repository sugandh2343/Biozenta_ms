create table if not exists catalog(tenant uuid not null,kind text not null check(kind in ('product','territory')),code text not null,label text not null,primary key(tenant,kind,code));
create table if not exists contact_links(tenant uuid not null,contact integer references contacts,kind text not null,code text not null,primary key(tenant,contact,kind,code),foreign key(tenant,kind,code) references catalog);
create or replace function matches_rule(c contacts, rule jsonb) returns boolean language plpgsql stable as $$
declare op text:=rule->>'op'; v text:=rule->>'value'; matched boolean;
begin
 if rule is null then return true; end if;
 if op='all' then select bool_and(matches_rule(c,item)) into matched from jsonb_array_elements(rule->'children') as items(item);
 elsif op='any' then select bool_or(matches_rule(c,item)) into matched from jsonb_array_elements(rule->'children') as items(item);
 elsif op in ('product','territory') then matched:=exists(select 1 from contact_links l where l.tenant=c.tenant and l.contact=c.id and l.kind=op and l.code=upper(v));
 elsif op='tag' then matched:=v=any(c.tags);
 elsif op='list' then matched:=v=c.bucket or v=any(c.lists);
 elsif op='domain' then matched:=lower(v)=split_part(c.email,'@',2);
 elsif op='name' then matched:=strpos(lower(c.name),lower(v))>0;
 end if;
 return coalesce(matched,false) <> coalesce((rule->>'exclude')::boolean,false);
end $$;
