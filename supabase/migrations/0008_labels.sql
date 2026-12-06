-- 개체 라벨 (예: 위탁). 라벨 목록은 설정 화면에서 관리하고, 한 개체에 여러 라벨을 붙일 수 있다.
create table labels (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  color text not null default 'gray'
    check (color in ('amber', 'blue', 'teal', 'purple', 'pink', 'gray')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table cattle_labels (
  cattle_id uuid not null references cattle(id) on delete cascade,
  label_id uuid not null references labels(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (cattle_id, label_id)
);

create index cattle_labels_label_id_idx on cattle_labels (label_id);

alter table labels enable row level security;
alter table cattle_labels enable row level security;

grant all on labels to service_role;
grant all on cattle_labels to service_role;

insert into labels (name, color, sort_order) values ('위탁', 'amber', 0);
