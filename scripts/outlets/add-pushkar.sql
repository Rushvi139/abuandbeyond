-- Registers Pushkar & Beyond as an outlet. The next `npm run db:migrate`
-- (or ./deploy.sh) makes its schema; then copy-menu-to-pushkar.sql gives it
-- Abu's veg menu to start from. Safe to run twice.
insert into public.outlets (id, name, short_name, city, site_url, logo_dir, veg_only, tagline, sort_order)
values ('pushkar', 'Pushkar & Beyond', 'Pushkar', 'Pushkar', 'https://pushkarandbeyond.in', '/brand/pushkar', true,
        'The global kitchen · 100% veg', 1)
on conflict (id) do update set name = excluded.name, logo_dir = excluded.logo_dir, veg_only = excluded.veg_only;
