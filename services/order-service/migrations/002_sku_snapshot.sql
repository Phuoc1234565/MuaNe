-- Historical rows predate this snapshot. A current Catalog SKU may differ from the one sold.
ALTER TABLE order_items ADD COLUMN sku text;
