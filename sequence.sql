alter table workflows add column if not exists steps jsonb not null default '[]';
alter table workflow_runs add column if not exists position int not null default 0;
alter table followups drop constraint if exists followups_run_key;
alter table followups add column if not exists position int not null default 0;
create unique index if not exists task_per_step on followups(run,position);
create table if not exists run_events(run int references workflow_runs,position int,action text not null,result text not null,executed timestamptz default now(),primary key(run,position));