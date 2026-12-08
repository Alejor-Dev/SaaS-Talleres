create type public.workshop_role as enum ('tecnico', 'manager', 'admin');
create type public.order_status as enum ('recibida', 'diagnostico', 'presupuesto', 'presupuesto_rechazado', 'reparacion', 'lista', 'entregada');
create type public.quote_decision as enum ('aprobado', 'rechazado');

create table public.workshops (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 80),
  whatsapp text check (whatsapp ~ '^549[0-9]{10}$')
);

create table public.memberships (
  workshop_id uuid not null references public.workshops,
  user_id uuid not null references auth.users,
  role public.workshop_role not null,
  name text not null check (length(trim(name)) between 2 and 80),
  primary key (workshop_id, user_id)
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  workshop_id uuid not null references public.workshops,
  name text not null check (length(trim(name)) between 2 and 100),
  phone text check (phone ~ '^549[0-9]{10}$'),
  unique (workshop_id, id)
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  workshop_id uuid not null references public.workshops,
  number integer generated always as identity unique,
  customer_id uuid not null,
  technician_id uuid,
  category text not null check (category in ('Audio e instrumentos', 'Celulares', 'Electrodomésticos')),
  equipment text not null check (length(trim(equipment)) between 2 and 120),
  serial text check (length(serial) <= 100),
  problem text not null check (length(trim(problem)) between 2 and 1500),
  diagnosis text check (length(diagnosis) <= 1500),
  status public.order_status not null default 'recibida',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workshop_id, id),
  foreign key (workshop_id, customer_id) references public.customers (workshop_id, id),
  foreign key (workshop_id, technician_id) references public.memberships (workshop_id, user_id)
);

create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  workshop_id uuid not null,
  order_id uuid not null,
  version integer not null check (version > 0),
  amount_cents integer not null check (amount_cents > 0),
  public_text text not null check (length(trim(public_text)) between 2 and 800),
  decision public.quote_decision,
  published_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (workshop_id, order_id, version),
  foreign key (workshop_id, order_id) references public.orders (workshop_id, id),
  check ((decision is null) = (decided_at is null))
);

create table public.order_events (
  id uuid primary key default gen_random_uuid(),
  workshop_id uuid not null,
  order_id uuid not null,
  kind text not null check (kind in ('estado','nota','diagnostico','asignacion','presupuesto','decision','enlace')),
  message text not null check (length(trim(message)) between 1 and 1500),
  origin text not null check (origin in ('panel','seguimiento')),
  author_id uuid,
  created_at timestamptz not null default now(),
  foreign key (workshop_id, order_id) references public.orders (workshop_id, id),
  foreign key (workshop_id, author_id) references public.memberships (workshop_id, user_id)
);

create table public.tracking_links (
  order_id uuid primary key references public.orders,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$')
);

create index orders_workshop_technician on public.orders (workshop_id, technician_id);
create index orders_workshop_customer on public.orders (workshop_id, customer_id);
create index events_workshop_order on public.order_events (workshop_id, order_id, created_at desc);
create index memberships_user on public.memberships (user_id);

create function public.member_role(p_workshop uuid)
returns public.workshop_role language sql stable security definer set search_path = ''
as $$
  select role from public.memberships where workshop_id = p_workshop and user_id = auth.uid()
$$;

alter table public.workshops enable row level security;
alter table public.memberships enable row level security;
alter table public.customers enable row level security;
alter table public.orders enable row level security;
alter table public.quotes enable row level security;
alter table public.order_events enable row level security;
alter table public.tracking_links enable row level security;

create policy read_workshops on public.workshops for select to authenticated using (public.member_role(id) is not null);
create policy read_memberships on public.memberships for select to authenticated using (
  user_id = (select auth.uid()) or public.member_role(workshop_id) in ('admin','manager')
);
create policy read_orders on public.orders for select to authenticated using (
  public.member_role(workshop_id) in ('admin','manager') or
  (public.member_role(workshop_id) = 'tecnico' and technician_id = (select auth.uid()))
);
create policy read_customers on public.customers for select to authenticated using (
  public.member_role(workshop_id) in ('admin','manager') or exists (
    select 1 from public.orders o where o.workshop_id = customers.workshop_id and o.customer_id = customers.id
  )
);
create policy read_quotes on public.quotes for select to authenticated using (exists (
  select 1 from public.orders o where o.workshop_id = quotes.workshop_id and o.id = quotes.order_id
));
create policy read_events on public.order_events for select to authenticated using (exists (
  select 1 from public.orders o where o.workshop_id = order_events.workshop_id and o.id = order_events.order_id
));

