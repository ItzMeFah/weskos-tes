-- Run once in the Supabase SQL editor before deploying the draft editor.
begin;
create table if not exists public.cms_drafts (
  id text primary key,
  content jsonb not null,
  version bigint not null default 1,
  updated_at timestamptz not null default now(),
  updated_by text
);
create table if not exists public.cms_revisions (
  id bigint generated always as identity primary key,
  content_id text not null,
  content jsonb not null,
  published_at timestamptz not null default now(),
  published_by text
);
create index if not exists cms_revisions_content_idx on public.cms_revisions(content_id, id desc);
alter table public.cms_drafts enable row level security;
alter table public.cms_revisions enable row level security;
revoke all on public.cms_drafts, public.cms_revisions from anon, authenticated;
grant all on public.cms_drafts, public.cms_revisions to service_role;

create or replace function public.cms_home_action(
  p_action text, p_content jsonb, p_version bigint, p_revision bigint, p_actor text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  d public.cms_drafts%rowtype;
  live jsonb;
  restored jsonb;
  history jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('weskos-cms-home'));
  select content into live from public.site_content where id = 'home';
  insert into public.cms_drafts(id, content) values ('home', coalesce(live, '{}'::jsonb))
    on conflict (id) do nothing;
  select * into d from public.cms_drafts where id = 'home' for update;
  if p_action <> 'get' and p_version is distinct from d.version then
    return jsonb_build_object('conflict', true, 'version', d.version);
  end if;
  if p_action = 'save' then
    if p_content is null or jsonb_typeof(p_content) <> 'object' then raise exception 'Invalid content'; end if;
    update public.cms_drafts set content=p_content, version=version+1, updated_at=now(), updated_by=p_actor
      where id='home' returning * into d;
  elsif p_action = 'publish' then
    if live is not null and not exists(select 1 from public.cms_revisions where content_id='home') then
      insert into public.cms_revisions(content_id,content,published_by) values ('home',live,'Previous live version');
    end if;
    insert into public.site_content(id,content,updated_at) values ('home',d.content,now())
      on conflict (id) do update set content=excluded.content, updated_at=excluded.updated_at;
    insert into public.cms_revisions(content_id,content,published_by) values ('home',d.content,p_actor);
    update public.cms_drafts set version=version+1, updated_at=now(), updated_by=p_actor
      where id='home' returning * into d;
  elsif p_action = 'restore' then
    select content into restored from public.cms_revisions where id=p_revision and content_id='home';
    if restored is null then raise exception 'Revision not found'; end if;
    update public.cms_drafts set content=restored, version=version+1, updated_at=now(), updated_by=p_actor
      where id='home' returning * into d;
  elsif p_action <> 'get' then raise exception 'Invalid action';
  end if;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.id desc), '[]'::jsonb) into history from
    (select id, published_at, published_by from public.cms_revisions where content_id='home' order by id desc limit 50) r;
  return jsonb_build_object('content',d.content,'version',d.version,'updatedAt',d.updated_at,'history',history);
end $$;
revoke all on function public.cms_home_action(text,jsonb,bigint,bigint,text) from public, anon, authenticated;
grant execute on function public.cms_home_action(text,jsonb,bigint,bigint,text) to service_role;
commit;
