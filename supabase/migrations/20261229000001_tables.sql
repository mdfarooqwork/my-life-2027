-- MY LIFE 2027: tables
-- Every table is keyed by (user_id, id), so a link can only point to the same person's record.
-- Deleting in the app sets deleted_at. version is used to detect conflicts; seq drives sync.

-- One counter per person. Bumping it locks the row, so seq order always matches commit order.
create table public.sync_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  seq     bigint not null default 0
);

-- One row per person; id equals the user id.
create table public.profiles (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  display_name text not null default '',
  currency text not null default 'INR',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  version     integer not null default 1,
  seq         bigint  not null default 0,
  primary key (user_id, id)
);

-- A weekly collection the user has started.
create table public.weeks (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  week_start date not null,
  focus text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  version     integer not null default 1,
  seq         bigint  not null default 0,
  primary key (user_id, id)
);

create table public.goals (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  title text not null,
  area text not null default 'Personal',
  description text not null default '',
  target_date date,
  status text not null default 'active' check (status in ('active','paused','done')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  version     integer not null default 1,
  seq         bigint  not null default 0,
  primary key (user_id, id)
);

create table public.milestones (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  goal_id uuid not null,
  title text not null,
  due_date date,
  completed_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  version     integer not null default 1,
  seq         bigint  not null default 0,
  primary key (user_id, id),
  foreign key (user_id, goal_id) references public.goals (user_id, id) on delete cascade
);

create table public.projects (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  name text not null,
  goal_id uuid,
  description text not null default '',
  status text not null default 'active' check (status in ('idea','active','paused','done')),
  progress integer not null default 0 check (progress between 0 and 100),
  due_date date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  version     integer not null default 1,
  seq         bigint  not null default 0,
  primary key (user_id, id),
  foreign key (user_id, goal_id) references public.goals (user_id, id) on delete set null (goal_id)
);

-- Reusable task definitions (the library). Backlog tasks have no week.
create table public.tasks (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  name text not null,
  category text not null default 'Personal',
  duration_minutes integer not null default 30 check (duration_minutes between 5 and 1440),
  description text not null default '',
  priority text not null default 'medium' check (priority in ('low','medium','high')),
  deadline date,
  task_type text not null default 'recurring' check (task_type in ('recurring','one_time','backlog')),
  week_start date,
  project_id uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  version     integer not null default 1,
  seq         bigint  not null default 0,
  primary key (user_id, id),
  foreign key (user_id, project_id) references public.projects (user_id, id) on delete set null (project_id)
);

-- Independent copies on the timeline. Title, duration, notes and completion are the copy's own.
create table public.scheduled_tasks (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  task_id uuid,
  title text not null,
  category text not null default 'Personal',
  priority text not null default 'medium' check (priority in ('low','medium','high')),
  start_date date not null,
  start_minute integer not null check (start_minute between 0 and 1439),
  duration_minutes integer not null check (duration_minutes between 5 and 1440),
  notes text not null default '',
  completed_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  version     integer not null default 1,
  seq         bigint  not null default 0,
  primary key (user_id, id),
  foreign key (user_id, task_id) references public.tasks (user_id, id) on delete set null (task_id)
);

create table public.habits (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  name text not null,
  target_per_week integer not null default 7 check (target_per_week between 1 and 7),
  archived boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  version     integer not null default 1,
  seq         bigint  not null default 0,
  primary key (user_id, id)
);

create table public.habit_logs (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  habit_id uuid not null,
  log_date date not null,
  done boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  version     integer not null default 1,
  seq         bigint  not null default 0,
  primary key (user_id, id),
  foreign key (user_id, habit_id) references public.habits (user_id, id) on delete cascade
);

create table public.mood_logs (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  log_date date not null,
  mood integer check (mood between 1 and 5),
  energy integer check (energy between 1 and 5),
  note text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  version     integer not null default 1,
  seq         bigint  not null default 0,
  primary key (user_id, id)
);

create table public.time_entries (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  entry_date date not null,
  title text not null,
  category text not null default 'Personal',
  minutes integer not null check (minutes between 1 and 1440),
  project_id uuid,
  note text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  version     integer not null default 1,
  seq         bigint  not null default 0,
  primary key (user_id, id),
  foreign key (user_id, project_id) references public.projects (user_id, id) on delete set null (project_id)
);

create table public.books (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  title text not null,
  author text not null default '',
  status text not null default 'reading' check (status in ('to_read','reading','finished','stopped')),
  total_pages integer check (total_pages > 0),
  current_page integer not null default 0 check (current_page >= 0),
  started_on date,
  finished_on date,
  rating integer check (rating between 1 and 5),
  notes text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  version     integer not null default 1,
  seq         bigint  not null default 0,
  primary key (user_id, id)
);

create table public.fitness_logs (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  log_date date not null,
  title text not null,
  minutes integer check (minutes between 0 and 1440),
  distance_km numeric(7,2) check (distance_km >= 0),
  weight_kg numeric(5,1) check (weight_kg > 0),
  notes text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  version     integer not null default 1,
  seq         bigint  not null default 0,
  primary key (user_id, id)
);

create table public.expenses (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  spent_on date not null,
  amount numeric(14,2) not null check (amount >= 0),
  category text not null default 'Other',
  note text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  version     integer not null default 1,
  seq         bigint  not null default 0,
  primary key (user_id, id)
);

create table public.savings_goals (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  name text not null,
  target_amount numeric(14,2) not null check (target_amount > 0),
  target_date date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  version     integer not null default 1,
  seq         bigint  not null default 0,
  primary key (user_id, id)
);

create table public.savings_entries (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  savings_goal_id uuid not null,
  entry_date date not null,
  amount numeric(14,2) not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  version     integer not null default 1,
  seq         bigint  not null default 0,
  primary key (user_id, id),
  foreign key (user_id, savings_goal_id) references public.savings_goals (user_id, id) on delete cascade
);

create table public.learning_items (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  title text not null,
  area text not null default 'Skill',
  provider text not null default '',
  status text not null default 'active' check (status in ('planned','active','done','paused')),
  progress integer not null default 0 check (progress between 0 and 100),
  target_date date,
  notes text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  version     integer not null default 1,
  seq         bigint  not null default 0,
  primary key (user_id, id)
);

create table public.travel_items (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  place text not null,
  country text not null default '',
  status text not null default 'wish' check (status in ('wish','planned','visited')),
  start_date date,
  end_date date,
  budget numeric(14,2) check (budget >= 0),
  rating integer check (rating between 1 and 5),
  notes text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  version     integer not null default 1,
  seq         bigint  not null default 0,
  primary key (user_id, id)
);

create table public.journal_entries (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  entry_date date not null,
  kind text not null default 'daily' check (kind in ('daily','weekly')),
  title text not null default '',
  body text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  version     integer not null default 1,
  seq         bigint  not null default 0,
  primary key (user_id, id)
);