revoke all on public.workshops, public.memberships, public.customers, public.orders, public.quotes, public.order_events, public.tracking_links from public, anon, authenticated;
grant select on public.workshops, public.memberships, public.customers, public.orders, public.quotes, public.order_events to authenticated;
grant select, insert, update, delete on public.workshops, public.memberships, public.customers, public.orders, public.quotes, public.order_events, public.tracking_links to service_role;
grant usage on sequence public.orders_number_seq to service_role;

create function public.workshop_command(p_workshop uuid, p_action text, p_input jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  actor_role public.workshop_role := public.member_role(p_workshop);
  order_row public.orders;
  quote_row public.quotes;
  order_id uuid := (p_input->>'order_id')::uuid;
  technician uuid := (p_input->>'technician_id')::uuid;
  next_status public.order_status;
  event_kind text;
  event_text text;
  result_id uuid;
begin
  if actor_role is null then raise sqlstate 'PT403'; end if;
  if p_action = 'workshop.save' then
    if actor_role <> 'admin' then raise sqlstate 'PT403'; end if;
    update public.workshops set name = trim(p_input->>'name'), whatsapp = p_input->>'whatsapp' where id = p_workshop;
    return jsonb_build_object('id', p_workshop);
  end if;
  if p_action = 'customer.save' then
    if actor_role = 'tecnico' then raise sqlstate 'PT403'; end if;
    if p_input->>'id' is null then
      insert into public.customers (workshop_id, name, phone)
      values (p_workshop, trim(p_input->>'name'), p_input->>'phone') returning id into result_id;
    else
      update public.customers set name = trim(p_input->>'name'), phone = p_input->>'phone'
      where workshop_id = p_workshop and id = (p_input->>'id')::uuid returning id into result_id;
      if not found then raise sqlstate 'PT404'; end if;
    end if;
    return jsonb_build_object('id', result_id);
  end if;
  if p_action in ('order.create', 'order.assign') and technician is not null and not exists (
    select 1 from public.memberships m where m.workshop_id = p_workshop and m.user_id = technician and m.role = 'tecnico'
  ) then raise sqlstate 'PT422'; end if;
  if p_action = 'order.create' then
    if actor_role = 'tecnico' then raise sqlstate 'PT403'; end if;
    if not exists (select 1 from public.customers c where c.workshop_id = p_workshop and c.id = (p_input->>'customer_id')::uuid)
    then raise sqlstate 'PT422'; end if;
    insert into public.orders (workshop_id, customer_id, technician_id, category, equipment, serial, problem)
    values (p_workshop, (p_input->>'customer_id')::uuid, technician, p_input->>'category',
      trim(p_input->>'equipment'), p_input->>'serial', trim(p_input->>'problem')) returning id into result_id;
    insert into public.order_events (workshop_id, order_id, kind, message, origin, author_id)
    values (p_workshop, result_id, 'estado', 'Equipo recibido', 'panel', actor);
    return jsonb_build_object('id', result_id);
  end if;

  select * into order_row from public.orders o where o.workshop_id = p_workshop and o.id = order_id for update;
  if not found or (actor_role = 'tecnico' and order_row.technician_id is distinct from actor) then raise sqlstate 'PT404'; end if;
  if order_row.status = 'entregada' then raise sqlstate 'PT409'; end if;

  case p_action
    when 'order.assign' then
      if actor_role = 'tecnico' then raise sqlstate 'PT403'; end if;
      update public.orders set technician_id = technician where id = order_id;
      event_kind := 'asignacion'; event_text := case when technician is null then 'Asignación quitada' else 'Técnico asignado' end;
    when 'order.note' then
      event_kind := 'nota'; event_text := trim(p_input->>'text');
    when 'order.diagnosis' then
      update public.orders set diagnosis = trim(p_input->>'text') where id = order_id;
      event_kind := 'diagnostico'; event_text := 'Diagnóstico actualizado';
    when 'order.advance' then
      if order_row.status::text is distinct from p_input->>'expected_status' then raise sqlstate 'PT409'; end if;
      next_status := case
        when order_row.status = 'recibida' then 'diagnostico'::public.order_status
        when order_row.status = 'reparacion' then 'lista'::public.order_status
        when actor_role <> 'tecnico' and order_row.status = 'lista' then 'entregada'::public.order_status
        when actor_role <> 'tecnico' and order_row.status = 'presupuesto_rechazado' then 'lista'::public.order_status
      end;
      if next_status is null then raise sqlstate 'PT409'; end if;
      update public.orders set status = next_status where id = order_id;
      if next_status = 'entregada' then delete from public.tracking_links l where l.order_id = order_row.id; end if;
      event_kind := 'estado';
      event_text := case next_status
        when 'diagnostico' then 'Diagnóstico iniciado'
        when 'lista' then 'Equipo listo para retirar'
        when 'entregada' then 'Equipo entregado'
      end;
    when 'quote.publish' then
      if actor_role = 'tecnico' then raise sqlstate 'PT403'; end if;
      if order_row.status not in ('diagnostico', 'presupuesto', 'presupuesto_rechazado') then raise sqlstate 'PT409'; end if;
      select * into quote_row from public.quotes q where q.order_id = order_row.id order by version desc limit 1;
      if coalesce(quote_row.version, 0) is distinct from (p_input->>'expected_version')::integer then raise sqlstate 'PT409'; end if;
      insert into public.quotes (workshop_id, order_id, version, amount_cents, public_text)
      values (p_workshop, order_id, coalesce(quote_row.version, 0) + 1, (p_input->>'amount_cents')::integer, trim(p_input->>'public_text'));
      update public.orders set status = 'presupuesto' where id = order_id;
      event_kind := 'presupuesto'; event_text := 'Presupuesto v' || (coalesce(quote_row.version, 0) + 1) || ' publicado';
    when 'tracking.issue' then
      if actor_role = 'tecnico' then raise sqlstate 'PT403'; end if;
      insert into public.tracking_links (order_id, token_hash) values (order_id, p_input->>'token_hash')
      on conflict on constraint tracking_links_pkey do update set token_hash = excluded.token_hash;
      event_kind := 'enlace'; event_text := 'Enlace de seguimiento emitido';
    when 'tracking.revoke' then
      if actor_role = 'tecnico' then raise sqlstate 'PT403'; end if;
      delete from public.tracking_links l where l.order_id = order_row.id;
      if not found then return jsonb_build_object('id', order_id); end if;
      event_kind := 'enlace'; event_text := 'Enlace de seguimiento revocado';
    else raise sqlstate 'PT400';
  end case;

  if event_kind <> 'enlace' then update public.orders set updated_at = now() where id = order_id; end if;
  insert into public.order_events (workshop_id, order_id, kind, message, origin, author_id)
  values (p_workshop, order_id, event_kind, event_text, 'panel', actor);
  return jsonb_build_object('id', order_id);
end
$$;

create function public.tracking_read(p_hash text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'workshop_name', w.name, 'whatsapp', w.whatsapp, 'status', o.status, 'updated_at', o.updated_at,
    'quote', case when q.id is not null then jsonb_build_object(
      'id', q.id, 'version', q.version, 'amount_cents', q.amount_cents, 'public_text', q.public_text,
      'decision', q.decision, 'published_at', q.published_at, 'decided_at', q.decided_at
    ) end
  )
  from public.tracking_links l
  join public.orders o on o.id = l.order_id
  join public.workshops w on w.id = o.workshop_id
  left join lateral (
    select * from public.quotes where order_id = o.id order by version desc limit 1
  ) q on true
  where l.token_hash = p_hash and o.status <> 'entregada'
$$;

create function public.tracking_decide(p_hash text, p_quote uuid, p_decision public.quote_decision)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  order_row public.orders;
  quote_row public.quotes;
begin
  select o.* into order_row from public.orders o where o.id = (
    select l.order_id from public.tracking_links l where l.token_hash = p_hash
  ) for update;
  if not found or order_row.status = 'entregada' or not exists (
    select 1 from public.tracking_links l where l.order_id = order_row.id and l.token_hash = p_hash
  ) then raise sqlstate 'PT404'; end if;

  select * into quote_row from public.quotes q where q.order_id = order_row.id order by q.version desc limit 1;
  if quote_row.id is distinct from p_quote then raise sqlstate 'PT409'; end if;
  if quote_row.decision is not null and quote_row.decision = p_decision then return public.tracking_read(p_hash); end if;
  if order_row.status <> 'presupuesto' or quote_row.decision is not null or p_decision is null then raise sqlstate 'PT409'; end if;

  update public.quotes set decision = p_decision, decided_at = now() where id = quote_row.id;
  update public.orders set status = case when p_decision = 'aprobado' then 'reparacion'::public.order_status else 'presupuesto_rechazado'::public.order_status end,
    updated_at = now() where id = order_row.id;
  insert into public.order_events (workshop_id, order_id, kind, message, origin)
  values (order_row.workshop_id, order_row.id, 'decision', 'Presupuesto v' || quote_row.version || ' ' || p_decision, 'seguimiento');
  return public.tracking_read(p_hash);
end
$$;

revoke execute on function public.member_role(uuid), public.workshop_command(uuid,text,jsonb),
  public.tracking_read(text), public.tracking_decide(text,uuid,public.quote_decision) from public, anon, authenticated;
grant execute on function public.member_role(uuid), public.workshop_command(uuid,text,jsonb) to authenticated;
grant execute on function public.tracking_read(text), public.tracking_decide(text,uuid,public.quote_decision) to service_role;
