-- NULL preserves the previous software behavior for existing products.
ALTER TABLE sarga_products ADD COLUMN pricing_basis ENUM('per_piece', 'batch_total') NULL DEFAULT NULL;
