-- chrge / OPINT migration 003 — OPTIONAL but recommended, run once after the
-- first successful v3 scrape. Removes rows from the old scraper: random Toronto
-- coordinates, unstable ids and non-commercial permits. v3 rows all have permit_num.
delete from permits where permit_num is null;
