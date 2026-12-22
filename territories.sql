alter table departments add column if not exists territory text;
create index if not exists territory_contacts on contact_links(tenant,code,contact) where kind='territory';
