alter table organizations add column if not exists review_stages int not null default 1 check(review_stages in (1,2));
alter table campaign_reviews add column if not exists stages int not null default 1 check(stages in (1,2)),
add column if not exists first_reviewer int references users,
add column if not exists first_comment text,
add column if not exists first_decided timestamptz;
