\set ON_ERROR_STOP on
\getenv shop_password SHOP_DB_PASSWORD
\getenv catalog_password CATALOG_DB_PASSWORD

SELECT format('CREATE ROLE shop_user LOGIN PASSWORD %L', :'shop_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='shop_user') \gexec
SELECT format('CREATE ROLE catalog_user LOGIN PASSWORD %L', :'catalog_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='catalog_user') \gexec
SELECT 'CREATE DATABASE shop_db OWNER shop_user'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname='shop_db') \gexec
SELECT 'CREATE DATABASE catalog_db OWNER catalog_user'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname='catalog_db') \gexec
REVOKE ALL ON DATABASE shop_db, catalog_db FROM PUBLIC;
GRANT CONNECT ON DATABASE shop_db TO shop_user;
GRANT CONNECT ON DATABASE catalog_db TO catalog_user;

\getenv inventory_password INVENTORY_DB_PASSWORD
SELECT format('CREATE ROLE inventory_user LOGIN PASSWORD %L', :'inventory_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='inventory_user') \gexec
SELECT 'CREATE DATABASE inventory_db OWNER inventory_user'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname='inventory_db') \gexec
REVOKE ALL ON DATABASE inventory_db FROM PUBLIC;
GRANT CONNECT ON DATABASE inventory_db TO inventory_user;

\getenv order_password ORDER_DB_PASSWORD
SELECT format('CREATE ROLE order_user LOGIN PASSWORD %L', :'order_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='order_user') \gexec
SELECT 'CREATE DATABASE order_db OWNER order_user'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname='order_db') \gexec
REVOKE ALL ON DATABASE order_db FROM PUBLIC;
GRANT CONNECT ON DATABASE order_db TO order_user;

\getenv payment_password PAYMENT_DB_PASSWORD
SELECT format('CREATE ROLE payment_user LOGIN PASSWORD %L', :'payment_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='payment_user') \gexec
SELECT 'CREATE DATABASE payment_db OWNER payment_user'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname='payment_db') \gexec
REVOKE ALL ON DATABASE payment_db FROM PUBLIC;
GRANT CONNECT ON DATABASE payment_db TO payment_user;
