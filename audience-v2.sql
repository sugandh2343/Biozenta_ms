alter table contacts add column if not exists lists text[] not null default '{}',add column if not exists tags text[] not null default '{}';
alter table segments add column if not exists rules jsonb;
create or replace function matches_rule(c contacts, rule jsonb) returns boolean language plpgsql immutable as $$
declare op text:=rule->>'op'; v text:=rule->>'value'; matched boolean;
begin
 if rule is null then return true; end if;
 if op='all' then select bool_and(matches_rule(c,item)) into matched from jsonb_array_elements(rule->'children') as items(item);
 elsif op='any' then select bool_or(matches_rule(c,item)) into matched from jsonb_array_elements(rule->'children') as items(item);
 elsif op='tag' then matched:=v=any(c.tags);
 elsif op='list' then matched:=v=c.bucket or v=any(c.lists);
 elsif op='domain' then matched:=lower(v)=split_part(c.email,'@',2);
 elsif op='name' then matched:=strpos(lower(c.name),lower(v))>0;
 end if;
 return coalesce(matched,false) <> coalesce((rule->>'exclude')::boolean,false);
end $$;
create or replace view segment_matches as
select s.tenant,s.id segment,c.id contact from segments s join contacts c on c.tenant=s.tenant
where (s.bucket='' or c.bucket=s.bucket or s.bucket=any(c.lists)) and (s.domain='' or split_part(c.email,'@',2)=s.domain) and matches_rule(c,s.rules);
create or replace view campaign_targets as
select d.tenant,d.id draft,c.id contact,c.email,c.name,c.proof from drafts d join contacts c on c.tenant=d.tenant
where not c.blocked and c.proof<>'' and (
(d.segment_id is null and (c.bucket=d.bucket or d.bucket=any(c.lists))) or
exists(select 1 from segment_matches m where m.tenant=d.tenant and m.segment=d.segment_id and m.contact=c.id));
create table if not exists sender_budget(sender text, day date, used integer not null default 0,primary key(sender,day));
