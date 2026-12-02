-- Execute no SQL Editor do Supabase para habilitar a fila de atualizacao manual do botao do cabecalho
create table if not exists public.bi_refresh_jobs (
    id bigint generated always as identity primary key,
    module text not null,
    scripts text[] not null default '{}',
    status text not null default 'pending' check (status in ('pending', 'running', 'done', 'error')),
    requested_at timestamptz not null default now(),
    started_at timestamptz,
    finished_at timestamptz,
    message text
);

create index if not exists idx_bi_refresh_jobs_status on public.bi_refresh_jobs (status, requested_at);

alter table public.bi_refresh_jobs enable row level security;

drop policy if exists "allow_bi_refresh_jobs_all" on public.bi_refresh_jobs;
create policy "allow_bi_refresh_jobs_all"
    on public.bi_refresh_jobs
    for all
    using (true)
    with check (true);
