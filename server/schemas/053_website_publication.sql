CREATE TABLE IF NOT EXISTS sarga_website_publication (
  product_id INT NOT NULL PRIMARY KEY,
  published TINYINT(1) NOT NULL DEFAULT 0,
  show_estimate TINYINT(1) NOT NULL DEFAULT 0,
  allow_double_side TINYINT(1) NOT NULL DEFAULT 0,
  public_name VARCHAR(150) NOT NULL DEFAULT '',
  public_description TEXT NOT NULL,
  gallery_url VARCHAR(200) NOT NULL DEFAULT '',
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_website_publication_product FOREIGN KEY (product_id) REFERENCES sarga_products(id) ON DELETE CASCADE
);
